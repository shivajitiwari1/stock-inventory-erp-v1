/**
 * Stylised dark industrial warehouse illustration (inline SVG, no external assets).
 * Used on the homepage industries panel as a visual placeholder for photography.
 */
export default function WarehouseArt() {
  const beamY = [140, 222, 304];
  const palette = ['url(#wa-box-blue)', 'url(#wa-box-amber)', 'url(#wa-box-slate)', 'url(#wa-box-teal)', 'url(#wa-box-blue)'];
  const bays: [number, number, number][] = [
    [34, 80, 0], [118, 84, 1], [208, 82, 2],
    [510, 82, 0], [594, 84, 1], [684, 82, 2],
  ];

  const boxes: { x: number; y: number; w: number; h: number; color: string; amber: boolean }[] = [];
  let k = 0;
  for (const [bx, bw, seed] of bays) {
    for (let si = 0; si < 3; si++) {
      const y = beamY[si];
      const w = (bw - 8) / 2;
      for (let j = 0; j < 2; j++) {
        k++;
        const h = 32 + ((k * 7 + seed * 5) % 24);
        const color = palette[(k + seed + si) % palette.length];
        boxes.push({ x: bx + j * (w + 4) + (k % 2), y: y - h - 2, w: w - 2, h, color, amber: color.includes('amber') });
      }
    }
  }

  return (
    <svg viewBox="0 0 800 520" preserveAspectRatio="xMidYMid slice" className="h-full w-full"
      role="img" aria-label="Stylised illustration of a warehouse with stocked racks and a central aisle">
      <defs>
        <linearGradient id="wa-bg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#0B1024" />
          <stop offset="55%" stopColor="#121A3C" />
          <stop offset="100%" stopColor="#090E1E" />
        </linearGradient>
        <linearGradient id="wa-floor" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#131B38" />
          <stop offset="100%" stopColor="#070B16" />
        </linearGradient>
        <linearGradient id="wa-aisle" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#3255AE" stopOpacity="0.75" />
          <stop offset="100%" stopColor="#0D1530" stopOpacity="0.2" />
        </linearGradient>
        <linearGradient id="wa-beam" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#4A6BBE" />
          <stop offset="100%" stopColor="#223B76" />
        </linearGradient>
        <linearGradient id="wa-box-blue" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#4169BD" /><stop offset="100%" stopColor="#274680" />
        </linearGradient>
        <linearGradient id="wa-box-amber" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#DB9E50" /><stop offset="100%" stopColor="#9C682A" />
        </linearGradient>
        <linearGradient id="wa-box-slate" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#44547E" /><stop offset="100%" stopColor="#273354" />
        </linearGradient>
        <linearGradient id="wa-box-teal" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#2FA792" /><stop offset="100%" stopColor="#176A5C" />
        </linearGradient>
        <radialGradient id="wa-lamp" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#BFD6FF" stopOpacity="0.55" />
          <stop offset="100%" stopColor="#BFD6FF" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="wa-vignette" cx="50%" cy="45%" r="75%">
          <stop offset="55%" stopColor="#03060F" stopOpacity="0" />
          <stop offset="100%" stopColor="#03060F" stopOpacity="0.7" />
        </radialGradient>
      </defs>

      {/* Back wall + ambient light */}
      <rect width="800" height="520" fill="url(#wa-bg)" />
      <ellipse cx="210" cy="34" rx="190" ry="36" fill="url(#wa-lamp)" />
      <ellipse cx="400" cy="30" rx="220" ry="42" fill="url(#wa-lamp)" />
      <ellipse cx="590" cy="34" rx="190" ry="36" fill="url(#wa-lamp)" />
      <rect x="150" y="22" width="110" height="6" rx="3" fill="#DCE9FF" opacity="0.9" />
      <rect x="345" y="18" width="110" height="6" rx="3" fill="#DCE9FF" opacity="0.95" />
      <rect x="540" y="22" width="110" height="6" rx="3" fill="#DCE9FF" opacity="0.9" />

      {/* Floor with perspective aisle */}
      <rect x="0" y="330" width="800" height="190" fill="url(#wa-floor)" />
      <polygon points="335,330 465,330 700,520 100,520" fill="#0E1530" />
      <polygon points="335,330 465,330 690,520 110,520" fill="#0E1530" opacity="0.65" />
      <line x1="335" y1="330" x2="110" y2="520" stroke="#2D4484" strokeWidth="2" opacity="0.6" />
      <line x1="465" y1="330" x2="690" y2="520" stroke="#2D4484" strokeWidth="2" opacity="0.6" />
      {[0, 130, 260, 400, 540, 670, 800].map((x) => (
        <line key={x} x1="400" y1="330" x2={x} y2="520" stroke="#7B9BE0" strokeWidth="1" opacity="0.1" />
      ))}
      {[365, 405, 450, 498].map((y) => (
        <line key={y} x1="0" y1={y} x2="800" y2={y} stroke="#7B9BE0" strokeWidth="1" opacity="0.06" />
      ))}

      {/* Distant doorway glow */}
      <rect x="366" y="176" width="68" height="154" rx="4" fill="#0B122A" stroke="#243461" strokeWidth="2" />
      <rect x="376" y="186" width="48" height="144" fill="url(#wa-aisle)" />
      <rect x="386" y="196" width="28" height="134" rx="2" fill="#3E63C2" opacity="0.35" />

      {/* Rack uprights + beams */}
      {[24, 116, 208, 296, 504, 592, 680, 770].map((x) => (
        <rect key={`u-${x}`} x={x} y="88" width="7" height="244" fill="#1E3058" />
      ))}
      {beamY.map((y) => (
        <g key={`b-${y}`}>
          <rect x="22" y={y} width="282" height="7" rx="1.5" fill="url(#wa-beam)" />
          <rect x="498" y={y} width="280" height="7" rx="1.5" fill="url(#wa-beam)" />
        </g>
      ))}
      {/* Pallet strips */}
      {beamY.map((y) => (
        <g key={`p-${y}`}>
          {bays.map(([bx, bw], i) => (
            <rect key={i} x={bx} y={y - 5} width={bw - 2} height="5" rx="1" fill="#16213F" />
          ))}
        </g>
      ))}

      {/* Stacked goods */}
      {boxes.map((b, i) => (
        <g key={i}>
          <rect x={b.x} y={b.y} width={b.w} height={b.h} rx="2" fill={b.color} stroke="#070C1A" strokeOpacity="0.45" />
          <rect x={b.x + 3} y={b.y + 3} width={b.w - 6} height="3.5" rx="1" fill="#FFFFFF" opacity="0.12" />
          {b.amber && (
            <rect x={b.x + b.w / 2 - 2.5} y={b.y} width="5" height={b.h} fill="#F4D9AE" opacity="0.35" />
          )}
          {!b.amber && i % 3 === 0 && (
            <rect x={b.x + 5} y={b.y + b.h - 11} width={b.w - 10} height="6" rx="1" fill="#0B1228" opacity="0.35" />
          )}
        </g>
      ))}

      {/* Foreground glow + vignette */}
      <ellipse cx="400" cy="360" rx="190" ry="34" fill="url(#wa-lamp)" opacity="0.35" />
      <rect width="800" height="520" fill="url(#wa-vignette)" />
    </svg>
  );
}
