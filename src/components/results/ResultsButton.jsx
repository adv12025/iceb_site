export default function ResultsButton({ onClick }) {
  return (
    <button onClick={onClick} aria-label="Open my assessment results" title="My assessment results"
      className="flex shrink-0 items-center gap-2 rounded-xl border border-indigo-400/35 bg-indigo-500/10 px-2.5 py-2 text-sm font-bold text-indigo-600 transition hover:bg-indigo-500/20 dark:border-rose-400/35 dark:bg-rose-500/10 dark:text-rose-300 dark:hover:bg-rose-500/20">
      <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M4 20V10m6 10V4m6 16v-8m4 8H2" />
      </svg>
      <span className="hidden sm:inline">My results</span>
    </button>
  );
}
