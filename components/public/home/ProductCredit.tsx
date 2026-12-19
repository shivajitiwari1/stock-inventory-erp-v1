/**
 * Glowing "Product of Medhavya" pill - the same credit shown bottom-left on the
 * login and register pages. Company identity stays Medhavya on every public page.
 */
export default function ProductCredit({ className = '' }: { className?: string }) {
  return (
    <span className={`credit-glow inline-flex select-none items-center gap-2 overflow-hidden rounded-full border border-emerald-400/30 bg-emerald-950/50 px-4 py-2 text-sm backdrop-blur-sm ${className}`}>
      <span className="credit-sheen pointer-events-none absolute inset-y-0 left-0 w-1/2" aria-hidden="true" />
      <span className="relative flex h-2 w-2" aria-hidden="true">
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
        <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
      </span>
      <span className="relative text-slate-300">Product of</span>
      <span className="relative font-semibold text-emerald-300">Medhavya</span>
    </span>
  );
}
