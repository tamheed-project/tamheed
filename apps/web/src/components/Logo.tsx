export function LogoMark({ size = 40, className = "" }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 120 120" className={className} role="img" aria-label="تمهيد">
      <path d="M26 14h68a18 18 0 0 1 18 18v42a18 18 0 0 1-18 18H62l-20 18V92H26A18 18 0 0 1 8 74V32a18 18 0 0 1 18-18z" fill="#0E7C72" />
      <path d="M34 52c0 17 11 25 26 25s26-8 26-25" stroke="#FFFFFF" strokeWidth="8" fill="none" strokeLinecap="round" />
      <circle cx="50" cy="38" r="6.5" fill="#FFFFFF" />
      <circle cx="70" cy="38" r="6.5" fill="#F2765A" />
    </svg>
  );
}

export function Logo({ size = 36, light = false }: { size?: number; light?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2">
      <LogoMark size={size} />
      <span className={`font-display text-2xl font-bold ${light ? "text-white" : "text-deep"}`}>تمهيد</span>
    </span>
  );
}
