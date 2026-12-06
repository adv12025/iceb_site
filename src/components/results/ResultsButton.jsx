export default function ResultsButton({ onClick }) {
  return (
    <button onClick={onClick} aria-label="Open my assessment results" title="My assessment results"
      className="flex shrink-0 items-center gap-2 rounded-lg border border-blue-600/30 bg-blue-600/[0.06] px-2.5 py-2 text-sm font-semibold text-blue-700 transition hover:bg-blue-600/[0.12] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 dark:border-blue-400/30 dark:text-blue-300 dark:hover:bg-blue-400/10">
      <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M4 20V10m6 10V4m6 16v-8m4 8H2" />
      </svg>
      <span className="hidden sm:inline">My results</span>
    </button>
  );
}
