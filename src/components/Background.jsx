const CUBES = [
  { id: "crystal-a", x: 89, y: 12, size: 132, angle: 12, opacity: .42 },
  { id: "crystal-b", x: -3, y: 74, size: 96, angle: -10, opacity: .28 },
];

function IceCube({ id, x, y, size, angle, opacity }) {
  return (
    <div className="absolute" style={{ left: `${x}%`, top: `${y}%`, width: size, transform: `rotate(${angle}deg)`, opacity }} aria-hidden>
      <svg viewBox="0 0 160 180" className="h-auto w-full">
        {/* Quiet transparent blue faces, with fine seams and inner facets. */}
        <polygon points="80,10 145,48 80,88 15,48" fill="var(--cube-top)" fillOpacity=".22" stroke="var(--cube-edge)" strokeOpacity=".65" strokeWidth="1.25" />
        <polygon points="15,48 80,88 80,166 15,126" fill="var(--cube-left)" fillOpacity=".2" stroke="var(--cube-edge)" strokeOpacity=".65" strokeWidth="1.25" />
        <polygon points="80,88 145,48 145,126 80,166" fill="var(--cube-right)" fillOpacity=".18" stroke="var(--cube-edge)" strokeOpacity=".65" strokeWidth="1.25" />
        <path d="M80 10v78M15 48l65 39 65-39M15 126l65-77 65 77M80 88v78" fill="none" stroke="var(--cube-edge)" strokeOpacity=".32" strokeWidth=".8" />
        <path d="M35 64l26 15v36M101 66l25-13v41M49 42l25 14" fill="none" stroke="var(--cube-shine)" strokeOpacity=".5" strokeWidth="1" strokeLinecap="round" />
      </svg>
    </div>
  );
}

/* Two stationary edge crystals retain the ice motif without competing with content. */
export default function Background() {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      {CUBES.map(cube => <IceCube key={cube.id} {...cube} />)}
    </div>
  );
}
