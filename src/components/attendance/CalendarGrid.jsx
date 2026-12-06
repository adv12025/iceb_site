import { useEffect, useState } from "react";
import { CAL, EVENTS } from "@/data/academic-calendar";
import { addDays, dayInfo, dayMood, eachDate, fmtDay, weekdayOf } from "@/lib/attendance";
import { changeFor } from "@/lib/schedule";
import { cx } from "../ui";

const BASE_MONTHS = ["2026-08", "2026-09", "2026-10", "2026-11", "2026-12"];
const HEAD = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const KIND = {
  class: "bg-solid hover:border-blue-400",
  assessment: "border-amber-500/30 bg-amber-500/[0.08] text-amber-700 dark:text-amber-300",
  exam: "border-slate-400/40 bg-slate-500/[0.08] text-slate-600 dark:text-slate-300",
  holiday: "border-rose-500/30 bg-rose-500/[0.07] text-rose-700 dark:text-rose-300",
  weekend: "bg-soft text-mute",
  outside: "border-dashed bg-transparent text-mute",
};
const MOOD = { good: "bg-emerald-600 dark:bg-emerald-400", bad: "bg-rose-600 dark:bg-rose-400", todo: "bg-amber-500" };
const monthLabel = key => {
  const date = new Date(key + "-01T00:00:00Z");
  const label = date.toLocaleDateString("en-IN", { timeZone: "UTC", month: "short" });
  return date.getUTCFullYear() === 2026 ? label : `${label} ’${String(date.getUTCFullYear()).slice(2)}`;
};

/* Month view of the academic calendar plus any month containing an extra class. */
export default function CalendarGrid({ selected, setSelected, timetable, changes, marks, now }) {
  const [month, setMonth] = useState(selected.slice(0, 7));
  useEffect(() => { setMonth(selected.slice(0, 7)); }, [selected]);
  const months = [...new Set([
    ...BASE_MONTHS,
    selected.slice(0, 7),
    ...changes.filter(c => c.action === "extra" && /^\d{4}-\d{2}-\d{2}$/.test(c.date || "")).map(c => c.date.slice(0, 7)),
  ])].sort().map(key => [key, monthLabel(key)]);
  const first = month + "-01";
  const lead = (["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]).indexOf(weekdayOf(first));
  const following = new Date(first + "T00:00:00Z");
  following.setUTCMonth(following.getUTCMonth() + 1);
  const last = addDays(following.toISOString().slice(0, 10), -1);
  const dates = eachDate(first, last);
  const evDates = new Set(EVENTS.map(e => e.date));

  return (
    <div className="rounded-xl border border-line bg-card p-4 sm:p-5">
      <div className="mb-4">
        <h2 className="text-lg font-semibold text-ink">Academic calendar</h2>
        <p className="mt-1 text-sm text-mute">Choose any date to review its classes.</p>
      </div>
      <div className="mb-4 grid grid-cols-5 gap-1 rounded-xl border border-line bg-solid p-1">
        {months.map(([k, label]) => (
          <button key={k} onClick={() => setMonth(k)} aria-pressed={month === k}
            className={cx("rounded-lg px-2 py-2 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue-500", month === k ? "bg-blue-600 text-white dark:bg-blue-500 dark:text-slate-950" : "text-mute hover:bg-soft hover:text-ink")}>
            {label}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1 rounded-xl border border-line bg-solid p-2 text-center sm:gap-1.5 sm:p-3">
        {HEAD.map(h => <div key={h} className="pb-1 text-[10px] font-bold uppercase tracking-wide text-mute sm:text-xs">{h}</div>)}
        {Array.from({ length: lead }).map((_, i) => <div key={"l" + i} />)}
        {dates.map(d => {
          const info = dayInfo(d);
          const mood = dayMood(d, timetable, changes, marks, now);
          const declared = changeFor(changes, d, "*");
          const customHoliday = declared?.action === "cancelled" ? declared : null;
          return (
            <button key={d} onClick={() => setSelected(d)} title={[customHoliday && (customHoliday.note || "Holiday / no classes"), info.holiday, info.note, info.n && "Working day " + info.n].filter(Boolean).join(" · ")}
              className={cx("relative grid aspect-square place-items-center rounded-lg border border-line text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue-500",
                d === selected ? "border-blue-600 bg-blue-600 text-white outline-2 outline-offset-1 outline-blue-500 dark:border-blue-400 dark:bg-blue-500 dark:text-slate-950" : customHoliday ? "border-rose-500/30 bg-rose-500/[0.07] text-rose-700 dark:text-rose-300" : KIND[info.kind],
                d === now.date && d !== selected && "border-blue-500")}>
              {+d.slice(8)}
              {mood && <span className={cx("absolute bottom-1 size-1.5 rounded-full", MOOD[mood])} />}
              {evDates.has(d) && <span className={cx("absolute right-1 top-1 size-1.5 rounded-full", d === selected ? "bg-white dark:bg-slate-950" : "bg-blue-500")} />}
            </button>
          );
        })}
      </div>
      <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1.5 text-[11px] text-mute">
        <span><i className="mr-1 inline-block size-2.5 rounded border border-line bg-solid" />class day</span>
        <span><i className="mr-1 inline-block size-2.5 rounded bg-amber-500/40" />assessment</span>
        <span><i className="mr-1 inline-block size-2.5 rounded bg-rose-500/30" />holiday</span>
        <span><i className="mr-1 inline-block size-2.5 rounded bg-slate-400/40" />after last class day</span>
        <span><i className="mr-1 inline-block size-2 rounded-full bg-blue-500" />event</span>
        <span><i className="mr-1 inline-block size-2 rounded-full bg-emerald-500" />all present</span>
        <span><i className="mr-1 inline-block size-2 rounded-full bg-amber-500" />unmarked</span>
        <span><i className="mr-1 inline-block size-2 rounded-full bg-rose-500" />missed</span>
      </div>
      <p className="mt-1 text-xs text-mute">Dates are from the {CAL.source} calendar, plus your manually added classes. Regular classes end {fmtDay(CAL.lastClassDay)}.</p>
    </div>
  );
}
