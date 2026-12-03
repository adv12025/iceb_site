"use client";
import { useEffect, useMemo, useState } from "react";
import { fmtDay, sessionsOn } from "@/lib/attendance";
import { istNow } from "@/lib/schedule";
import { useAuth } from "@/lib/auth/AuthContext";
import { validateCancellation } from "@/lib/extraClasses";

const field = "w-full rounded-xl border border-line bg-solid px-3 py-2 text-sm text-ink outline-none focus:border-accent disabled:opacity-60";

/* CR-created no-class declarations. Static cancellations remain untouched and
   only live declarations appear in the restore list below. */
export default function CancellationAdmin({ timetable, changes, items, loading, loadError, reload }) {
  const { cancelClass, deleteCancellation } = useAuth();
  const [form, setForm] = useState({ date: "", course: "*", note: "" });
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const date = istNow().date;
    setForm(current => ({ ...current, date: current.date || date }));
  }, []);

  const sessions = useMemo(() => form.date ? sessionsOn(form.date, timetable, changes) : [], [form.date, timetable, changes]);
  const courses = useMemo(() => [...new Set(sessions.map(s => s.course))].sort(), [sessions]);
  const selectedCourse = form.course === "*" || courses.includes(form.course) ? form.course : "*";

  const submit = async e => {
    e.preventDefault();
    const value = { ...form, course: selectedCourse };
    const invalid = validateCancellation(value);
    if (invalid) { setError(invalid); return; }
    if (changes.some(c => c.action === "cancelled" && c.date === value.date && c.course === value.course)) {
      setError(value.course === "*" ? "A whole-day holiday is already declared for this date." : "This course is already marked not held on that date.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await cancelClass(value);
      await reload();
      setForm(current => ({ ...current, course: "*", note: "" }));
      setNotice(value.course === "*" ? `Holiday declared for ${fmtDay(value.date)}. Every class that day is now excluded.` : `${value.course} marked not held on ${fmtDay(value.date)}.`);
    } catch (e) {
      setError(e.message || "Could not save this no-class declaration.");
    } finally { setBusy(false); }
  };

  const restore = async item => {
    setDeleting(item.id);
    setError("");
    setNotice("");
    try {
      await deleteCancellation(item.id);
      await reload();
      setNotice("Declaration removed. The matching timetable classes are restored after refresh.");
    } catch (e) {
      setError(e.message || "Could not restore this schedule.");
    } finally { setDeleting(null); }
  };

  return (
    <section className="rounded-2xl border border-line bg-card p-4 shadow-card sm:p-5">
      <div className="mb-4">
        <h2 className="text-lg font-bold text-ink">Not held classes & holidays</h2>
        <p className="mt-1 text-sm text-mute">Exclude a class from public and personal attendance, or declare an entire day a holiday. Removing a declaration restores it.</p>
      </div>

      <form onSubmit={submit} className="grid gap-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1.5 text-sm font-semibold text-ink">Date
            <input type="date" value={form.date} onChange={e => setForm(current => ({ ...current, date: e.target.value }))} className={field} disabled={busy} required />
          </label>
          <label className="grid gap-1.5 text-sm font-semibold text-ink">What is not held?
            <select value={selectedCourse} onChange={e => setForm(current => ({ ...current, course: e.target.value }))} className={field} disabled={busy}>
              <option value="*">Entire day — declare a holiday</option>
              {courses.map(course => <option key={course} value={course}>{course}</option>)}
            </select>
          </label>
        </div>
        <label className="grid gap-1.5 text-sm font-semibold text-ink">Reason / holiday name <span className="font-normal text-mute">(optional)</span>
          <input value={form.note} onChange={e => setForm(current => ({ ...current, note: e.target.value }))} className={field} disabled={busy} maxLength={200} placeholder={selectedCourse === "*" ? "Institute holiday" : "Faculty on leave"} />
        </label>
        {selectedCourse !== "*" && <p className="text-xs text-mute">This excludes every session of the selected course on that date. Use the extra-class remover instead if you want to permanently remove a manually added extra.</p>}

        {error && <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-400" role="alert">{error}</p>}
        {notice && <p className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-400" role="status">{notice}</p>}
        <button type="submit" disabled={busy} className="w-fit rounded-xl bg-gradient-to-br from-slate-700 to-slate-500 px-5 py-2.5 text-sm font-bold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50">
          {busy ? "Saving…" : selectedCourse === "*" ? "Declare holiday" : "Mark class not held"}
        </button>
      </form>

      <div className="mt-6 border-t border-line pt-4">
        <h3 className="font-bold text-ink">Live no-class declarations</h3>
        <p className="mt-1 text-sm text-mute">Only declarations created here are listed. Static timetable changes are untouched.</p>
        {loadError && <p className="mt-3 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-400" role="alert">Could not load cancellations: {loadError}</p>}
        {loading && !items.length ? (
          <div className="mt-3 rounded-xl border border-line bg-solid p-4 text-center text-sm text-mute">Loading declarations…</div>
        ) : items.length ? (
          <div className="mt-3 divide-y divide-line overflow-hidden rounded-xl border border-line bg-solid">
            {items.map(item => (
              <div key={item.id} className="flex flex-col gap-3 px-3 py-3 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <b className="text-sm text-ink">{item.course === "*" ? "Entire day — holiday" : item.course}</b>
                  <p className="mt-0.5 text-sm text-mute">{fmtDay(item.date, { weekday: "short", day: "numeric", month: "short", year: "numeric" })}</p>
                  {item.note && <p className="mt-1 text-xs text-mute">{item.note}</p>}
                </div>
                <button onClick={() => restore(item)} disabled={deleting === item.id || busy} className="w-fit rounded-xl border border-line bg-solid px-3 py-2 text-sm font-semibold text-accent transition hover:bg-soft disabled:opacity-50">
                  {deleting === item.id ? "Restoring…" : "Restore classes"}
                </button>
              </div>
            ))}
          </div>
        ) : !loadError ? (
          <div className="mt-3 rounded-xl border border-dashed border-line p-4 text-center text-sm text-mute">No live no-class declarations.</div>
        ) : null}
      </div>
    </section>
  );
}
