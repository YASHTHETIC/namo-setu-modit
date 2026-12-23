export default function ProductDetailLoading() {
  return (
    <div className="min-h-screen bg-[#F8F6FC] animate-pulse">
      <div className="mx-auto max-w-[1320px] px-4 py-4 sm:px-6">
        <div className="mb-4 h-4 w-48 rounded bg-[#EDE7F6]" />
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="aspect-[5/4] w-full rounded-2xl bg-white border border-[#EDE7F6]" />
          <div className="space-y-4">
            <div className="h-5 w-28 rounded-full bg-[#EDE7F6]" />
            <div className="h-8 w-5/6 rounded-lg bg-[#EDE7F6]" />
            <div className="h-8 w-2/3 rounded-lg bg-[#EDE7F6]" />
            <div className="h-10 w-40 rounded-xl bg-[#EDE7F6]" />
            <div className="flex gap-3 pt-2">
              <div className="h-12 flex-1 rounded-xl bg-[#EDE7F6]" />
              <div className="h-12 flex-1 rounded-xl bg-[#EDE7F6]" />
            </div>
            <div className="h-24 w-full rounded-2xl bg-white border border-[#EDE7F6]" />
          </div>
        </div>
      </div>
    </div>
  );
}
