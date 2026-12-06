import { cx } from "@/components/ui";

/* Quiet ice-cube outline; the adjacent category text carries the category. */
export function ClubMark({ className = "" }) {
  return (
    <span aria-hidden className={cx("grid shrink-0 place-items-center rounded-xl border border-sky-200 bg-sky-50/50 text-sky-700 dark:border-sky-900 dark:bg-sky-950/30 dark:text-sky-300", className)}>
      <svg viewBox="0 0 32 32" className="size-[58%]" fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round">
        <path d="m16 3 11 6.4v12.7L16 28.5 5 22.1V9.4L16 3Z" fill="currentColor" fillOpacity=".08" />
        <path d="m5 9.5 11 6.2 11-6.2M16 15.7v12.5M16 3v12.7M10.5 6.2l11 6.3v12.7" />
      </svg>
    </span>
  );
}
