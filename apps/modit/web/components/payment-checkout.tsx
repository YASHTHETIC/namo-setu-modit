"use client";

import { useEffect, useRef, useState } from "react";
import { useCartStore } from "@/lib/cart-store";
import { placeOrder, checkServerUp, createRazorpayOrder, verifyRazorpayPayment, switchOrderToCod } from "@/lib/hybrid-api";
import { useToast } from "@foundation/ui";
import { formatINR2 } from "@/lib/utils";
import Link from "next/link";
import { Shield, Truck, Clock, Check, CreditCard, Banknote, Building2 } from "lucide-react";
import { notifyOrderEvent } from "@/lib/order-notifications";
import { useAuthReady } from "@/lib/use-auth";
import { useMyCreditStatus } from "@/lib/modit-api";
import { loadRazorpay } from "@/lib/load-razorpay";

declare global {
  interface Window {
    Razorpay: any;
  }
}

interface PaymentProps {
  total: number;
  onPaymentComplete: (orderId: string, serverTotal?: number) => void;
  gstin?: string;
  gstinError?: string;
  shippingAddress?: Record<string, unknown> | null;
  couponCode?: string;
  deliverySlot?: string;
  clientReference?: string;
}

export function PaymentSection({ total, onPaymentComplete, gstin, gstinError, shippingAddress, couponCode, deliverySlot, clientReference }: PaymentProps) {
  const items = useCartStore((s) => s.items);
  const clearCart = useCartStore((s) => s.clearCart);
  const toast = useToast();
  const loggedIn = useAuthReady();
  const { data: creditStatus, isLoading: creditLoading } = useMyCreditStatus(loggedIn);
  // Payment methods. "upi" (pay-to-own-VPA manual flow) is intentionally
  // absent for launch: it recorded the order as pending with no way for the
  // buyer to actually pay the merchant. Razorpay's widget already covers
  // UPI intent/collect. If a saved method is "upi", fall back to razorpay.
  const [paymentMethod, setPaymentMethod] = useState<"razorpay" | "cod" | "credit">(() => {
    try {
      const saved = localStorage.getItem("modit_pay_method");
      return saved === "cod" || saved === "credit" ? saved : "razorpay";
    } catch {
      return "razorpay";
    }
  });

  const chooseMethod = (m: "razorpay" | "cod" | "credit") => {
    setPaymentMethod(m);
    try {
      localStorage.setItem("modit_pay_method", m);
    } catch { /* ignore */ }
  };
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingOrder, setPendingOrder] = useState<{ orderId: string; orderNumber?: string; total: number } | null>(null);
  const [codFallbackReady, setCodFallbackReady] = useState(false);
  // Server reachability probe — a dead API fails fast here instead of at tap.
  const [serverUp, setServerUp] = useState<boolean | null>(null);
  const pingServer = () => {
    setServerUp(null);
    checkServerUp().then(setServerUp);
  };
  useEffect(() => {
    pingServer();
  }, []);

  useEffect(() => {
    setPendingOrder(null);
    setCodFallbackReady(false);
  }, [clientReference]);

  const cartPayload = () => ({
    items: items.map((i) => {
      const variant = i.variantId ? i.product.variants?.find((v) => v.id === i.variantId) : undefined;
      return {
        sku: i.product.sku,
        quantity: i.quantity,
        ...(i.variantId ? { variant_key: i.variantId } : {}),
        ...(variant?.label ? { variant_label: variant.label } : {}),
        ...(i.shade ? { shade: i.shade } : {}),
      };
    }),
    addressSnapshot: shippingAddress,
    gstin: gstinError ? undefined : gstin,
    couponCode,
    ...(deliverySlot ? { deliverySlot } : {}),
    clientReference,
  });

  const handleCredit = async () => {
    if (gstinError) {
      setError(gstinError);
      return;
    }
    setError(null);
    setProcessing(true);
    try {
      const result = await placeOrder({ ...cartPayload(), paymentMethod: "credit" });
      if (result.success && result.orderId) {
        const due = result.total ?? total;
        clearCart(); void import("@/lib/server-cart").then((m) => m.clearServerCartAfterOrder());
        toast.success("Order placed!", `Order ${result.orderNumber ?? result.orderId} confirmed — credit terms (net 30 days)`);
        notifyOrderEvent({
          title: "Order placed (Credit)",
          body: `Order ${result.orderId} confirmed on Net-30 credit terms — invoice due in 30 days from delivery.`,
          type: "order",
          orderId: result.orderId,
        });
        onPaymentComplete(result.orderId, due);
      } else {
        // Single error surface: the inline box below. (No toast here —
        // one tap must never stack two "Order failed" popups.)
        setError(result.error || "Failed to place order. Please try again.");
        setProcessing(false);
      }
    } catch (err) {
      setError("Something went wrong. Please try again.");
      setProcessing(false);
    }
  };

  const handleRazorpayPayment = async () => {
    if (gstinError) {
      setError(gstinError);
      return;
    }
    setError(null);
    setCodFallbackReady(false);
    setProcessing(true);
    try {
      // 1. Real server order first (or reuse pending unpaid order on retry).
      let activeOrder = pendingOrder;
      if (!activeOrder) {
        const result = await placeOrder({ ...cartPayload(), paymentMethod: "razorpay" });
        if (!result.success || !result.orderId) {
          setError(result.error || "Failed to create order. Please try again.");
          setProcessing(false);
          return;
        }
        activeOrder = {
          orderId: result.orderId,
          orderNumber: result.orderNumber,
          total: result.total ?? total,
        };
        setPendingOrder(activeOrder);
      }
      // 2. Server-side Razorpay order (amount from the server order, never the client).
      let rzp: { key_id: string; razorpay_order_id: string; amount_paise: number; currency: string };
      try {
        rzp = await createRazorpayOrder(activeOrder.orderId);
      } catch (err) {
        const msg = err instanceof Error && err.message ? err.message : "Online payment gateway is unavailable right now.";
        setCodFallbackReady(true);
        setError(`${msg} Nothing was charged — retry online payment or confirm via Cash on Delivery below.`);
        setProcessing(false);
        return;
      }
      const due = activeOrder.total;
      const options = {
        key: rzp.key_id,
        amount: rzp.amount_paise,
        currency: rzp.currency,
        name: "MODIT",
        description: `Order ${activeOrder.orderNumber ?? activeOrder.orderId}`,
        order_id: rzp.razorpay_order_id,
        handler: async function (response: any) {
          try {
            const verification = await verifyRazorpayPayment({
              orderId: activeOrder!.orderId,
              razorpayOrderId: response.razorpay_order_id,
              razorpayPaymentId: response.razorpay_payment_id,
              razorpaySignature: response.razorpay_signature,
            });
            if (!verification.verified) throw new Error("verification failed");
            setPendingOrder(null);
            setCodFallbackReady(false);
            clearCart(); void import("@/lib/server-cart").then((m) => m.clearServerCartAfterOrder());
            toast.success("Payment successful!", `Order ${activeOrder!.orderNumber ?? activeOrder!.orderId} confirmed`);
            notifyOrderEvent({
              title: "Payment successful",
              body: `Order ${activeOrder!.orderNumber ?? activeOrder!.orderId} confirmed — ${formatINR2(due)} paid online. Receipt and GST invoice available on the order page.`,
              type: "payment",
              orderId: activeOrder!.orderId,
            });
            onPaymentComplete(activeOrder!.orderId, due);
          } catch {
            setError("Payment verification failed. If money was debited it will auto-refund. Your order is saved — retry from Orders.");
            setProcessing(false);
          }
        },
        prefill: {
          // From the delivery address — saves typing at the UPI/card step.
          name: shippingAddress?.name ?? "",
          contact: shippingAddress?.phone ?? "",
        },
        theme: {
          color: "#2D1B69",
        },
        modal: {
          ondismiss: function () {
            setProcessing(false);
          },
        },
      };

      const rzpReady = await loadRazorpay();
      if (rzpReady && typeof window !== "undefined" && window.Razorpay) {
        const rzpInstance = new window.Razorpay(options);
        rzpInstance.on("payment.failed", function () {
          setError("Payment failed. Retry online payment or switch to Cash on Delivery below — nothing was charged.");
          setCodFallbackReady(true);
          setProcessing(false);
        });
        rzpInstance.open();
      } else {
        setCodFallbackReady(true);
        setError("Payment widget failed to load. Please retry or confirm via Cash on Delivery below.");
        setProcessing(false);
      }
    } catch {
      setError("Something went wrong. Please try again.");
      setProcessing(false);
    }
  };

  const confirmPendingAsCod = async () => {
    if (!pendingOrder || processing) return;
    const { orderId, orderNumber, total: due } = pendingOrder;
    setProcessing(true);
    setError(null);
    try {
      await switchOrderToCod(orderId);
    } catch (err) {
      const msg = err instanceof Error && err.message ? err.message : "Could not switch this order to Cash on Delivery.";
      setError(`${msg} Please retry online payment or place a Cash on Delivery order.`);
      setProcessing(false);
      return;
    }
    setPendingOrder(null);
    setCodFallbackReady(false);
    clearCart(); void import("@/lib/server-cart").then((m) => m.clearServerCartAfterOrder());
    chooseMethod("cod");
    toast.success("Order confirmed (COD)", `Order ${orderNumber ?? orderId} payable via Cash on Delivery.`);
    notifyOrderEvent({
      title: "Order placed (COD)",
      body: `Order ${orderNumber ?? orderId} confirmed — ${formatINR2(due)} payable on delivery.`,
      type: "order",
      orderId,
    });
    onPaymentComplete(orderId, due);
  };

  const handleCOD = async () => {
    if (gstinError) {
      setError(gstinError);
      return;
    }
    setError(null);
    setProcessing(true);
    try {
      const result = await placeOrder({ ...cartPayload(), paymentMethod: "cod" });
      if (result.success && result.orderId) {
        const due = result.total ?? total;
        clearCart(); void import("@/lib/server-cart").then((m) => m.clearServerCartAfterOrder());
        toast.success("Order placed!", `Order ${result.orderNumber ?? result.orderId} confirmed — pay on delivery`);
        notifyOrderEvent({
          title: "Order placed (COD)",
          body: `Order ${result.orderId} confirmed — ${formatINR2(due)} payable on delivery.`,
          type: "order",
          orderId: result.orderId,
        });
        onPaymentComplete(result.orderId, due);
      } else {
        setError(result.error || "Failed to place order. Please try again.");
        setProcessing(false);
      }
    } catch (err) {
      setError("Something went wrong. Please try again.");
      setProcessing(false);
    }
  };

  const placeHandler =
    paymentMethod === "razorpay"
      ? handleRazorpayPayment
      : paymentMethod === "cod"
        ? handleCOD
        : handleCredit;
  const placeDisabled = processing || items.length === 0 || !shippingAddress || Boolean(gstinError);
  const placeLabel =
    paymentMethod === "razorpay"
      ? `Pay ${formatINR2(total)} securely`
      : `Place Order • ${formatINR2(total)}`;

  // Sticky-bar gating: the floating mobile bar exists so Pay is always one
  // tap away — but it must never double the inline button or cover content.
  // Show it only once the inline CTA has been scrolled above the viewport
  // (not merely partially clipped at the bottom edge, where threshold 0.15
  // fired too early and trapped the bar over the payment options).
  const inlinePayRef = useRef<HTMLDivElement>(null);
  const [inlinePayPassed, setInlinePayPassed] = useState(false);
  useEffect(() => {
    const el = inlinePayRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const obs = new IntersectionObserver(
      ([entry]) => setInlinePayPassed(!entry.isIntersecting && entry.boundingClientRect.top < 0),
      { threshold: 0 }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  return (
    <div className="space-y-4">
      {/* Payment Methods */}
      <div className="rounded-2xl border border-[#E5DCF3] bg-white p-5 shadow-[0_1px_2px_rgba(26,10,51,0.04),0_8px_24px_-12px_rgba(45,27,105,0.12)]">
        <h4 className="text-body-md font-bold tracking-tight text-[#150726] mb-1">Payment Method</h4>
        <p className="text-micro text-[#9B8CB5] mb-3">Secured · GST invoice on every order</p>
        <div className="space-y-2">
          {[
            { id: "razorpay", label: "UPI / Card / Netbanking", icon: CreditCard, desc: "Powered by Razorpay" },
            { id: "cod", label: "Cash on Delivery", icon: Banknote, desc: "Pay when order arrives" },
            { id: "credit", label: "Business Credit Terms", icon: Building2, desc: "Net 30 · approved accounts only" },
          ].map((method) => (
            <button
              key={method.id}
              onClick={() => chooseMethod(method.id as any)}
              aria-pressed={paymentMethod === method.id}
              className={`w-full flex items-center gap-3 p-3 rounded-xl border transition-all duration-200 active:scale-[0.99] ${
                paymentMethod === method.id
                  ? "border-[#2D1B69] bg-[#F4EFFC] shadow-[0_2px_10px_-2px_rgba(45,27,105,0.18)]"
                  : "border-[#E8E0F7] bg-white hover:border-[#C9B8E8] hover:shadow-[0_2px_8px_-2px_rgba(45,27,105,0.10)]"
              }`}
            >
              <div className={`h-9 w-9 rounded-full flex items-center justify-center transition-colors ${
                paymentMethod === method.id ? "bg-[#2D1B69] text-white" : "bg-[#F0ECF9] text-[#2D1B69]"
              }`}>
                <method.icon className="h-4 w-4" />
              </div>
              <div className="text-left flex-1 min-w-0">
                <p className="text-body-sm font-semibold tracking-tight text-[#150726]">{method.label}</p>
                <p className="text-micro text-[#9B8CB5]">{method.desc}</p>
              </div>
              <span className={`flex h-5 w-5 items-center justify-center rounded-full border-2 transition-all ${
                paymentMethod === method.id ? "border-[#2D1B69] bg-[#2D1B69]" : "border-[#D9CDEF]"
              }`}>
                {paymentMethod === method.id && (
                  <Check className="h-3 w-3 text-white" strokeWidth={3.5} />
                )}
              </span>
            </button>
          ))}
        </div>

 {/* Credit terms note */}
        {paymentMethod === "credit" && (
          <div className="mt-3 rounded-xl bg-[#F0F9E8] border border-[#7CB518]/30 px-4 py-3">
            <p className="text-caption font-semibold text-[#5A8010] flex items-center gap-1.5">
              <Building2 className="h-4 w-4" /> Credit Terms — Net {creditStatus?.due_days ?? 30}
            </p>
            {!loggedIn ? (
              <p className="text-micro text-[#5C4A7A] mt-1">
                <Link href="/auth?next=%2Fcheckout" className="font-bold text-[#2D1B69] underline">
                  Sign in with your business account
                </Link>{" "}
                to view your approved Net-30 balance or apply with your GSTIN.
              </p>
            ) : creditLoading ? (
              <p className="text-micro text-[#5C4A7A] mt-1">
                Checking business credit facility...
              </p>
            ) : creditStatus?.has_account && creditStatus.is_active ? (
              <div className="mt-1 space-y-1">
                <p className="text-micro font-semibold text-[#150726]">
                  {creditStatus.organization_name || "Approved Business Account"}
                  {creditStatus.gst_number ? ` · GSTIN ${creditStatus.gst_number}` : ""}
                </p>
                <p className="text-micro text-[#5C4A7A] tabular-nums">
                  Available balance: <span className="font-bold text-[#150726]">{formatINR2(creditStatus.available_credit)}</span> of {formatINR2(creditStatus.credit_limit)} limit · Net {creditStatus.due_days} days
                </p>
                {total > creditStatus.available_credit && (
                  <p className="text-micro font-semibold text-[#AD1457]">
                    Order total exceeds available credit by {formatINR2(total - creditStatus.available_credit)} — settle open invoices or pay via Razorpay / COD.
                  </p>
                )}
              </div>
            ) : creditStatus?.has_account ? (
              <p className="text-micro text-[#5C4A7A] mt-1">
                Your Net-30 application ({creditStatus.organization_name || "Business Account"}) is pending credit team verification. Check{" "}
                <Link href="/dashboard/profile?tab=business" className="font-bold text-[#2D1B69] underline">
                  Profile → Business &amp; Credit
                </Link>{" "}
                or pay via Razorpay / COD today.
              </p>
            ) : (
              <p className="text-micro text-[#5C4A7A] mt-1">
                No active Net-30 facility linked yet.{" "}
                <Link href="/dashboard/profile?tab=business" className="font-bold text-[#2D1B69] underline">
                  Apply in Profile → Business &amp; Credit
                </Link>{" "}
                with your GSTIN &amp; PAN, or use Razorpay / COD today.
              </p>
            )}
          </div>
        )}
      </div>

      {/* Error Message */}
      {(error || gstinError) && (
        <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-body-sm text-red-700 space-y-2.5">
          <div className="flex items-start gap-2">
            <span className="text-red-500 font-bold shrink-0">!</span>
            <span>{error || gstinError}</span>
          </div>
          {codFallbackReady && pendingOrder && (
            <div className="flex flex-wrap gap-2 pt-0.5">
              <button
                type="button"
                onClick={handleRazorpayPayment}
                disabled={processing}
                className="px-3 py-1.5 rounded-lg bg-[#2D1B69] text-white text-micro font-bold hover:bg-[#1E1245] disabled:opacity-50"
              >
                Retry Online Payment
              </button>
              <button
                type="button"
                onClick={confirmPendingAsCod}
                disabled={processing}
                className="px-3 py-1.5 rounded-lg border border-[#7CB518] bg-white text-[#5A8010] text-micro font-bold hover:bg-[#F0F9E8] disabled:opacity-50"
              >
                Confirm via Cash on Delivery
              </button>
            </div>
          )}
        </div>
      )}

      {/* Server reachability — fail fast with retry instead of at tap */}
      {serverUp === false && (
        <div className="rounded-xl bg-[#FFFBF5] border border-[#FF9800]/40 px-4 py-3 flex items-center gap-3">
          <span className="h-2.5 w-2.5 rounded-full bg-[#FF9800] shrink-0" />
          <p className="flex-1 text-caption font-semibold text-[#150726]">
            Cannot reach the server. Check your connection before placing the order.
          </p>
          <button
            onClick={pingServer}
            className="px-3 py-1.5 rounded-lg bg-[#FF9800] text-white text-micro font-bold hover:opacity-90 shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* Place Order Button */}
      <div ref={inlinePayRef} className="relative group/pay">
        <button
          onClick={placeHandler}
          disabled={placeDisabled}
          className="btn-shine specular-sheen relative w-full h-12 rounded-xl bg-gradient-to-r from-[#7CB518] to-[#5A8010] text-white text-body-md font-black hover:opacity-95 transition-all hover:scale-[1.01] active:scale-[0.98] shadow-cyber-green disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 cursor-pointer border border-emerald-400/30"
        >
          {processing ? (
            <span className="flex items-center justify-center gap-2">
              <span className="h-4 w-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              Processing...
            </span>
          ) : (
            <span className="flex items-center justify-center gap-2">
              <Shield className="h-4 w-4 text-white" />
              <span>{placeLabel}</span>
            </span>
          )}
        </button>
      </div>

      {/* Trust Badges */}
      <div className="flex items-center justify-center gap-x-4 gap-y-1 flex-wrap text-tiny text-[#9B8CB5]">
        <span className="flex items-center gap-1 whitespace-nowrap"><Shield className="h-3 w-3" /> 256-bit SSL</span>
        <span className="flex items-center gap-1 whitespace-nowrap"><Truck className="h-3 w-3" /> Free ₹5000+</span>
        <span className="flex items-center gap-1 whitespace-nowrap"><Clock className="h-3 w-3" /> 7-day returns</span>
      </div>

      {/* Sticky mobile order bar — one pay CTA at a time: visible only
          after the inline button has scrolled past, so it can never
          cover the payment options or double the pay button. */}
      {inlinePayPassed && (
      <div className="amoled-glass dock-stack lg:hidden fixed left-4 right-4 z-40 rounded-2xl px-4 py-2.5 flex items-center gap-3 border-x-0 border-b-0 shadow-2xl">
        <div className="flex-1 min-w-0">
          <p className="text-tiny text-white/50">Total payable</p>
          <p className="text-body-lg font-extrabold text-white tabular-nums">{formatINR2(total)}</p>
        </div>
        <button
          onClick={placeHandler}
          disabled={placeDisabled}
          className="btn-shine specular-sheen rounded-xl bg-gradient-to-r from-[#7CB518] to-[#5A8010] px-5 py-2.5 text-body-sm font-black text-white flex-shrink-0 disabled:opacity-50 shadow-cyber-green cursor-pointer border border-emerald-400/30"
        >
          {processing ? "…" : paymentMethod === "cod" || paymentMethod === "credit" ? "Order" : "Pay"}
        </button>
      </div>
      )}
    </div>
  );
}
