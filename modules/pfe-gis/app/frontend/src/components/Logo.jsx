// The mark of the platform: a P, for PFE, wearing a graduation cap.
// `inverse` is for navy backgrounds. The same drawing is in public/favicon.svg.
export default function Logo({ inverse, className = 'size-9' }) {
  const [tile, cap, letter] = inverse
    ? ['fill-white', 'fill-navy', 'fill-[#3563e0]']
    : ['fill-navy', 'fill-white', 'fill-[#8fb0ff]'];
  return (
    <svg viewBox="0 0 40 40" aria-hidden="true" className={`shrink-0 ${className}`}>
      <rect width="40" height="40" rx="9.5" className={tile} />
      <path d="M20.5 6.5l13 6.5-13 6.5-13-6.5z" className={cap} />
      <path d="M7.5 15.8l13 6.5 9.3-4.65V20c0 5-3.8 8.6-8.8 8.6h-7.4V34H7.5z" className={letter} />
    </svg>
  );
}
