"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { createApiClient } from "@foundation/api-client";
import {
  CreditCard,
  Search,
  Calendar,
  Receipt,
} from "lucide-react";
import {
  Panel,
  Badge,
  Button,
  Input,
  Select,
  EmptyState,
  Skeleton,
  Avatar,
  Table,
  TableHead,
  TableBody,
  TableRow,
  TableCell,
  TableHeaderCell,
} from "@/lib/modit-ui";
import { getAccessToken } from "@/lib/auth";
import { env } from "@/lib/env";
import { formatINR } from "@/lib/utils";
import { Reveal } from "@/components/reveal";

interface Payment {
  id: string;
  amount: number;
  currency: string;
  status: "pending" | "captured" | "refunded" | "failed";
  description: string;
  created_at: string;
  receipt_url?: string;
}

const statusFilters = ["all", "pending", "captured", "refunded"] as const;

const statusVariant: Record<string, "success" | "warning" | "default" | "danger"> = {
  pending: "warning",
  captured: "success",
  refunded: "default",
  failed: "danger",
};

export default function ModitPaymentHistoryPage() {
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [search, setSearch] = useState("");

  const { data: payments, isLoading, isError, refetch } = useQuery({
    queryKey: ["modit", "payments-history", statusFilter],
    queryFn: async () => {
      const client = createApiClient({
        baseUrl: env.NEXT_PUBLIC_API_BASE_URL,
        accessToken: getAccessToken(),
      });
      const params = new URLSearchParams();
      if (statusFilter !== "all") params.set("status", statusFilter);
      const data = await client.request<{ items: Payment[]; total: number }>(
        `/payments/history?${params.toString()}`,
        { method: "GET" }
      );
      return data;
    },
  });

  const filteredPayments =
    payments?.items?.filter(
      (p) =>
        p.description.toLowerCase().includes(search.toLowerCase()) ||
        p.id.toLowerCase().includes(search.toLowerCase())
    ) ?? [];

  const totalAmount =
    payments?.items?.reduce((sum, p) => (p.status === "captured" ? sum + p.amount : sum), 0) ?? 0;

  return (
    <main className="fx-page mx-auto flex w-full max-w-7xl flex-col gap-8 px-4 py-8 sm:px-6 lg:px-8">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--brand)]">
          Finance
        </p>
        <h2 className="mt-1.5 text-title-lg font-bold tracking-tight text-[var(--text-primary)]">
          Payment History
        </h2>
        <p className="mt-2 max-w-lg text-base leading-relaxed text-[var(--text-muted)]">
          Track all your purchase and supplier payments.
        </p>
      </div>

      <Reveal direction="none">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Panel className="p-5">
          <p className="text-xs font-medium uppercase tracking-wider text-[var(--text-muted)]">
            Total Paid
          </p>
          <p className="mt-2 text-2xl font-bold text-[var(--text-primary)]">
            {formatINR(totalAmount)}
          </p>
        </Panel>
        <Panel className="p-5">
          <p className="text-xs font-medium uppercase tracking-wider text-[var(--text-muted)]">
            Total Transactions
          </p>
          <p className="mt-2 text-2xl font-bold text-[var(--text-primary)]">
            {payments?.items?.length ?? 0}
          </p>
        </Panel>
        <Panel className="p-5">
          <p className="text-xs font-medium uppercase tracking-wider text-[var(--text-muted)]">
            Successful
          </p>
          <p className="mt-2 text-2xl font-bold text-emerald-600">
            {payments?.items?.filter((p) => p.status === "captured").length ?? 0}
          </p>
        </Panel>
      </div>
      </Reveal>

      <Reveal direction="none">
      <Panel>
        <div className="flex flex-wrap items-center gap-3 border-b border-[var(--border-subtle)] px-6 py-4">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
            <Input
              placeholder="Search by description or ID..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
          <Select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-auto min-w-[140px]"
          >
            {statusFilters.map((s) => (
              <option key={s} value={s}>
                {s === "all" ? "All Status" : s.charAt(0).toUpperCase() + s.slice(1)}
              </option>
            ))}
          </Select>
        </div>

        {isLoading ? (
          <div className="p-6 space-y-3">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="flex items-center justify-between">
                <Skeleton className="h-10 w-48" />
                <Skeleton className="h-6 w-20 rounded-full" />
              </div>
            ))}
          </div>
        ) : isError ? (
          <EmptyState
            icon={<CreditCard className="h-6 w-6" />}
            title="Could not load payment history"
            description="Sign in to view your transactions, or retry if you're offline."
            action={
              <button
                onClick={() => refetch()}
                className="px-4 py-2 rounded-xl bg-[#2D1B69] text-white text-caption font-bold hover:bg-[#1E1245]"
              >
                Retry
              </button>
            }
          />
        ) : filteredPayments.length === 0 ? (
          <EmptyState
            icon={<CreditCard className="h-6 w-6" />}
            title="No payments found"
            description="Your payment history will appear here."
          />
        ) : (
          <>
            <Table className="hidden sm:table">
              <TableHead>
                <TableRow>
                  <TableHeaderCell>Transaction</TableHeaderCell>
                  <TableHeaderCell>Description</TableHeaderCell>
                  <TableHeaderCell>Date</TableHeaderCell>
                  <TableHeaderCell>Status</TableHeaderCell>
                  <TableHeaderCell className="text-right">Amount</TableHeaderCell>
                  <TableHeaderCell className="text-right">Receipt</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {filteredPayments.map((payment) => (
                  <TableRow key={payment.id}>
                    <TableCell>
                      <span className="font-mono text-xs text-[var(--text-muted)]">
                        {payment.id.slice(0, 12)}...
                      </span>
                    </TableCell>
                    <TableCell className="font-medium">{payment.description}</TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1.5 text-sm text-[var(--text-muted)]">
                        <Calendar className="h-3.5 w-3.5" />
                        {new Date(payment.created_at).toLocaleDateString("en-IN", {
                          day: "numeric",
                          month: "short",
                          year: "numeric",
                        })}
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant={statusVariant[payment.status] ?? "default"}>
                        {payment.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right font-semibold">
                      {formatINR(payment.amount)}
                    </TableCell>
                    <TableCell className="text-right">
                      {payment.receipt_url ? (
                        <a
                          href={payment.receipt_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-bold text-[var(--brand)] hover:underline"
                        >
                          <Receipt className="h-3.5 w-3.5" /> PDF
                        </a>
                      ) : (
                        <span className="text-xs text-[var(--text-muted)]">—</span>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <div className="sm:hidden divide-y divide-[var(--border-subtle)]">
              {filteredPayments.map((payment) => (
                <div key={payment.id} className="flex items-center gap-3 px-4 py-3">
                  <div className="flex-1 min-w-0">
                    <p className="text-body-sm font-semibold text-[var(--text-primary)] truncate">{payment.description}</p>
                    <p className="text-micro text-[var(--text-muted)] mt-0.5">
                      {new Date(payment.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
                      {" · "}
                      <span className="font-mono">{payment.id.slice(0, 8)}…</span>
                    </p>
                  </div>
                  <div className="text-right flex-shrink-0">
                    <p className="text-body-md font-bold text-[var(--text-primary)] tabular-nums">{formatINR(payment.amount)}</p>
                    <Badge variant={statusVariant[payment.status] ?? "default"}>
                      {payment.status}
                    </Badge>
                    {payment.receipt_url && (
                      <a
                        href={payment.receipt_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-1 inline-flex items-center gap-1 text-xs font-bold text-[var(--brand)] hover:underline"
                      >
                        <Receipt className="h-3.5 w-3.5" /> Receipt
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </Panel>
      </Reveal>
    </main>
  );
}
