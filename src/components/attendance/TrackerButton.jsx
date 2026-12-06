import { ic } from "../nav";

/* The button that opens the tracker. `big` = the larger version used under the hero search box. */
export default function TrackerButton({ onClick, big }) {
  const icon = (
    <svg viewBox="0 0 24 24" className={big ? "size-5" : "size-4"} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{ic.attendance}</svg>
  );
  return big ? (
    <button onClick={onClick} className="mt-5 inline-flex items-center gap-2.5 rounded-lg bg-blue-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 dark:bg-blue-500 dark:text-slate-950 dark:hover:bg-blue-400">
      {icon} Attendance Tracker <span className="rounded-md border border-white/30 px-2 py-0.5 text-xs font-medium dark:border-slate-950/25">demo</span>
    </button>
  ) : (
    <button onClick={onClick} aria-label="Attendance tracker" className="ml-auto flex items-center gap-1.5 rounded-lg border border-blue-600/30 bg-blue-600/[0.06] px-3.5 py-2 text-sm font-semibold text-blue-700 transition hover:bg-blue-600/[0.12] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 dark:border-blue-400/30 dark:text-blue-300 dark:hover:bg-blue-400/10 sm:ml-0">
      {icon}<span className="hidden sm:inline">Attendance</span>
    </button>
  );
}
