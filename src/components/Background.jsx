/* High-contrast fire-and-ice aurora: cyan frost on one side, embers on the other. */
export default function Background() {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <div className="ice-grid absolute inset-0" />
      <div className="absolute inset-0 bg-[linear-gradient(115deg,transparent_10%,rgba(34,211,238,.12)_42%,rgba(244,63,94,.11)_72%,transparent_95%)]" />
      <i className="absolute -right-[10vmax] -top-[22vmax] size-[48vmax] animate-drift rounded-full bg-cyan-400 opacity-30 blur-[90px]" />
      <i className="absolute -left-[16vmax] -top-[18vmax] size-[48vmax] animate-drift rounded-full bg-blue-500 opacity-30 blur-[100px] [animation-delay:-7s]" />
      <i className="absolute -bottom-[30vmax] left-[18vmax] size-[54vmax] animate-drift rounded-full bg-orange-500 opacity-25 blur-[100px] [animation-delay:-12s] dark:bg-rose-500 dark:opacity-30" />
      <i className="absolute -right-[12vmax] top-[30vmax] size-[30vmax] animate-drift rounded-full bg-rose-500 opacity-20 blur-[90px] [animation-delay:-4s]" />
      <div className="absolute inset-y-0 left-1/2 w-px bg-gradient-to-b from-cyan-300/40 via-transparent to-orange-400/40 shadow-[0_0_35px_8px_rgba(34,211,238,.12)]" />
      <i className="absolute left-[12%] top-[22%] size-2 animate-pulse rounded-full bg-cyan-200 shadow-[0_0_20px_6px_rgba(103,232,249,.6)]" />
      <i className="absolute right-[18%] top-[18%] size-2.5 animate-pulse rounded-full bg-orange-400 shadow-[0_0_24px_7px_rgba(251,146,60,.55)] [animation-delay:-1s]" />
      <i className="absolute bottom-[24%] left-[22%] size-2 animate-pulse rounded-full bg-sky-300 shadow-[0_0_20px_5px_rgba(125,211,252,.55)] [animation-delay:-2s]" />
      <i className="absolute bottom-[18%] right-[12%] size-2 animate-pulse rounded-full bg-rose-400 shadow-[0_0_20px_5px_rgba(251,113,133,.5)] [animation-delay:-.5s]" />
    </div>
  );
}
