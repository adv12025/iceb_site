const CUBES = [
  { id: "crystal-a", x: 5, y: 20, size: 112, angle: -12, delay: "-2s", opacity: .7 },
  { id: "crystal-b", x: 80, y: 13, size: 162, angle: 14, delay: "-8s", opacity: .58 },
  { id: "crystal-c", x: 72, y: 70, size: 96, angle: -18, delay: "-5s", opacity: .62 },
  { id: "crystal-d", x: 17, y: 76, size: 70, angle: 8, delay: "-10s", opacity: .5 },
];

function IceCube({ id, x, y, size, angle, delay, opacity }) {
  return (
    <div className="absolute" style={{ left: `${x}%`, top: `${y}%`, width: size, transform: `rotate(${angle}deg)`, opacity }} aria-hidden>
      <svg viewBox="0 0 160 180" className="h-auto w-full animate-[ice-float_14s_ease-in-out_infinite] drop-shadow-[0_18px_24px_rgba(2,132,199,.12)] dark:drop-shadow-[0_18px_26px_rgba(56,189,248,.2)]" style={{ animationDelay: delay }}>
        <defs>
          <linearGradient id={`${id}-top`} x1="0" y1="0" x2="1" y2="1">
            <stop stopColor="var(--cube-shine)" stopOpacity=".9" />
            <stop offset="1" stopColor="var(--cube-top)" stopOpacity=".68" />
          </linearGradient>
          <linearGradient id={`${id}-left`} x1="0" y1="0" x2="1" y2="1">
            <stop stopColor="var(--cube-left)" stopOpacity=".72" />
            <stop offset="1" stopColor="var(--cube-left)" stopOpacity=".42" />
          </linearGradient>
          <linearGradient id={`${id}-right`} x1="0" y1="0" x2="1" y2="1">
            <stop stopColor="var(--cube-right)" stopOpacity=".8" />
            <stop offset="1" stopColor="var(--cube-right)" stopOpacity=".48" />
          </linearGradient>
        </defs>
        {/* Three transparent crystal faces, with seams and inner facets. */}
        <polygon points="80,10 145,48 80,88 15,48" fill={`url(#${id}-top)`} stroke="var(--cube-edge)" strokeWidth="1.6" />
        <polygon points="15,48 80,88 80,166 15,126" fill={`url(#${id}-left)`} stroke="var(--cube-edge)" strokeWidth="1.6" />
        <polygon points="80,88 145,48 145,126 80,166" fill={`url(#${id}-right)`} stroke="var(--cube-edge)" strokeWidth="1.6" />
        <path d="M80 10v78M15 48l65 39 65-39M15 126l65-77 65 77M80 88v78" fill="none" stroke="var(--cube-shine)" strokeOpacity=".48" strokeWidth="1" />
        <path d="M35 64l26 15v36M101 66l25-13v41M49 42l25 14" fill="none" stroke="var(--cube-shine)" strokeOpacity=".7" strokeWidth="1.5" strokeLinecap="round" />
        <path d="M43 35 80 15l33 17" fill="none" stroke="white" strokeOpacity=".9" strokeWidth="2.2" strokeLinecap="round" />
      </svg>
    </div>
  );
}

/* White daylight crystalwork by default; obsidian and crimson crystals in dark mode. */
export default function Background() {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <div className="ice-grid absolute inset-0" />
      <i className="absolute -right-[12vmax] -top-[20vmax] size-[50vmax] animate-drift rounded-full bg-[var(--glow-cool)] opacity-10 blur-[130px]" />
      <i className="absolute -bottom-[26vmax] -left-[12vmax] size-[48vmax] animate-drift rounded-full bg-[var(--glow-secondary)] opacity-15 blur-[125px] [animation-delay:-8s]" />
      {CUBES.map(cube => <IceCube key={cube.id} {...cube} />)}
    </div>
  );
}
