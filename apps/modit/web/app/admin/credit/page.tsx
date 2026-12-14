"use client";

import { useMemo, useState } from "react";
import { Building2, CheckCircle2, Clock, CreditCard, PauseCircle, Plus, Search, ShieldCheck, X } from "lucide-react";
import {
  type CreditAccountItem,
  useAdminCreditAccounts,
  useUpsertAdminCreditAccount,
} from "@/lib/modit-api";
import { formatINR2 } from "@/lib/utils";
import { useToast } from "@foundation/ui";

type FilterTab = "all" | "pending" | "active" | "paused";

interface FacilityFormState {
  organizationId: string;
  organizationName: string;
  creditLimit: string;
  availableCredit: string;
  dueDays: string;
  isActive: boolean;
}

const emptyForm: FacilityFormState = {
  organizationId: "",
  organizationName: "",
  creditLimit: "100000",
  availableCredit: "",
  dueDays: "30",
  isActive: true,
};

export default function AdminCreditPage() {
  const { data: accounts = [], isLoading, isError, error } = useAdminCreditAccounts(true);
  const upsertCredit = useUpsertAdminCreditAccount();
  const toast = useToast();

  const [tab, setTab] = useState<FilterTab>("all");
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<FacilityFormState | null>(null);
  const [formError, setFormError] = useState("");

  const stats = useMemo(() => {
    const active = accounts.filter((a) => a.is_active);
    const pending = accounts.filter((a) => !a.is_active && Number(a.credit_limit) === 0);
    const totalLimit = active.reduce((acc, a) => acc + Number(a.credit_limit || 0), 0);
    const totalAvailable = active.reduce((acc, a) => acc + Number(a.available_credit || 0), 0);
    return {
      activeCount: active.length,
      pendingCount: pending.length,
      totalLimit,
      totalAvailable,
    };
  }, [accounts]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return accounts.filter((a) => {
      if (tab === "pending" && (a.is_active || Number(a.credit_limit) > 0)) return false;
      if (tab === "active" && !a.is_active) return false;
      if (tab === "paused" && (a.is_active || Number(a.credit_limit) === 0)) return false;
      if (!q) return true;
      return (
        (a.organization_name || "").toLowerCase().includes(q) ||
        (a.gst_number || "").toLowerCase().includes(q) ||
        (a.pan_number || "").toLowerCase().includes(q) ||
        a.organization_id.toLowerCase().includes(q)
      );
    });
  }, [accounts, tab, search]);

  const openEditor = (item?: CreditAccountItem) => {
    setFormError("");
    if (!item) {
      setEditing(emptyForm);
      return;
    }
    const existingLimit = Number(item.credit_limit || 0);
    setEditing({
      organizationId: item.organization_id,
      organizationName: item.organization_name || item.organization_id,
      creditLimit: String(existingLimit > 0 ? existingLimit : 100000),
      availableCredit: existingLimit > 0 ? String(item.available_credit) : "",
      dueDays: String(item.due_days || 30),
      isActive: item.is_active ? true : existingLimit === 0,
    });
  };

  const handleSave = () => {
    if (!editing) return;
    setFormError("");
    const orgId = editing.organizationId.trim();
    if (!orgId) {
      setFormError("Organization ID is required.");
      return;
    }
    const creditLimit = Number(editing.creditLimit);
    const dueDays = Number(editing.dueDays || 30);
    const availRaw = editing.availableCredit.trim();
    const availableCredit = availRaw === "" ? null : Number(availRaw);

    if (!Number.isFinite(creditLimit) || creditLimit < 0) {
      setFormError("Credit limit must be zero or greater.");
      return;
    }
    if (!Number.isInteger(dueDays) || dueDays < 1 || dueDays > 365) {
      setFormError("Due days must be between 1 and 365.");
      return;
    }
    if (availableCredit !== null && (!Number.isFinite(availableCredit) || availableCredit < 0 || availableCredit > creditLimit)) {
      setFormError("Available balance must be between 0 and the credit limit.");
      return;
    }

    upsertCredit.mutate(
      {
        organization_id: orgId,
        credit_limit: creditLimit,
        available_credit: availableCredit,
        due_days: dueDays,
        is_active: editing.isActive,
      },
      {
        onSuccess: (saved) => {
          toast.success(
            saved.is_active ? "Net-30 credit active" : "Credit facility paused",
            `${saved.organization_name || saved.organization_id} — ${formatINR2(saved.credit_limit)} limit`
          );
          setEditing(null);
        },
        onError: (e: Error) => setFormError(e.message || "Could not save credit terms."),
      }
    );
  };

  const quickToggle = (item: CreditAccountItem) => {
    upsertCredit.mutate(
      {
        organization_id: item.organization_id,
        credit_limit: Number(item.credit_limit),
        available_credit: Number(item.available_credit),
        due_days: Number(item.due_days || 30),
        is_active: !item.is_active,
      },
      {
        onSuccess: (saved) => {
          toast.success(
            saved.is_active ? "Credit activated" : "Credit paused",
            saved.organization_name || saved.organization_id
          );
        },
        onError: (e: Error) => toast.error("Update failed", e.message),
      }
    );
  };

  const fieldCls =
    "w-full px-3 py-2 rounded-lg border border-[#DDD6EE] text-body-sm font-semibold text-[#150726] focus:outline-none focus:border-[#2D1B69]";

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-title-lg font-extrabold text-[#150726]">B2B Credit Terms (Net-30)</h1>
          <p className="text-caption text-[#9B8CB5] mt-0.5">
            Review contractor GSTIN/PAN applications and manage sanctioned Net-30 credit lines.
          </p>
        </div>
        <button
          type="button"
          onClick={() => openEditor()}
          className="btn-shine flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#2D1B69] text-white text-caption font-bold hover:bg-[#1E1245]"
        >
          <Plus className="h-4 w-4" /> Grant / Link Credit Line
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { label: "Active Facilities", value: String(stats.activeCount), tint: "bg-[#F0F9E8] text-[#5A8010]" },
          { label: "Pending Review", value: String(stats.pendingCount), tint: "bg-[#FFF3E0] text-[#FF9800]" },
          { label: "Sanctioned Exposure", value: formatINR2(stats.totalLimit), tint: "bg-[#F0ECF9] text-[#2D1B69]" },
          { label: "Available Credit", value: formatINR2(stats.totalAvailable), tint: "bg-[#E0F7FA] text-[#00838F]" },
        ].map((k) => (
          <div key={k.label} className="rounded-2xl border border-[#DDD6EE] bg-white p-4">
            <p className="text-tiny font-bold uppercase tracking-wider text-[#9B8CB5]">{k.label}</p>
            <p className={`mt-1 inline-block rounded-lg px-2 py-0.5 text-body-md font-extrabold tabular-nums ${k.tint}`}>
              {k.value}
            </p>
          </div>
        ))}
      </div>

      {/* Filters & Search */}
      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        <div className="flex gap-1.5 rounded-xl border border-[#DDD6EE] bg-white p-1 overflow-x-auto">
          {(
            [
              { id: "all", label: "All" },
              { id: "pending", label: `Pending (${stats.pendingCount})` },
              { id: "active", label: `Active (${stats.activeCount})` },
              { id: "paused", label: "Paused" },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3 py-1.5 rounded-lg text-caption font-bold whitespace-nowrap transition-all ${
                tab === t.id ? "bg-[#2D1B69] text-white" : "text-[#5C4A7A] hover:bg-[#F0ECF9]"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="h-4 w-4 text-[#9B8CB5] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            aria-label="Search credit accounts"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search company, GSTIN, PAN..."
            className="w-full rounded-xl border border-[#DDD6EE] bg-white pl-9 pr-3 py-2 text-body-sm text-[#150726] focus:outline-none focus:border-[#2D1B69]"
          />
        </div>
      </div>

      {isError && (
        <div className="rounded-2xl border border-[#FF9800]/40 bg-[#FFF3E0] px-4 py-3">
          <p className="text-caption font-bold text-[#AD1457]">
            {error instanceof Error ? error.message : "Could not load business credit accounts."}
          </p>
        </div>
      )}

      {isLoading ? (
        <div className="rounded-2xl border border-[#DDD6EE] bg-white p-8 text-center text-body-sm font-bold text-[#9B8CB5]">
          Loading credit facilities...
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-[#DDD6EE] bg-white p-10 text-center">
          <CreditCard className="h-9 w-9 text-[#9B8CB5] mx-auto mb-2" />
          <p className="text-body-md font-bold text-[#150726]">No matching credit accounts</p>
          <p className="text-caption text-[#9B8CB5] mt-1">
            Contractors applying via Profile &rarr; Business &amp; Credit appear automatically in Pending Review.
          </p>
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {filtered.map((item) => {
            const isPending = !item.is_active && Number(item.credit_limit) === 0;
            return (
              <div
                key={item.id}
                className="rounded-2xl border border-[#DDD6EE] bg-white p-4 flex flex-col gap-3 justify-between"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Building2 className="h-4 w-4 text-[#2D1B69] shrink-0" />
                      <p className="text-body-md font-extrabold text-[#150726] truncate">
                        {item.organization_name || "Organization"}
                      </p>
                      {item.organization_type && (
                        <span className="rounded-full bg-[#F0ECF9] px-2 py-0.5 text-tiny font-bold text-[#2D1B69] uppercase">
                          {item.organization_type}
                        </span>
                      )}
                    </div>
                    <p className="text-micro text-[#9B8CB5] mt-1 font-mono">
                      {item.gst_number ? `GSTIN: ${item.gst_number}` : "No GSTIN"}
                      {item.pan_number ? ` · PAN: ${item.pan_number}` : ""}
                    </p>
                    {item.billing_email && (
                      <p className="text-micro text-[#5C4A7A] mt-0.5">{item.billing_email}</p>
                    )}
                    <p className="text-tiny text-[#9B8CB5] mt-0.5 font-mono truncate">
                      Org ID: {item.organization_id}
                    </p>
                  </div>

                  {item.is_active ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#F0F9E8] px-2.5 py-1 text-tiny font-bold text-[#5A8010] shrink-0">
                      <CheckCircle2 className="h-3 w-3" /> Active · Net {item.due_days}
                    </span>
                  ) : isPending ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#FFF3E0] px-2.5 py-1 text-tiny font-bold text-[#FF9800] shrink-0">
                      <Clock className="h-3 w-3" /> Pending Review
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#FCE4EC] px-2.5 py-1 text-tiny font-bold text-[#AD1457] shrink-0">
                      <PauseCircle className="h-3 w-3" /> Paused
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2 rounded-xl bg-[#F8F6FC] p-3 tabular-nums">
                  <div>
                    <p className="text-tiny font-bold uppercase text-[#9B8CB5]">Sanctioned Limit</p>
                    <p className="text-body-sm font-extrabold text-[#150726]">{formatINR2(item.credit_limit)}</p>
                  </div>
                  <div>
                    <p className="text-tiny font-bold uppercase text-[#9B8CB5]">Available Balance</p>
                    <p className="text-body-sm font-extrabold text-[#5A8010]">{formatINR2(item.available_credit)}</p>
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => openEditor(item)}
                    className="flex-1 rounded-xl bg-[#2D1B69] text-white px-3 py-2 text-caption font-bold hover:bg-[#1E1245] transition-colors"
                  >
                    {isPending ? "Review & Approve" : "Edit Limit / Terms"}
                  </button>
                  {!isPending && (
                    <button
                      type="button"
                      disabled={upsertCredit.isPending}
                      onClick={() => quickToggle(item)}
                      className={`rounded-xl border px-3 py-2 text-caption font-bold transition-colors ${
                        item.is_active
                          ? "border-[#E91E63]/30 text-[#AD1457] hover:bg-[#FCE4EC]"
                          : "border-[#7CB518]/40 text-[#5A8010] hover:bg-[#F0F9E8]"
                      }`}
                    >
                      {item.is_active ? "Pause" : "Activate"}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal: Grant / Update Facility */}
      {editing && (
        <div className="fixed inset-0 z-modal flex items-center justify-center bg-[#150726]/60 px-4">
          <div className="w-full max-w-md rounded-2xl border border-[#DDD6EE] bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-[#2D1B69]" />
                <h2 className="text-title-sm font-extrabold text-[#150726]">Configure Net-30 Credit</h2>
              </div>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setEditing(null)}
                className="rounded-lg p-1.5 text-[#9B8CB5] hover:bg-[#F0ECF9]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-micro font-bold text-[#5C4A7A] mb-1">Organization ID</label>
                <input
                  type="text"
                  aria-label="Organization ID"
                  value={editing.organizationId}
                  onChange={(e) => setEditing({ ...editing, organizationId: e.target.value })}
                  placeholder="Paste organization UUID"
                  className={fieldCls}
                />
                {editing.organizationName && (
                  <p className="text-micro text-[#9B8CB5] mt-1">{editing.organizationName}</p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-micro font-bold text-[#5C4A7A] mb-1">Credit Limit (INR)</label>
                  <input
                    type="number"
                    aria-label="Credit limit"
                    min={0}
                    step={1000}
                    value={editing.creditLimit}
                    onChange={(e) => setEditing({ ...editing, creditLimit: e.target.value })}
                    className={fieldCls}
                  />
                </div>
                <div>
                  <label className="block text-micro font-bold text-[#5C4A7A] mb-1">Due Days (Net)</label>
                  <input
                    type="number"
                    aria-label="Due days"
                    min={1}
                    max={365}
                    value={editing.dueDays}
                    onChange={(e) => setEditing({ ...editing, dueDays: e.target.value })}
                    className={fieldCls}
                  />
                </div>
              </div>

              <div>
                <label className="block text-micro font-bold text-[#5C4A7A] mb-1">
                  Available Balance Override (leave blank to auto-adjust)
                </label>
                <input
                  type="number"
                  aria-label="Available balance"
                  min={0}
                  step={500}
                  value={editing.availableCredit}
                  onChange={(e) => setEditing({ ...editing, availableCredit: e.target.value })}
                  placeholder="Auto"
                  className={fieldCls}
                />
              </div>

              <label className="flex items-center gap-2.5 pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editing.isActive}
                  onChange={(e) => setEditing({ ...editing, isActive: e.target.checked })}
                  className="h-4 w-4 accent-[#7CB518]"
                />
                <span className="text-caption font-bold text-[#150726]">Facility active for Net-30 checkout</span>
              </label>

              {formError && (
                <p className="rounded-lg bg-[#FCE4EC] px-3 py-2 text-micro font-bold text-[#AD1457]">{formError}</p>
              )}

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="flex-1 rounded-xl border border-[#DDD6EE] py-2.5 text-caption font-bold text-[#5C4A7A] hover:bg-[#F8F6FC]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={upsertCredit.isPending}
                  onClick={handleSave}
                  className="flex-1 rounded-xl bg-[#7CB518] py-2.5 text-caption font-bold text-white hover:bg-[#6A9C14] disabled:opacity-50"
                >
                  {upsertCredit.isPending ? "Saving..." : "Save Terms"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
