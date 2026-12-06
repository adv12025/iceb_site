import { CAL } from "@/data/academic-calendar";
import { addDays, dayInfo, eventsOn, fmtDay, hasStarted, sessionsOn } from "@/lib/attendance";
import { changeFor, hhmm } from "@/lib/schedule";
import { cx } from "../ui";

const STATUS = {
  P: { label: "Present", className: "border-emerald-500/30 bg-emerald-500/[0.07] text-emerald-700 dark:text-emerald-300" },
  A: { label: "Absent", className: "border-rose-500/30 bg-rose-500/[0.07] text-rose-700 dark:text-rose-300" },
  X: { label: "Not held", className: "border-slate-400/40 bg-slate-500/[0.06] text-slate-600 dark:text-slate-300" },
};

/* Read-only view of one day's attendance. Only the CR can record/correct marks. */
export default function DayMarker({ date, setDate, timetable, changes, marks, official, now }) {
  const info = dayInfo(date);
  const sessions = sessionsOn(date, timetable, changes);
  const evs = eventsOn(date);
  const declaredHoliday = changeFor(changes, date, "*");
  const extraDates = changes.filter(c => c.action === "extra" && c.date).map(c => c.date).sort();
  const first = [CAL.start, ...extraDates].sort()[0];
  const last = [CAL.lastClassDay, ...extraDates].sort().at(-1);
  const step = dir => {
    let d = addDays(date, dir), guard = 0;
    while (d >= first && d <= last && dayInfo(d).kind !== "class" && !sessionsOn(d, timetable, changes).length && guard++ < 3660) d = addDays(d, dir);
    if (d >= first && d <= last) setDate(d);
  };
  const why = { holiday: info.holiday, weekend: "Weekend", assessment: info.note + " (no regular classes assumed)", exam: "Final assessment period", outside: "Not in this session" }[info.kind];

  return (
    <div className="rounded-xl border border-line bg-card p-4 sm:p-5">
      <div className="mb-4">
        <h2 className="text-lg font-semibold text-ink">Daily classes</h2>
        <p className="mt-1 text-sm text-mute">View the attendance recorded for each class. Your CR manages all records.</p>
      </div>
      <div className="mb-4 flex items-center gap-2 rounded-xl border border-line bg-solid p-2">
        <button onClick={() => step(-1)} disabled={date <= first} aria-label="Previous class day" className="grid size-9 shrink-0 place-items-center rounded-lg border border-line bg-solid transition hover:bg-soft hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-40">‹</button>
        <div className="min-w-0 flex-1 text-center">
          <b className="block truncate text-base text-ink sm:text-lg">{fmtDay(date, { weekday: "long", day: "numeric", month: "long" })}</b>
          <small className="text-mute">{info.n ? `Working day ${info.n}` : "Not a working day"}{date === now.date && " · today"}</small>
        </div>
        <button onClick={() => step(1)} disabled={date >= last} aria-label="Next class day" className="grid size-9 shrink-0 place-items-center rounded-lg border border-line bg-solid transition hover:bg-soft hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-40">›</button>
      </div>
      <label className="mb-4 flex items-center justify-center gap-2 text-xs font-medium text-mute">
        Jump to date
        <input type="date" value={date} onChange={e => e.target.value && setDate(e.target.value)}
          className="rounded-lg border border-line bg-solid px-2.5 py-1.5 text-xs text-ink outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15" />
      </label>

      {declaredHoliday?.action === "cancelled" && <div className="mb-3 rounded-lg border border-rose-500/30 bg-rose-500/[0.06] px-3 py-2 text-sm font-semibold text-rose-700 dark:text-rose-300">Holiday declared{declaredHoliday.note ? ` · ${declaredHoliday.note}` : " · No classes held"}</div>}
      {evs.map(e => <div key={e.label} className="mb-3 rounded-lg border border-blue-500/25 bg-blue-500/[0.06] px-3 py-2 text-sm text-blue-700 dark:text-blue-300">★ {e.label}</div>)}

      {!sessions.length ? (
        <div className="rounded-xl border border-dashed border-line p-4 text-center text-mute">
          {info.kind !== "class" ? why || "No classes" : "No classes scheduled (cancelled or empty day)."}
        </div>
      ) : (
        <div className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-solid">
          {sessions.map(s => {
            const started = hasStarted(s, now);
            const cur = marks[s.id];
            const status = STATUS[cur];
            const locked = official.has(s.id);
            return (
              <div key={s.id} className={cx("flex flex-col gap-3 border-l-2 border-l-transparent px-3 py-3 transition sm:flex-row sm:items-center", cur === "P" && "border-l-emerald-500 bg-emerald-500/[0.035]", cur === "A" && "border-l-rose-500 bg-rose-500/[0.04]", cur === "X" && "border-l-slate-400 opacity-65")}>
                <div className="min-w-0 flex-1">
                  <b className="block text-sm leading-snug text-ink">{s.course}{s.extra && <span className="ml-2 rounded-md bg-soft px-1.5 py-0.5 text-xs font-semibold text-accent">extra</span>}</b>
                  <small className="mt-0.5 block text-mute">{hhmm(s.start)} – {hhmm(s.end)}</small>
                </div>
                {status ? (
                  <span className={cx("self-start rounded-md border px-3 py-1.5 text-sm font-semibold sm:self-auto", status.className)}
                    title={locked ? "Official record submitted by your CR." : "Previously recorded attendance."}>
                    {locked ? `Official · ${status.label}` : status.label}
                  </span>
                ) : started ? (
                  <span className="self-start rounded-md border border-amber-500/25 bg-amber-500/[0.06] px-3 py-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300 sm:self-auto"
                    title="Your CR has not recorded this class yet.">Not recorded</span>
                ) : (
                  <span className="self-start rounded-md border border-line bg-soft px-3 py-1.5 text-xs font-medium text-mute sm:self-auto">Not started</span>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
