import { PERIODS, TIMETABLE_META, FACULTY } from "@/data/timetable";
import { toMin, hhmm, dayCells } from "@/lib/schedule";
import { cx } from "../ui";
import MobileTimetable from "./MobileTimetable";

function Cell({ c, day, now }) {
  if (c.gap) return <td className="bg-soft text-xs text-mute">{c.gap}</td>;
  if (c.empty) return <td className="text-mute">—</td>;
  const live = now?.day === day && now.min >= toMin(c.cls.start) && now.min < toMin(c.cls.end);
  const lab = /lab|practice/i.test(c.cls.course);
  return (
    <td colSpan={c.span} className={cx("border-l border-line p-2 font-medium first:border-l-0", lab ? "text-slate-600 dark:text-slate-300" : "text-accent", live && "bg-emerald-500/[0.06] shadow-[inset_0_0_0_1px_var(--color-emerald-500)]")}>
      {c.cls.course}
      <small className="block font-normal text-mute">{FACULTY[c.cls.course]}</small>
      <small className="block font-normal text-mute">{hhmm(c.cls.start)}–{hhmm(c.cls.end)}</small>
    </td>
  );
}

/* The weekly grid (days x periods). */
export default function TimetableGrid({ timetable, now }) {
  return (
    <>
      <MobileTimetable timetable={timetable} now={now} />
      <div className="hidden overflow-x-auto rounded-xl border border-line bg-card lg:block">
        <table className="w-full min-w-[820px] border-collapse text-center text-sm">
          <thead className="bg-soft text-xs font-semibold uppercase tracking-wide text-mute">
            <tr>
              <th className="p-3 text-left">Day</th>
              {PERIODS.map(p => (
                <th key={p.label} className="border-l border-line p-3">{p.kind === "period" && "Period "}{p.label}<small className="mt-0.5 block font-normal normal-case tracking-normal text-mute">{hhmm(p.start)}–{hhmm(p.end)}</small></th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Object.entries(timetable).map(([day, list]) => (
              <tr key={day} className={cx("border-t border-line", now?.day === day && "bg-soft")}>
                <th className="p-3 text-left font-semibold text-ink">{day}</th>
                {dayCells(list).map((c, i) => <Cell key={i} c={c} day={day} now={now} />)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-mute">{TIMETABLE_META.section} · {TIMETABLE_META.session}. Highlighted = happening now (IST).</p>
    </>
  );
}
