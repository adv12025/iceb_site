import { cx } from "../ui";
import { TONE } from "./Summary";

/* What to do next, in plain words, from the numbers computed in lib/attendance.js */
function advice(c, threshold) {
  if (!c.held) return "No classes yet.";
  if (c.U > 0) return `${c.U} past ${c.U === 1 ? "class is" : "classes are"} not recorded yet. They count as missed until your CR records attendance.`;
  if (c.pct < threshold) {
    if (!c.feasible) return `Even attending every remaining class you cannot reach ${threshold}% this term. Talk to your faculty / CR now.`;
    return `Attend the next ${c.recover} in a row to get back to ${threshold}%. Over the whole term you need ${c.needMore} of the remaining ${c.future}.`;
  }
  if (c.canMiss === 0) return `Right on the line: do not miss any of the remaining ${c.future} classes.`;
  return `You can still miss ${c.canMiss} of the remaining ${c.future} classes and finish at ${threshold}%.`;
}

export default function SubjectStats({ per, threshold }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {per.map(c => (
        <div key={c.course} className="rounded-xl border border-line bg-card p-4 sm:p-5">
          <div className="flex items-start justify-between gap-3">
            <b className="text-sm leading-snug text-ink">{c.course}</b>
            <span className={cx("shrink-0 rounded-md border px-2.5 py-1 text-xs font-semibold", TONE[c.status].chip)}>{c.pct === null ? "–" : c.pct.toFixed(0) + "%"}</span>
          </div>
          <div className="relative mt-4 h-2 rounded-full bg-soft">
            <div className={cx("h-full rounded-full transition-all", TONE[c.status].bar)} style={{ width: (c.pct || 0) + "%" }} />
            <span className="absolute -top-1 h-4.5 w-0.5 bg-ink/60" style={{ left: threshold + "%" }} title={`${threshold}% limit`} />
          </div>
          <div className="mt-2 text-sm text-mute">
            {c.P} attended of {c.held} held · {c.total} planned this term
            {c.A > 0 && <> · <span className="text-rose-700 dark:text-rose-300">{c.A} absent</span></>}
          </div>
          <p className="mt-1.5 text-sm">{advice(c, threshold)}</p>
          {c.U > 0 && (
            <p className="mt-3 rounded-lg border border-amber-500/25 bg-amber-500/[0.06] px-3 py-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300">
              {c.U} awaiting your CR&apos;s attendance record
            </p>
          )}
        </div>
      ))}
    </div>
  );
}
