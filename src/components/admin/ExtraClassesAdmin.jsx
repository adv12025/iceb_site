"use client";
import { useEffect, useMemo, useState } from "react";
import { fmtDay, sessionsOn } from "@/lib/attendance";
import { hhmm, istNow } from "@/lib/schedule";
import { useAuth } from "@/lib/auth/AuthContext";
import { validateExtraClass } from "@/lib/extraClasses";

const field = "w-full rounded-xl border border-line bg-solid px-3 py-2 text-sm text-ink outline-none focus:border-accent disabled:opacity-60";
const button = "rounded-xl border border-line bg-solid px-3.5 py-2 text-sm font-semibold text-accent transition hover:bg-soft disabled:cursor-not-allowed disabled:opacity-50";
const INITIAL = { date: "", course: "", start: "13:30", end: "14:20", note: "", trackerOnly: false };

/* CR-only creator/remover for live one-off classes. Static timetable entries and
   content.json changes stay untouched; these rows merge in via useExtraClasses. */
export default function ExtraClassesAdmin({ timetable, changes, items, loading, loadError, reload }) {
  const { addExtraClass, deleteExtraClass } = useAuth();
  const [form, setForm] = useState(INITIAL);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const date = istNow().date;
    setForm(current => ({ ...current, date: current.date || date }));
  }, []);

  const courses = useMemo(() => [...new Set(Object.values(timetable).flat().map(c => c.course))].sort(), [timetable]);
  const update = key => e => setForm(current => ({ ...current, [key]: e.target.type === "checkbox" ? e.target.checked : e.target.value }));

  const submit = async e => {
    e.preventDefault();
    const invalid = validateExtraClass(form);
    if (invalid) { setError(invalid); return; }
    const duplicate = sessionsOn(form.date, timetable, changes).some(s => s.start === form.start && s.course === form.course.trim());
    if (duplicate) { setError("A regular or extra class already exists at this date, start time, and course."); return; }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await addExtraClass(form);
      await reload();
      setForm(current => ({ ...current, course: "", note: "" }));
      setNotice(`${form.course.trim()} added for ${fmtDay(form.date)}. Refresh the hub or attendance tracker to see the latest schedule.`);
    } catch (e) {
      setError(e.message || "Could not add the extra class.");
    } finally { setBusy(false); }
  };

  const remove = async item => {
    if (!confirm(`Remove ${item.course} on ${fmtDay(item.date)} from the schedule? Existing personal attendance history will not be deleted.`)) return;
    setDeleting(item.id);
    setError("");
    setNotice("");
    try {
      await deleteExtraClass(item.id);
      await reload();
      setNotice(`${item.course} was removed from the live schedule.`);
    } catch (e) {
      setError(e.message || "Could not remove the extra class.");
    } finally { setDeleting(null); }
  };

  return (
    <div className="grid gap-4">
      <section className="rounded-2xl border border-line bg-card p-4 shadow-card sm:p-5">
        <div className="mb-4">
          <h2 className="text-lg font-bold text-ink">Add an extra class</h2>
          <p className="mt-1 text-sm text-mute">Schedule a one-off class on any date. It will also appear when you record attendance for that day.</p>
        </div>
        <form onSubmit={submit} className="grid gap-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1.5 text-sm font-semibold text-ink">Date
              <input type="date" value={form.date} onChange={update("date")} className={field} disabled={busy} required />
            </label>
            <label className="grid gap-1.5 text-sm font-semibold text-ink">Class name
              <input type="text" value={form.course} onChange={update("course")} className={field} disabled={busy} required maxLength={80} list="extra-class-courses" placeholder="Physics" />
              <datalist id="extra-class-courses">{courses.map(course => <option key={course} value={course} />)}</datalist>
            </label>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1.5 text-sm font-semibold text-ink">Start time
              <input type="time" value={form.start} onChange={update("start")} className={field} disabled={busy} required />
            </label>
            <label className="grid gap-1.5 text-sm font-semibold text-ink">End time
              <input type="time" value={form.end} onChange={update("end")} className={field} disabled={busy} required />
            </label>
          </div>
          <label className="grid gap-1.5 text-sm font-semibold text-ink">Room / topic / note <span className="font-normal text-mute">(optional)</span>
            <input type="text" value={form.note} onChange={update("note")} className={field} disabled={busy} maxLength={200} placeholder="LH212 · Makeup class" />
          </label>
          <label className="flex w-fit cursor-pointer items-center gap-2.5 rounded-xl border border-line bg-solid px-3 py-2.5 text-sm text-mute">
            <input type="checkbox" checked={form.trackerOnly} onChange={update("trackerOnly")} disabled={busy} className="size-4 accent-sky-600" />
            Attendance only — hide this slot from the public schedule
          </label>

          {error && <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-400" role="alert">{error}</p>}
          {notice && <p className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-400" role="status">{notice}</p>}
          <button type="submit" disabled={busy} className="w-fit rounded-xl bg-gradient-to-br from-sky-600 to-cyan-500 px-5 py-2.5 text-sm font-bold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50">
            {busy ? "Adding class…" : "Add extra class"}
          </button>
        </form>
      </section>

      <section className="rounded-2xl border border-line bg-card p-4 shadow-card sm:p-5">
        <div className="mb-3 flex items-center gap-3">
          <div className="mr-auto">
            <h2 className="text-lg font-bold text-ink">Manually added classes</h2>
            <p className="mt-1 text-sm text-mute">Only live classes added here are listed; existing timetable/content changes are untouched.</p>
          </div>
          <button onClick={reload} disabled={loading || busy} className={button}>Refresh</button>
        </div>

        {loadError && <p className="mb-3 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-400" role="alert">Could not load extra classes: {loadError}</p>}
        {loading && !items.length ? (
          <div className="rounded-xl border border-line bg-solid p-5 text-center text-sm text-mute">Loading extra classes…</div>
        ) : items.length ? (
          <div className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-solid">
            {items.map(item => (
              <div key={item.id} className="flex flex-col gap-3 px-3 py-3 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <b className="text-sm text-ink">{item.course}</b>
                    {item.trackerOnly && <span className="rounded-md bg-soft px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-accent">Attendance only</span>}
                  </div>
                  <p className="mt-0.5 text-sm text-mute">{fmtDay(item.date, { weekday: "short", day: "numeric", month: "short", year: "numeric" })} · {hhmm(item.start)}–{hhmm(item.end)}</p>
                  {item.note && <p className="mt-1 text-xs text-mute">{item.note}</p>}
                </div>
                <button onClick={() => remove(item)} disabled={deleting === item.id || busy} className="w-fit rounded-xl border border-rose-500/30 bg-rose-500/5 px-3 py-2 text-sm font-semibold text-rose-400 transition hover:bg-rose-500/10 disabled:opacity-50">
                  {deleting === item.id ? "Removing…" : "Remove"}
                </button>
              </div>
            ))}
          </div>
        ) : !loadError ? (
          <div className="rounded-xl border border-dashed border-line p-5 text-center text-sm text-mute">No manually added classes yet. Use the form above to add your first one.</div>
        ) : null}
      </section>
    </div>
  );
}
