"use client";

import { use } from "react";
import Link from "next/link";
import { ArrowLeft, PackageSearch } from "lucide-react";

import { DeliveryTracker } from "@/components/delivery-tracker";
import { FxBackdrop } from "@/components/fx";
import { Reveal } from "@/components/reveal";
import { useDeliveryTrack } from "@/lib/modit-api";

export default function TrackDeliveryPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const { data: track, isLoading, isError } = useDeliveryTrack(id);

  return (
    <main className="fx-page relative mx-auto w-full max-w-xl px-4 py-6">
      <FxBackdrop tone="light" />
      <div className="relative">
      <Link
        href="/orders"
        className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-[#2D1B69]"
      >
        <ArrowLeft className="h-4 w-4" /> My orders
      </Link>

      <h1 className="mb-4 text-2xl font-extrabold text-[#2D1B69]">Track delivery</h1>

      {isLoading && (
        <div className="rounded-2xl border border-[#DDD6EE] bg-white p-8 text-center shadow-sm">
          <p className="animate-pulse text-sm font-semibold text-[#9B8CB5]">
            Locating your rider…
          </p>
        </div>
      )}

      {isError && (
        <div className="rounded-2xl border border-[#E91E63]/30 bg-[#FCE4EC]/50 p-8 text-center">
          <PackageSearch className="mx-auto h-8 w-8 text-[#AD1457]" />
          <p className="mt-2 text-body-sm font-bold text-[#AD1457]">
            Couldn&apos;t find this delivery.
          </p>
          <p className="mt-1 text-micro text-[#5C4A7A]">
            Check the tracking link from your order details, or contact support if your shipment is delayed.
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2.5">
            <Link
              href="/orders"
              className="rounded-xl bg-[#2D1B69] px-4 py-2 text-micro font-bold text-white hover:bg-[#1E1245] transition-colors"
            >
              Back to My Orders
            </Link>
            <Link
              href="/contact"
              className="rounded-xl border border-[#DDD6EE] bg-white px-4 py-2 text-micro font-bold text-[#2D1B69] hover:border-[#2D1B69] transition-colors"
            >
              Contact Support
            </Link>
          </div>
        </div>
      )}

      {track && (
        <Reveal variant="blur">
          <DeliveryTracker track={track} />
        </Reveal>
      )}
      </div>
    </main>
  );
}
