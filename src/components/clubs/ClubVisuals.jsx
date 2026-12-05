import { cx } from "@/components/ui";

const TONES = {
  technical: "from-sky-600 via-cyan-500 to-blue-600",
  cultural: "from-indigo-600 via-violet-500 to-sky-600",
  social: "from-cyan-600 via-teal-500 to-sky-600",
};

/* Compact, decorative ice-cube emblems; category text remains visible separately. */
export function ClubMark({ category, className = "" }) {
  return (
    <span aria-hidden className={cx("grid shrink-0 place-items-center rounded-2xl bg-gradient-to-br text-white shadow-[0_12px_30px_-12px_rgba(14,116,194,.75)] ring-1 ring-white/55", TONES[category] || TONES.technical, className)}>
      <svg viewBox="0 0 32 32" className="size-[58%]" fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round">
        <path d="m16 3 11 6.4v12.7L16 28.5 5 22.1V9.4L16 3Z" fill="currentColor" fillOpacity=".08" />
        <path d="m5 9.5 11 6.2 11-6.2M16 15.7v12.5M16 3v12.7M10.5 6.2l11 6.3v12.7" />
      </svg>
    </span>
  );
}
