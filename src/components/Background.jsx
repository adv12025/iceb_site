/* Frosted ice-blue grid with warm ember glows for the fire-and-ice theme. */
export default function Background() {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <div className="ice-grid absolute inset-0" />
      <i className="absolute -right-[10vmax] -top-[22vmax] size-[48vmax] animate-drift rounded-full bg-sky-400 opacity-20 blur-[110px]" />
      <i className="absolute -left-[16vmax] -top-[18vmax] size-[48vmax] animate-drift rounded-full bg-cyan-300 opacity-20 blur-[110px] [animation-delay:-7s]" />
      <i className="absolute -bottom-[30vmax] left-[24vmax] size-[52vmax] animate-drift rounded-full bg-orange-400 opacity-15 blur-[120px] [animation-delay:-12s] dark:bg-rose-500 dark:opacity-15" />
      <i className="absolute -right-[12vmax] top-[38vmax] size-[26vmax] rounded-full bg-rose-400 opacity-10 blur-[100px]" />
      <div className="absolute inset-x-0 top-[32%] h-24 -rotate-6 bg-gradient-to-r from-transparent via-cyan-300/10 to-orange-300/10 blur-3xl" />
      <i className="absolute left-[12%] top-[22%] size-1.5 animate-pulse rounded-full bg-cyan-300 shadow-[0_0_16px_4px_rgba(103,232,249,.4)]" />
      <i className="absolute right-[18%] top-[18%] size-2 animate-pulse rounded-full bg-orange-400 shadow-[0_0_18px_5px_rgba(251,146,60,.35)] [animation-delay:-1s]" />
      <i className="absolute bottom-[24%] left-[22%] size-1.5 animate-pulse rounded-full bg-sky-300 shadow-[0_0_16px_4px_rgba(125,211,252,.35)] [animation-delay:-2s]" />
      <i className="absolute bottom-[18%] right-[12%] size-1.5 animate-pulse rounded-full bg-rose-400 shadow-[0_0_16px_4px_rgba(251,113,133,.3)] [animation-delay:-.5s]" />
    </div>
  );
}
