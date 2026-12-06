export default function Loading() {
  return (
    <div className="animate-pulse space-y-4" aria-busy="true" aria-label="Memuat">
      <div className="h-9 w-2/3 rounded-xl bg-[#E3E8E0]" />
      <div className="h-24 rounded-2xl bg-[#E3E8E0]" />
      <div className="h-24 rounded-2xl bg-[#E3E8E0]" />
      <p className="sr-only">Memuat…</p>
    </div>
  );
}
