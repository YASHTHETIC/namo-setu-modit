"use client";

import { useEffect, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { createApiClient } from "@foundation/api-client";
import Link from "next/link";
import {
  User, Shield, Bell, Key, Eye, EyeOff, CheckCircle, Loader2, MapPin, Plus, Trash2,
  Package, Heart, MessageCircle, Smartphone, ShieldCheck, Building2, CreditCard, CheckCircle2, Clock, FileText,
} from "lucide-react";
import { getAccessToken } from "@/lib/auth";
import { env } from "@/lib/env";
import { cn, formatINR2 } from "@/lib/utils";
import { useAddressStore } from "@/lib/address-store";
import { AddressForm } from "@/components/address-form";
import { useToast } from "@foundation/ui";
import { useCurrentUser } from "@/lib/use-current-user";
import { useAuthReady } from "@/lib/use-auth";
import { useInvoices, useMyBusinessProfile, useMyCreditStatus, useRegisterBusinessProfile } from "@/lib/modit-api";

const tabs = [
  { id: "overview", label: "Overview", icon: User },
  { id: "business", label: "Business & Credit", icon: Building2 },
  { id: "addresses", label: "Addresses", icon: MapPin },
  { id: "sessions", label: "Sessions", icon: Key },
  { id: "security", label: "Security", icon: Shield },
  { id: "notifications", label: "Notifications", icon: Bell },
] as const;

type TabId = (typeof tabs)[number]["id"];

function getClient() {
  return createApiClient({
    baseUrl: env.NEXT_PUBLIC_API_BASE_URL,
    accessToken: getAccessToken(),
  });
}

interface UserProfile {
  id?: string;
  email?: string;
  full_name?: string;
  is_verified?: boolean;
  roles?: Array<{ name: string }>;
  last_login_at?: string;
  created_at?: string;
  mfa_enabled?: boolean;
}

function OverviewTab() {
  const { isStaff } = useCurrentUser();
  const loggedIn = useAuthReady();
  const { data: business } = useMyBusinessProfile(loggedIn);
  const { data: credit } = useMyCreditStatus(loggedIn);
  const { data: user, isLoading } = useQuery<UserProfile>({
    queryKey: ["modit", "profile"],
    queryFn: () => getClient().request<UserProfile>("/auth/profile"),
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#E8E0F0] border-t-[#7CB518]" />
      </div>
    );
  }

  const infoItems = [
    { label: "Role", value: user?.roles?.[0]?.name ?? "User", color: "#2D1B69", bg: "#F0ECF9" },
    { label: "Organization", value: business?.name ? `${business.name}${business.gst_number ? ` (${business.gst_number})` : ""}` : "Individual Account", color: "#00BCD4", bg: "#E0F7FA" },
    { label: "Joined", value: user?.created_at ? new Date(user.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "N/A", color: "#7CB518", bg: "#F0F9E8" },
    { label: "Last Login", value: user?.last_login_at ? new Date(user.last_login_at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "N/A", color: "#E91E63", bg: "#FCE4EC" },
  ];

  return (
    <div className="fx-page space-y-6">
      {/* Profile header */}
      <div className="flex flex-col sm:flex-row items-center gap-4">
        <div className="relative">
          <div className="flex h-20 w-20 items-center justify-center rounded-2xl bg-gradient-to-br from-[#2D1B69] to-[#150726] text-2xl font-bold text-white shadow-lg shadow-purple-900/20">
            {user?.full_name?.charAt(0)?.toUpperCase() ?? "U"}
          </div>
          <div className="absolute -bottom-1 -right-1 h-6 w-6 rounded-full bg-[#7CB518] flex items-center justify-center border-2 border-white">
            <CheckCircle className="h-3 w-3 text-white" />
          </div>
        </div>
        <div className="text-center sm:text-left">
          <h3 className="text-title-md font-bold text-[#150726]">{user?.full_name ?? "User"}</h3>
          <p className="text-body-sm text-[#9B8CB5]">{user?.email ?? ""}</p>
          <div className="mt-1.5 flex items-center justify-center sm:justify-start gap-2">
            <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-tiny font-bold ${user?.is_verified ? "bg-[#F0F9E8] text-[#7CB518]" : "bg-[#FFF3E0] text-[#FF9800]"}`}>
              {user?.is_verified ? "Verified" : "Unverified"}
            </span>
            {user?.mfa_enabled && (
              <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-tiny font-bold bg-[#F0ECF9] text-[#2D1B69]">
                <Shield className="h-3 w-3" /> 2FA
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Quick tiles — Blinkit-app account shortcuts */}
      <div className="grid grid-cols-3 sm:grid-cols-5 gap-2.5 sm:gap-3">
        {[
          { label: "My Orders", href: "/orders", icon: Package, tint: "bg-[#F0ECF9] text-[#2D1B69]" },
          { label: "Wishlist", href: "/wishlist", icon: Heart, tint: "bg-[#FCE4EC] text-[#E91E63]" },
          { label: "Need help?", href: "/contact", icon: MessageCircle, tint: "bg-[#F0F9E8] text-[#5A8010]" },
          ...(credit?.has_account && credit.is_active ? [{ label: `Credit: ${formatINR2(credit.available_credit)}`, href: "/checkout", icon: CreditCard, tint: "bg-[#E0F7FA] text-[#00838F]" }] : []),
          ...(isStaff ? [{ label: "Admin Panel", href: "/admin", icon: ShieldCheck, tint: "bg-[#FCE4EC] text-[#E91E63]" }] : []),
        ].map((t) => (
          <Link
            key={t.label}
            href={t.href}
            className="flex flex-col items-center gap-1.5 rounded-2xl border border-[#DDD6EE] bg-white p-3 sm:p-4 hover:border-[#2D1B69] transition-all"
          >
            <span className={`h-10 w-10 rounded-xl flex items-center justify-center ${t.tint}`}>
              <t.icon className="h-5 w-5" />
            </span>
            <span className="text-caption font-bold text-[#150726] text-center leading-tight">{t.label}</span>
          </Link>
        ))}

      </div>

      {/* Info grid */}
      <div className="grid gap-3 sm:grid-cols-2">
        {infoItems.map((item) => (
          <div key={item.label} className="rounded-xl border border-[#DDD6EE] bg-white p-4 hover:shadow-md transition-shadow">
            <div className="flex items-center gap-3">
              <div className="h-9 w-9 rounded-lg flex items-center justify-center" style={{ background: item.bg }}>
                <div className="h-2.5 w-2.5 rounded-full" style={{ background: item.color }} />
              </div>
              <div>
                <p className="text-tiny font-bold uppercase tracking-wider text-[#9B8CB5]">{item.label}</p>
                <p className="text-body-sm font-bold text-[#150726] mt-0.5">{item.value}</p>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

const GSTIN_REGEX = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const PAN_REGEX = /^[A-Z]{5}\d{4}[A-Z]$/;

function BusinessAndCreditTab() {
  const loggedIn = useAuthReady();
  const toast = useToast();
  const { data: business, isLoading: bizLoading } = useMyBusinessProfile(loggedIn);
  const { data: credit, isLoading: creditLoading } = useMyCreditStatus(loggedIn);
  const { data: invoices = [] } = useInvoices(undefined, loggedIn);
  const registerBiz = useRegisterBusinessProfile();

  const [name, setName] = useState("");
  const [legalName, setLegalName] = useState("");
  const [orgType, setOrgType] = useState<"builder" | "contractor" | "enterprise" | "dealer">("builder");
  const [gstNumber, setGstNumber] = useState("");
  const [panNumber, setPanNumber] = useState("");
  const [regNumber, setRegNumber] = useState("");
  const [billingEmail, setBillingEmail] = useState("");
  const [formError, setFormError] = useState("");

  useEffect(() => {
    if (!business) return;
    setName(business.name || "");
    setLegalName(business.legal_name || "");
    if (
      business.organization_type === "builder" ||
      business.organization_type === "contractor" ||
      business.organization_type === "enterprise" ||
      business.organization_type === "dealer"
    ) {
      setOrgType(business.organization_type);
    }
    setGstNumber(business.gst_number || "");
    setPanNumber(business.pan_number || "");
    setRegNumber(business.registration_number || "");
    setBillingEmail(business.billing_email || "");
  }, [business]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError("");
    const cleanName = name.trim();
    const cleanGst = gstNumber.trim().toUpperCase();
    const cleanPan = panNumber.trim().toUpperCase();
    if (cleanName.length < 2) {
      setFormError("Company or firm name is required.");
      return;
    }
    if (!GSTIN_REGEX.test(cleanGst)) {
      setFormError("Enter a valid 15-character GSTIN (e.g. 27AABCU9603R1ZM).");
      return;
    }
    if (!PAN_REGEX.test(cleanPan)) {
      setFormError("Enter a valid 10-character PAN (e.g. AABCU9603R).");
      return;
    }

    registerBiz.mutate(
      {
        name: cleanName,
        legal_name: legalName.trim() || null,
        organization_type: orgType,
        gst_number: cleanGst,
        pan_number: cleanPan,
        registration_number: regNumber.trim() || null,
        billing_email: billingEmail.trim() || null,
      },
      {
        onSuccess: (saved) => {
          toast.success(
            "Business KYC saved",
            `${saved.name} is registered and queued for Net-30 credit review.`
          );
        },
        onError: (err: Error) => {
          setFormError(err.message || "Could not save business KYC details.");
        },
      }
    );
  };

  const utilizationPct =
    credit && credit.credit_limit > 0
      ? Math.max(0, Math.min(100, Math.round((credit.available_credit / credit.credit_limit) * 100)))
      : 0;

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-body-md font-bold text-[#150726]">Business Account &amp; Net-30 Credit</h3>
        <p className="text-micro text-[#9B8CB5] mt-0.5">
          Register your GSTIN and PAN to unlock 30-day credit terms on bulk material orders.
        </p>
      </div>

      {/* Live Net-30 Status Card */}
      <div className="rounded-2xl border border-[#DDD6EE] bg-[#F8F6FC] p-5">
        {creditLoading || bizLoading ? (
          <p className="text-caption font-bold text-[#9B8CB5]">Checking business credit status...</p>
        ) : credit?.has_account && credit.is_active ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-5 w-5 text-[#7CB518]" />
                <span className="text-body-sm font-extrabold text-[#150726]">
                  {credit.organization_name || business?.name || "Approved Business Credit"}
                </span>
              </div>
              <span className="rounded-full bg-[#F0F9E8] px-3 py-1 text-tiny font-bold text-[#5A8010]">
                Active · Net {credit.due_days} days
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 tabular-nums">
              <div className="rounded-xl bg-white border border-[#DDD6EE] p-3">
                <p className="text-tiny font-bold uppercase text-[#9B8CB5]">Available Balance</p>
                <p className="text-title-sm font-extrabold text-[#5A8010] mt-0.5">
                  {formatINR2(credit.available_credit)}
                </p>
              </div>
              <div className="rounded-xl bg-white border border-[#DDD6EE] p-3">
                <p className="text-tiny font-bold uppercase text-[#9B8CB5]">Sanctioned Limit</p>
                <p className="text-title-sm font-extrabold text-[#150726] mt-0.5">
                  {formatINR2(credit.credit_limit)}
                </p>
              </div>
            </div>

            <div>
              <div className="h-2 w-full rounded-full bg-[#E8E0F7] overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#7CB518] transition-all"
                  style={{ width: `${utilizationPct}%` }}
                />
              </div>
              <p className="text-tiny text-[#5C4A7A] mt-1 tabular-nums">
                {utilizationPct}% of Net-{credit.due_days} credit available
                {credit.gst_number ? ` · GSTIN ${credit.gst_number}` : ""}
              </p>
            </div>
          </div>
        ) : business ? (
          <div className="flex items-start gap-3">
            <Clock className="h-5 w-5 text-[#FF9800] shrink-0 mt-0.5" />
            <div>
              <p className="text-body-sm font-extrabold text-[#150726]">
                {business.name} — Pending Net-30 Credit Approval
              </p>
              <p className="text-micro text-[#5C4A7A] mt-1">
                GSTIN <span className="font-mono font-bold text-[#150726]">{business.gst_number || "N/A"}</span> &amp; PAN{" "}
                <span className="font-mono font-bold text-[#150726]">{business.pan_number || "N/A"}</span> are queued for our credit team review. You can continue ordering via Razorpay or COD meanwhile.
              </p>
            </div>
          </div>
        ) : (
          <div className="flex items-start gap-3">
            <CreditCard className="h-5 w-5 text-[#2D1B69] shrink-0 mt-0.5" />
            <div>
              <p className="text-body-sm font-extrabold text-[#150726]">Apply for Net-30 Business Credit</p>
              <p className="text-micro text-[#5C4A7A] mt-1">
                Submit your GSTIN and PAN below so our credit desk can verify your firm and enable Net-30 billing at checkout.
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Business KYC Form */}
      <form onSubmit={handleSubmit} className="space-y-3 rounded-2xl border border-[#DDD6EE] bg-white p-5">
        <p className="text-body-sm font-extrabold text-[#150726]">
          {business ? "Update Company KYC Details" : "Company KYC Details"}
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block">
            <span className="block text-micro font-bold text-[#5C4A7A] mb-1">Trading / Company Name *</span>
            <input
              type="text"
              aria-label="Company Name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Apex Infra Builders"
              className="w-full rounded-xl border border-[#DDD6EE] px-3 py-2 text-body-sm font-medium text-[#150726] outline-none focus:border-[#2D1B69]"
            />
          </label>
          <label className="block">
            <span className="block text-micro font-bold text-[#5C4A7A] mb-1">Business Type *</span>
            <select
              aria-label="Business Type"
              value={orgType}
              onChange={(e) => setOrgType(e.target.value as "builder" | "contractor" | "enterprise" | "dealer")}
              className="w-full rounded-xl border border-[#DDD6EE] bg-white px-3 py-2 text-body-sm font-medium text-[#150726] outline-none focus:border-[#2D1B69]"
            >
              <option value="builder">Builder / Developer</option>
              <option value="contractor">Civil / MEP Contractor</option>
              <option value="enterprise">Enterprise Procurement</option>
              <option value="dealer">Hardware Dealer</option>
            </select>
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block">
            <span className="block text-micro font-bold text-[#5C4A7A] mb-1">GSTIN (15 characters) *</span>
            <input
              type="text"
              aria-label="Business GSTIN"
              maxLength={15}
              value={gstNumber}
              onChange={(e) => setGstNumber(e.target.value.toUpperCase())}
              placeholder="27AABCU9603R1ZM"
              className="w-full rounded-xl border border-[#DDD6EE] px-3 py-2 text-body-sm font-mono font-bold text-[#150726] uppercase outline-none focus:border-[#2D1B69]"
            />
          </label>
          <label className="block">
            <span className="block text-micro font-bold text-[#5C4A7A] mb-1">PAN (10 characters) *</span>
            <input
              type="text"
              aria-label="Business PAN"
              maxLength={10}
              value={panNumber}
              onChange={(e) => setPanNumber(e.target.value.toUpperCase())}
              placeholder="AABCU9603R"
              className="w-full rounded-xl border border-[#DDD6EE] px-3 py-2 text-body-sm font-mono font-bold text-[#150726] uppercase outline-none focus:border-[#2D1B69]"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block">
            <span className="block text-micro font-bold text-[#5C4A7A] mb-1">Legal Entity Name (optional)</span>
            <input
              type="text"
              aria-label="Legal Entity Name"
              value={legalName}
              onChange={(e) => setLegalName(e.target.value)}
              placeholder="As on GST certificate"
              className="w-full rounded-xl border border-[#DDD6EE] px-3 py-2 text-body-sm font-medium text-[#150726] outline-none focus:border-[#2D1B69]"
            />
          </label>
          <label className="block">
            <span className="block text-micro font-bold text-[#5C4A7A] mb-1">CIN / MSME Udyam (optional)</span>
            <input
              type="text"
              aria-label="Registration Number"
              value={regNumber}
              onChange={(e) => setRegNumber(e.target.value)}
              placeholder="CIN or UDYAM-..."
              className="w-full rounded-xl border border-[#DDD6EE] px-3 py-2 text-body-sm font-medium text-[#150726] outline-none focus:border-[#2D1B69]"
            />
          </label>
        </div>

        <label className="block">
          <span className="block text-micro font-bold text-[#5C4A7A] mb-1">Accounts / Billing Email (optional)</span>
          <input
            type="email"
            aria-label="Billing Email"
            value={billingEmail}
            onChange={(e) => setBillingEmail(e.target.value)}
            placeholder="accounts@company.in"
            className="w-full rounded-xl border border-[#DDD6EE] px-3 py-2 text-body-sm font-medium text-[#150726] outline-none focus:border-[#2D1B69]"
          />
        </label>

        {formError && (
          <p className="rounded-xl bg-[#FCE4EC] px-3 py-2 text-micro font-bold text-[#AD1457]">{formError}</p>
        )}

        <button
          type="submit"
          disabled={registerBiz.isPending}
          className="w-full sm:w-auto px-6 h-11 rounded-xl bg-[#2D1B69] text-white text-body-sm font-bold hover:bg-[#1E1245] disabled:opacity-50 transition-all"
        >
          {registerBiz.isPending ? "Submitting..." : business ? "Save Company Details" : "Submit for Net-30 Credit"}
        </button>
      </form>

      {/* Net-30 / Organization Invoices */}
      {invoices.length > 0 && (
        <div className="rounded-2xl border border-[#DDD6EE] bg-white p-5 space-y-2.5">
          <div className="flex items-center gap-2">
            <FileText className="h-4 w-4 text-[#2D1B69]" />
            <p className="text-body-sm font-extrabold text-[#150726]">Business Invoices</p>
          </div>
          <div className="space-y-2">
            {invoices.slice(0, 6).map((inv) => (
              <div
                key={inv.id}
                className="flex items-center justify-between gap-3 rounded-xl bg-[#F8F6FC] px-3.5 py-2.5 text-caption"
              >
                <div>
                  <p className="font-bold text-[#150726]">{inv.invoice_number}</p>
                  <p className="text-tiny text-[#9B8CB5]">
                    Issued {String(inv.invoice_date).slice(0, 10)}
                    {inv.due_date ? ` · Due ${String(inv.due_date).slice(0, 10)}` : ""}
                  </p>
                </div>
                <div className="text-right tabular-nums">
                  <p className="font-extrabold text-[#150726]">{formatINR2(inv.grand_total)}</p>
                  <span
                    className={`inline-block rounded-full px-2 py-0.5 text-tiny font-bold uppercase ${
                      inv.status === "paid"
                        ? "bg-[#F0F9E8] text-[#5A8010]"
                        : inv.status === "cancelled"
                        ? "bg-[#FCE4EC] text-[#AD1457]"
                        : "bg-[#F0ECF9] text-[#2D1B69]"
                    }`}
                  >
                    {inv.status}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function AddressesTab() {
  const toast = useToast();
  const {
    addresses, selectedAddressId, selectAddress, addAddress,
    deleteAddress, setDefault,
  } = useAddressStore();
  const [showForm, setShowForm] = useState(false);

  return (
    <div>
      <h3 className="text-body-md font-bold text-[#150726]">Saved Addresses</h3>
      <p className="text-micro text-[#9B8CB5] mt-0.5">Used at checkout for fast delivery.</p>
      <div className="mt-4 space-y-2">
        {addresses.length === 0 && !showForm && (
          <p className="text-body-sm text-[#9B8CB5]">No addresses yet — add your site or home below.</p>
        )}
        {addresses.map((addr) => (
          <div
            key={addr.id}
            className={`flex items-start gap-3 p-3 rounded-xl border-2 transition-all ${
              selectedAddressId === addr.id ? "border-[#2D1B69] bg-[#F0ECF9]" : "border-[#DDD6EE] bg-white"
            }`}
          >
            <button onClick={() => selectAddress(addr.id)} className="flex-1 text-left flex items-start gap-3">
              <div className={`mt-0.5 h-4 w-4 rounded-full border-2 flex items-center justify-center flex-shrink-0 ${
                selectedAddressId === addr.id ? "border-[#2D1B69]" : "border-[#DDD6EE]"
              }`}>
                {selectedAddressId === addr.id && <div className="h-2 w-2 rounded-full bg-[#2D1B69]" />}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-caption font-bold text-[#150726]">{addr.label}</span>
                  <span className="px-1.5 py-0.5 rounded text-tiny font-bold bg-[#F0ECF9] text-[#2D1B69] uppercase">{addr.type}</span>
                  {addr.isDefault && <span className="px-1.5 py-0.5 rounded bg-[#7CB518]/10 text-tiny font-bold text-[#7CB518]">DEFAULT</span>}
                </div>
                <p className="text-caption text-[#150726] mt-0.5">{addr.name} · {addr.phone}</p>
                <p className="text-micro text-[#9B8CB5]">{addr.line1}, {addr.city}, {addr.state} - {addr.pincode}</p>
              </div>
            </button>
            <div className="flex items-center gap-1 flex-shrink-0">
              {!addr.isDefault && (
                <button
                  onClick={() => {
                    setDefault(addr.id);
                    toast.success("Default updated", `${addr.label} is now default.`);
                  }}
                  className="px-2 py-1 rounded-lg text-tiny font-bold text-[#7CB518] hover:bg-[#F0F9E8]"
                >
                  Default
                </button>
              )}
              <button
                onClick={() => {
                  deleteAddress(addr.id);
                  toast.success("Address removed", addr.label);
                }}
                className="p-1.5 rounded-lg text-[#9B8CB5] hover:text-red-500 hover:bg-red-50"
                title="Delete"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>

      {showForm ? (
        <div className="mt-3">
          <AddressForm
            onSave={(v) => {
              addAddress({ ...v, isDefault: addresses.length === 0 });
              toast.success("Address saved!", `${v.label} added successfully`);
              setShowForm(false);
            }}
            onCancel={() => setShowForm(false)}
          />
        </div>
      ) : (
        <button
          onClick={() => setShowForm(true)}
          className="mt-3 w-full flex items-center justify-center gap-2 p-3 rounded-xl border-2 border-dashed border-[#DDD6EE] text-caption font-semibold text-[#9B8CB5] hover:border-[#2D1B69] hover:text-[#2D1B69] transition-all"
        >
          <Plus className="h-4 w-4" /> Add New Address
        </button>
      )}
    </div>
  );
}

interface SessionInfo {
  id: string;
  ip_address?: string;
  user_agent?: string;
  created_at?: string;
  expires_at?: string;
  is_current?: boolean;
}

function SessionsTab() {
  const { data: sessions, isLoading } = useQuery<SessionInfo[]>({
    queryKey: ["modit", "sessions"],
    queryFn: async () => {
      const res = await getClient().request<{ sessions: SessionInfo[] }>("/auth/sessions");
      return res.sessions ?? [];
    },
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#E8E0F0] border-t-[#7CB518]" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <h3 className="text-body-md font-bold text-[#150726]">Active Sessions</h3>
      {(!sessions || (sessions as SessionInfo[]).length === 0) ? (
        <div className="py-8 text-center">
          <Key className="h-8 w-8 text-[#9B8CB5]/30 mx-auto mb-2" />
          <p className="text-body-sm text-[#9B8CB5]">No active sessions found.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {(sessions as SessionInfo[]).map((session) => (
            <div
              key={session.id}
              className="flex items-center justify-between rounded-xl border border-[#DDD6EE] bg-white p-4 hover:shadow-md transition-shadow"
            >
              <div className="min-w-0 flex-1">
                <p className="text-body-sm font-bold text-[#150726] truncate">
                  {session.user_agent || "Unknown device"}
                </p>
                <p className="text-micro text-[#9B8CB5] mt-0.5">
                  IP: {session.ip_address ?? "Unknown"} · {session.created_at ? new Date(session.created_at).toLocaleString() : ""}
                </p>
              </div>
              {session.is_current && (
                <span className="shrink-0 inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-tiny font-bold bg-[#F0F9E8] text-[#7CB518]">
                  <div className="h-1.5 w-1.5 rounded-full bg-[#7CB518] animate-pulse" /> Current
                </span>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function SecurityTab() {
  const queryClient = useQueryClient();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [passwordMsg, setPasswordMsg] = useState("");
  const [passwordErr, setPasswordErr] = useState("");

  const changePasswordMutation = useMutation({
    mutationFn: async () => {
      setPasswordMsg("");
      setPasswordErr("");
      if (newPassword !== confirmPassword) throw new Error("Passwords do not match");
      const client = getClient();
      await client.request("/auth/change-password", {
        method: "POST",
        body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
      });
    },
    onSuccess: () => {
      setPasswordMsg("Password changed successfully.");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    },
    onError: (err: Error) => {
      setPasswordErr(err.message || "Failed to change password.");
    },
  });

  const [mfaSetup, setMfaSetup] = useState<{ secret: string; recovery_codes: string[] } | null>(null);
  const enable2faMutation = useMutation({
    mutationFn: async () => {
      const client = getClient();
      return client.request<{ secret: string; recovery_codes: string[] }>("/auth/2fa/enable", { method: "POST" });
    },
    onSuccess: (data) => {
      setMfaSetup(data);
      queryClient.invalidateQueries({ queryKey: ["modit", "profile"] });
    },
  });

  return (
    <div className="space-y-8">
      {/* Change Password */}
      <div>
        <h3 className="mb-4 text-body-md font-bold text-[#150726]">Change Password</h3>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            changePasswordMutation.mutate();
          }}
          className="max-w-md space-y-4"
        >
          {passwordMsg && (
            <div className="rounded-xl bg-[#F0F9E8] border border-[#C5E1A5] p-3 text-body-sm font-medium text-[#7CB518] flex items-center gap-2">
              <CheckCircle className="h-4 w-4 shrink-0" /> {passwordMsg}
            </div>
          )}
          {passwordErr && (
            <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-body-sm font-medium text-red-600 flex items-center gap-2">
              <div className="h-4 w-4 rounded-full bg-red-100 flex items-center justify-center shrink-0">
                <span className="text-tiny font-bold text-red-500">!</span>
              </div>
              {passwordErr}
            </div>
          )}

          <div className="space-y-1.5">
            <label className="text-caption font-bold text-[#150726]">Current Password</label>
            <div className="relative">
              <input
                type={showCurrent ? "text" : "password"}
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                required
                placeholder="Enter current password"
                className="w-full border-2 border-[#E8E0F0] rounded-xl pl-4 pr-11 py-3 text-body-sm text-[#150726] placeholder:text-[#B8A9CC] focus:outline-none focus:border-[#7CB518] focus:ring-2 focus:ring-[#7CB518]/10 transition-all"
              />
              <button
                type="button"
                onClick={() => setShowCurrent(!showCurrent)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#9B8CB5] hover:text-[#2D1B69] transition-colors"
              >
                {showCurrent ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-caption font-bold text-[#150726]">New Password</label>
            <div className="relative">
              <input
                type={showNew ? "text" : "password"}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
                minLength={8}
                placeholder="Min 8 characters"
                className="w-full border-2 border-[#E8E0F0] rounded-xl pl-4 pr-11 py-3 text-body-sm text-[#150726] placeholder:text-[#B8A9CC] focus:outline-none focus:border-[#7CB518] focus:ring-2 focus:ring-[#7CB518]/10 transition-all"
              />
              <button
                type="button"
                onClick={() => setShowNew(!showNew)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#9B8CB5] hover:text-[#2D1B69] transition-colors"
              >
                {showNew ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-caption font-bold text-[#150726]">Confirm Password</label>
            <input
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
              minLength={8}
              placeholder="Re-enter password"
              className="w-full border-2 border-[#E8E0F0] rounded-xl px-4 py-3 text-body-sm text-[#150726] placeholder:text-[#B8A9CC] focus:outline-none focus:border-[#7CB518] focus:ring-2 focus:ring-[#7CB518]/10 transition-all"
            />
          </div>

          <button
            type="submit"
            disabled={changePasswordMutation.isPending}
            className="w-full h-11 rounded-xl bg-[#7CB518] text-white text-body-sm font-bold hover:bg-[#6A9C14] transition-all hover:scale-[1.01] active:scale-[0.99] shadow-lg shadow-green-500/25 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
          >
            {changePasswordMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {changePasswordMutation.isPending ? "Changing..." : "Change Password"}
          </button>
        </form>
      </div>

      {/* Two-Factor Authentication */}
      <div className="rounded-xl border border-[#DDD6EE] bg-white p-5">
        <div className="flex items-center gap-3 mb-3">
          <div className="h-10 w-10 rounded-xl bg-[#F0ECF9] flex items-center justify-center">
            <Shield className="h-5 w-5 text-[#2D1B69]" />
          </div>
          <div>
            <h3 className="text-body-md font-bold text-[#150726]">Two-Factor Authentication</h3>
            <p className="text-caption text-[#9B8CB5]">Add an extra layer of security</p>
          </div>
        </div>
        <button
          onClick={() => enable2faMutation.mutate()}
          disabled={enable2faMutation.isPending}
          className="h-10 px-4 rounded-xl border-2 border-[#2D1B69] bg-white text-body-sm font-bold text-[#2D1B69] hover:bg-[#F0ECF9] transition-all flex items-center justify-center gap-2 disabled:opacity-50"
        >
          {enable2faMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          {enable2faMutation.isPending ? "Enabling..." : "Enable 2FA"}
        </button>
        {mfaSetup && (
          <div className="mt-4 rounded-xl border border-[#DDD6EE] bg-[#F8F6FC] p-4 space-y-2">
            <p className="text-caption font-bold text-[#150726]">Authenticator Setup Key</p>
            <p className="font-mono text-body-sm font-bold text-[#2D1B69] select-all break-all">{mfaSetup.secret}</p>
            <p className="text-micro text-[#9B8CB5]">Save your recovery codes in a safe place:</p>
            <div className="flex flex-wrap gap-1.5">
              {mfaSetup.recovery_codes.map((code) => (
                <span key={code} className="rounded bg-white border border-[#DDD6EE] px-2 py-0.5 font-mono text-micro text-[#150726]">
                  {code}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function NotificationsPreferencesTab() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [prefs, setPrefs] = useState({
    email_notifications: true,
    push_notifications: true,
    order_updates: true,
    rfq_updates: true,
    inventory_alerts: true,
    weekly_digest: false,
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      const client = getClient();
      await client.request("/auth/profile", {
        method: "PUT",
        body: JSON.stringify({ notification_preferences_json: JSON.stringify(prefs) }),
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["modit", "profile"] });
      toast.success("Saved", "Notification preferences updated.");
    },
    onError: (err: Error) => {
      toast.error("Save failed", err.message || "Could not update preferences.");
    },
  });

  const Toggle = ({
    label,
    description,
    checked,
    onChange,
  }: {
    label: string;
    description?: string;
    checked: boolean;
    onChange: (v: boolean) => void;
  }) => (
    <label className="flex cursor-pointer items-center justify-between rounded-xl border border-[#DDD6EE] bg-white p-4 hover:shadow-md transition-shadow">
      <div>
        <span className="text-body-sm font-bold text-[#150726]">{label}</span>
        {description && <p className="text-micro text-[#9B8CB5] mt-0.5">{description}</p>}
      </div>
      <div
        className={cn(
          "relative h-6 w-11 rounded-full transition-colors",
          checked ? "bg-[#7CB518]" : "bg-[#DDD6EE]"
        )}
        onClick={() => onChange(!checked)}
      >
        <div
          className={cn(
            "absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform",
            checked ? "translate-x-5" : "translate-x-0.5"
          )}
        />
      </div>
    </label>
  );

  return (
    <div className="space-y-4">
      <h3 className="text-body-md font-bold text-[#150726]">Notification Preferences</h3>
      <div className="space-y-2">
        <Toggle
          label="Email notifications"
          description="Receive updates via email"
          checked={prefs.email_notifications}
          onChange={(v) => setPrefs({ ...prefs, email_notifications: v })}
        />
        <Toggle
          label="Push notifications"
          description="Browser push alerts"
          checked={prefs.push_notifications}
          onChange={(v) => setPrefs({ ...prefs, push_notifications: v })}
        />
        <Toggle
          label="Order updates"
          description="Status changes and delivery"
          checked={prefs.order_updates}
          onChange={(v) => setPrefs({ ...prefs, order_updates: v })}
        />
        <Toggle
          label="RFQ updates"
          description="Quotes and responses"
          checked={prefs.rfq_updates}
          onChange={(v) => setPrefs({ ...prefs, rfq_updates: v })}
        />
        <Toggle
          label="Inventory alerts"
          description="Low stock warnings"
          checked={prefs.inventory_alerts}
          onChange={(v) => setPrefs({ ...prefs, inventory_alerts: v })}
        />
        <Toggle
          label="Weekly digest"
          description="Summary of activity"
          checked={prefs.weekly_digest}
          onChange={(v) => setPrefs({ ...prefs, weekly_digest: v })}
        />
      </div>
      <button
        onClick={() => saveMutation.mutate()}
        disabled={saveMutation.isPending}
        className="h-11 rounded-xl bg-[#7CB518] text-white text-body-sm font-bold hover:bg-[#6A9C14] transition-all hover:scale-[1.01] active:scale-[0.99] shadow-lg shadow-green-500/25 disabled:opacity-50 flex items-center justify-center gap-2"
      >
        {saveMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
        {saveMutation.isPending ? "Saving..." : "Save Preferences"}
      </button>
    </div>
  );
}

export default function ProfilePage() {
  const [activeTab, setActiveTab] = useState<TabId>("overview");

  useEffect(() => {
    if (typeof window === "undefined") return;
    const requested = new URLSearchParams(window.location.search).get("tab");
    if (requested && tabs.some((t) => t.id === requested)) {
      setActiveTab(requested as TabId);
    }
  }, []);

  return (
    <div className="fx-page space-y-6">
      {/* Header */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#2D1B69] to-[#150726] p-6 text-white">
        <div className="absolute -top-10 -right-10 h-32 w-32 rounded-full bg-[#7CB518]/20 blur-2xl" />
        <div className="absolute -bottom-10 -left-10 h-24 w-24 rounded-full bg-[#E91E63]/20 blur-2xl" />
        <div className="absolute top-0 left-0 w-full h-[2px] bg-gradient-to-r from-[#7CB518] via-[#E91E63] to-[#00BCD4]" />
        <div className="relative z-10">
          <div className="flex items-center gap-2 mb-1">
            <User className="h-4 w-4 text-[#7CB518]" />
            <span className="text-micro font-bold uppercase tracking-wider text-[#7CB518]">Account</span>
          </div>
          <h1 className="text-title-lg font-extrabold">Profile & Settings</h1>
          <p className="mt-1 text-body-sm text-white/60">Manage your account preferences</p>
        </div>
      </div>

      <div className="flex flex-col gap-6 lg:flex-row">
        {/* Tab nav */}
        <div className="w-full shrink-0 lg:w-56">
          <nav className="flex gap-1 overflow-x-auto rounded-2xl border border-[#DDD6EE] bg-white p-1.5 lg:flex-col">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={cn(
                    "flex items-center gap-2.5 rounded-xl px-4 py-2.5 text-body-sm font-bold transition-all whitespace-nowrap",
                    activeTab === tab.id
                      ? "bg-[#2D1B69] text-white shadow-lg shadow-purple-900/20"
                      : "text-[#9B8CB5] hover:bg-[#F0ECF9] hover:text-[#2D1B69]"
                  )}
                >
                  <Icon className="h-4 w-4" />
                  {tab.label}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Tab content */}
        <div className="flex-1">
          <div className="rounded-2xl border border-[#DDD6EE] bg-white p-6">
            {activeTab === "overview" && <OverviewTab />}
            {activeTab === "business" && <BusinessAndCreditTab />}
            {activeTab === "addresses" && <AddressesTab />}
            {activeTab === "sessions" && <SessionsTab />}
            {activeTab === "security" && <SecurityTab />}
            {activeTab === "notifications" && <NotificationsPreferencesTab />}
          </div>
        </div>
      </div>
    </div>
  );
}
