"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowLeft, Headset, Mail, MapPin, Clock, Send, CheckCircle2 } from "lucide-react";
import { useAuthReady } from "@/lib/use-auth";
import { useCreateSupportConversation, usePostSupportMessage } from "@/lib/modit-api";
import { useToast } from "@foundation/ui";

const rows = [
  { icon: Mail, label: "Email us", value: "support@modit.in", href: "mailto:support@modit.in" },
  { icon: Headset, label: "In-app support chat", value: "Tap the chat bubble, bottom-right on any page", href: null },
  { icon: Clock, label: "Support hours", value: "Mon-Sat, 9:00 AM - 7:00 PM IST", href: null },
  { icon: MapPin, label: "Warehouse", value: "MODIT Fulfilment Centre, Noida 201301, UP", href: null },
];

const TOPICS = [
  "Bulk Order / Quote Inquiry",
  "Business Net-30 Credit Activation",
  "Order Delivery / GST Invoice Help",
  "Supplier Onboarding Inquiry",
];

export default function ContactPage() {
  const loggedIn = useAuthReady();
  const createConv = useCreateSupportConversation();
  const postMsg = usePostSupportMessage();
  const toast = useToast();

  const [topic, setTopic] = useState(TOPICS[0]);
  const [phone, setPhone] = useState("");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submittedTicket, setSubmittedTicket] = useState<{ id: string; reply?: string } | null>(null);
  const [guestPreparedHref, setGuestPreparedHref] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleanMsg = message.trim();
    if (!cleanMsg) {
      toast.error("Message required", "Please describe your project, order ID, or credit inquiry.");
      return;
    }
    const cleanPhone = phone.trim();
    const fullBody = cleanPhone ? `${cleanMsg}

Callback phone: ${cleanPhone}` : cleanMsg;

    if (!loggedIn) {
      const mailtoHref = `mailto:support@modit.in?subject=${encodeURIComponent(`[MODIT] ${topic}`)}&body=${encodeURIComponent(fullBody)}`;
      setGuestPreparedHref(mailtoHref);
      window.location.href = mailtoHref;
      return;
    }

    setSubmitting(true);
    try {
      const conv = await createConv.mutateAsync({ subject: topic });
      const botReply = await postMsg.mutateAsync({ conversationId: conv.id, body: fullBody });
      setSubmittedTicket({ id: conv.id, reply: botReply.body });
      setMessage("");
      setPhone("");
      toast.success("Support ticket created", "Our procurement & support desk has logged your inquiry.");
    } catch (err) {
      toast.error("Could not send inquiry", err instanceof Error ? err.message : "Please try again or email support@modit.in.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fx-page min-h-screen bg-[#F8F6FC]">
      <div className="mx-auto max-w-[800px] px-4 py-8 sm:px-6">
        <Link href="/" className="inline-flex items-center gap-1.5 text-caption text-[#9B8CB5] hover:text-[#2D1B69]">
          <ArrowLeft className="h-3 w-3" /> Back to home
        </Link>
        <div className="mt-3 rounded-2xl border border-[#DDD6EE] bg-white p-6 sm:p-8">
          <div className="flex items-center gap-3 mb-5">
            <div className="h-11 w-11 rounded-xl bg-[#F0F9E8] flex items-center justify-center">
              <Headset className="h-5 w-5 text-[#7CB518]" />
            </div>
            <div>
              <h1 className="text-title-lg font-extrabold text-[#150726]">Contact Us</h1>
              <p className="text-micro text-[#9B8CB5]">Real humans, contractor-friendly hours</p>
            </div>
          </div>

          <div className="space-y-3">
            {rows.map((r) => (
              <div key={r.label} className="flex items-start gap-3 rounded-xl bg-[#F8F6FC] p-3.5">
                <r.icon className="h-4 w-4 text-[#2D1B69] shrink-0 mt-0.5" />
                <div>
                  <p className="text-micro font-semibold text-[#9B8CB5]">{r.label}</p>
                  {r.href ? (
                    <a href={r.href} className="text-caption font-bold text-[#2D1B69] hover:underline">{r.value}</a>
                  ) : (
                    <p className="text-caption font-bold text-[#150726]">{r.value}</p>
                  )}
                </div>
              </div>
            ))}
          </div>

          <p className="mt-5 text-body-sm text-[#5C4A7A]">
            For order issues, keep your order ID ready — it looks like <span className="font-bold text-[#150726]">ORD-2026-XXXXXX</span> and is visible on Orders. GST invoice help, bulk quotes and contractor accounts are all handled on the same email.
          </p>
        </div>

        <div className="mt-5 rounded-2xl border border-[#DDD6EE] bg-white p-6 sm:p-8">
          <h2 className="text-heading-md font-extrabold text-[#150726]">Send an Inquiry or Callback Request</h2>
          <p className="text-micro text-[#9B8CB5] mt-1">
            {loggedIn
              ? "Creates an in-app support ticket directly with the MODIT desk."
              : "Opens a prefilled email to support@modit.in, or sign in for live in-app ticket tracking."}
          </p>

          {submittedTicket ? (
            <div className="mt-4 rounded-xl border border-[#7CB518]/40 bg-[#F0F9E8] p-4 space-y-2">
              <p className="text-caption font-bold text-[#5A8010] flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4" /> Inquiry logged (#{submittedTicket.id.slice(0, 8)})
              </p>
              {submittedTicket.reply && (
                <p className="text-micro text-[#150726]">{submittedTicket.reply}</p>
              )}
              <button
                type="button"
                onClick={() => setSubmittedTicket(null)}
                className="text-micro font-bold text-[#2D1B69] hover:underline"
              >
                Send another inquiry
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="mt-4 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block">
                  <span className="block text-micro font-semibold text-[#5C4A7A] mb-1">Topic</span>
                  <select
                    aria-label="Inquiry topic"
                    value={topic}
                    onChange={(e) => setTopic(e.target.value)}
                    className="w-full rounded-xl border border-[#DDD6EE] bg-white px-3 py-2 text-body-sm text-[#150726] outline-none focus:border-[#2D1B69]"
                  >
                    {TOPICS.map((t) => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="block text-micro font-semibold text-[#5C4A7A] mb-1">Callback Phone (optional)</span>
                  <input
                    type="tel"
                    aria-label="Callback phone number" name="phone" autoComplete="tel-national"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 98XXXXXXXX"
                    className="w-full rounded-xl border border-[#DDD6EE] px-3 py-2 text-body-sm text-[#150726] outline-none focus:border-[#2D1B69]"
                  />
                </label>
              </div>
              <label className="block">
                <span className="block text-micro font-semibold text-[#5C4A7A] mb-1">Details / Order ID / Site Location</span>
                <textarea
                  rows={4}
                  aria-label="Inquiry message"
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Share materials list, delivery pincode, GSTIN for Net-30 credit review, or your ORD-2026-... ID"
                  className="w-full rounded-xl border border-[#DDD6EE] px-3 py-2 text-body-sm text-[#150726] outline-none focus:border-[#2D1B69]"
                />
              </label>

              {guestPreparedHref && (
                <div className="rounded-xl border border-[#DDD6EE] bg-[#F8F6FC] p-3 text-micro text-[#5C4A7A]">
                  Email draft prepared for <span className="font-bold text-[#150726]">support@modit.in</span>.{" "}
                  <a href={guestPreparedHref} className="font-bold text-[#2D1B69] underline">Open email client</a>
                  {" · "}
                  <Link href="/auth?next=/contact" className="font-bold text-[#2D1B69] underline">Sign in</Link> for instant in-app ticket tracking.
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                {!loggedIn && (
                  <Link href="/auth?next=/contact" className="text-micro font-semibold text-[#2D1B69] hover:underline">
                    Sign in for instant in-app support tracking →
                  </Link>
                )}
                <button
                  type="submit"
                  disabled={submitting}
                  className="ml-auto inline-flex items-center gap-1.5 rounded-xl bg-[#2D1B69] text-white px-5 py-2.5 text-caption font-bold hover:bg-[#1E1245] disabled:opacity-50 transition-all"
                >
                  <Send className="h-3.5 w-3.5" />
                  {submitting ? "Sending..." : loggedIn ? "Submit Support Ticket" : "Email Support Team"}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
