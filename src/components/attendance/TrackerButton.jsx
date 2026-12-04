import { ic } from "../nav";

/* The button that opens the tracker. `big` = the larger version used under the hero search box. */
export default function TrackerButton({ onClick, big }) {
  const icon = (
    <svg viewBox="0 0 24 24" className={big ? "size-5" : "size-4"} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{ic.attendance}</svg>
  );
  return big ? (
    <button onClick={onClick} className="mt-5 inline-flex items-center gap-2.5 rounded-2xl bg-gradient-to-br from-sky-700 via-blue-600 to-blue-800 dark:from-blue-950 dark:via-blue-800 dark:to-sky-600 px-5 py-3 font-bold text-white shadow-card transition hover:-translate-y-0.5 hover:brightness-110">
      {icon} Attendance Tracker <span className="rounded-full bg-white/25 px-2 py-0.5 text-xs font-semibold">demo</span>
    </button>
  ) : (
    <button onClick={onClick} aria-label="Attendance tracker" className="ml-auto flex items-center gap-1.5 rounded-xl sm:ml-0 bg-gradient-to-br from-sky-700 via-blue-600 to-blue-800 dark:from-blue-950 dark:via-blue-800 dark:to-sky-600 px-3.5 py-2 text-sm font-bold text-white transition hover:brightness-110">
      {icon}<span className="hidden sm:inline">Attendance</span>
    </button>
  );
}
