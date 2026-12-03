"use client";
import { useEffect, useMemo, useState } from "react";
import { CAL } from "@/data/academic-calendar";
import { fmtDay, lastClassDayOnOrBefore, sessionsOn } from "@/lib/attendance";
import { hhmm, istNow } from "@/lib/schedule";
import { useAuth } from "@/lib/auth/AuthContext";
import { cx } from "@/components/ui";

const field = "rounded-xl border border-line bg-solid px-3 py-2 text-sm text-ink outline-none focus:border-accent disabled:opacity-60";
const button = "rounded-xl border border-line bg-solid px-3.5 py-2 text-sm font-semibold text-accent transition hover:bg-soft disabled:cursor-not-allowed disabled:opacity-50";

/* CR-only editor for one class session. The server marks absent students A and
   every other account P in one transaction, then locks those official records. */
export default function AttendanceAdmin({ timetable, changes }) {
  const { getSessionAttendance, saveSessionAttendance } = useAuth();
  const [date, setDate] = useState("");
  const [sessionId, setSessionId] = useState("");
  const [roster, setRoster] = useState([]);
  const [absent, setAbsent] = useState(new Set());
  const [loadedFor, setLoadedFor] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [reload, setReload] = useState(0);

  useEffect(() => { setDate(lastClassDayOnOrBefore(istNow().date)); }, []);

  const sessions = useMemo(
    () => (date ? sessionsOn(date, timetable, changes) : []),
    [date, timetable, changes]
  );
  const session = sessions.find(s => s.id === sessionId) || sessions[0] || null;
  const activeId = session?.id || "";

  useEffect(() => { if (sessionId !== activeId) setSessionId(activeId); }, [sessionId, activeId]);

  useEffect(() => {
    let alive = true;
    setRoster([]);
    setAbsent(new Set());
    setLoadedFor("");
    setDirty(false);
    setError("");
    setNotice("");
    if (!activeId) { setLoading(false); return () => { alive = false; }; }

    setLoading(true);
    getSessionAttendance(activeId).then(rows => {
      if (!alive) return;
      setRoster(rows);
      setAbsent(new Set(rows.filter(r => r.official && r.status === "A").map(r => r.id)));
      setLoadedFor(activeId);
    }).catch(e => {
      if (alive) setError(e.message || "Could not load this class attendance.");
    }).finally(() => {
      if (alive) setLoading(false);
    });
    return () => { alive = false; };
  }, [activeId, getSessionAttendance, reload]);

  const hasOfficial = loadedFor === activeId && roster.some(r => r.official);
  /* A newly created account has no official mark for older sessions. Keep Save
     enabled so the CR can fill in the complete current roster without a dummy edit. */
  const official = loadedFor === activeId && roster.length > 0 && roster.every(r => r.official);
  const ready = !!activeId && loadedFor === activeId && !loading;
  const presentCount = Math.max(0, roster.length - absent.size);
  const saveLabel = saving ? "Saving…" : hasOfficial ? official && !dirty ? "Official record saved" : "Save correction" : "Save official attendance";

  const toggle = id => {
    setAbsent(previous => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
    setDirty(true);
    setNotice("");
  };

  const clearAbsent = () => {
    setAbsent(new Set());
    setDirty(true);
    setNotice("");
  };

  const submit = async e => {
    e.preventDefault();
    if (!ready || saving) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await saveSessionAttendance(activeId, [...absent]);
      setRoster(rows => rows.map(r => ({ ...r, status: absent.has(r.id) ? "A" : "P", official: true })));
      setDirty(false);
      setNotice(`Saved to ${roster.length} personal IDs: ${absent.size} absent and ${presentCount} present. Students can no longer edit this class record.`);
    } catch (e) {
      setError(e.message || "Could not save attendance. Nothing was changed; please try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="rounded-2xl border border-line bg-card p-4 shadow-card sm:p-5">
      <div className="mb-4">
        <h2 className="text-lg font-bold text-ink">Daily class attendance</h2>
        <p className="mt-1 text-sm text-mute">Choose a date and class, then tick only the students who were absent. Everyone else will be marked present under their own personal ID.</p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1.5 text-sm font-semibold text-ink">
          Date
          <input type="date" value={date} min={CAL.start} max={CAL.lastClassDay} disabled={saving}
            onChange={e => setDate(e.target.value)} className={field} required />
        </label>
        <label className="grid gap-1.5 text-sm font-semibold text-ink">
          Class
          <select value={activeId} disabled={saving || !sessions.length} onChange={e => setSessionId(e.target.value)} className={field}>
            {!sessions.length && <option value="">No classes on this date</option>}
            {sessions.map(s => <option key={s.id} value={s.id}>{hhmm(s.start)}–{hhmm(s.end)} · {s.course}{s.extra ? " (extra)" : ""}</option>)}
          </select>
        </label>
      </div>

      {date && !sessions.length && (
        <div className="mt-4 rounded-xl border border-dashed border-line p-5 text-center text-sm text-mute">There are no scheduled or extra classes to record on {fmtDay(date)}.</div>
      )}

      {activeId && (loading || (!ready && !error)) && (
        <div className="mt-4 rounded-xl border border-line bg-solid p-5 text-center text-sm text-mute">Loading the class list…</div>
      )}

      {error && (
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-400" role="alert">
          <span className="flex-1">{error}</span>
          {!saving && !ready && <button type="button" onClick={() => setReload(n => n + 1)} className={button}>Try again</button>}
        </div>
      )}

      {ready && (
        <form onSubmit={submit} className="mt-4">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <span className="mr-auto text-sm text-mute">{roster.length} account{roster.length === 1 ? "" : "s"} · {official ? "official record saved" : hasOfficial ? "official record needs an account update" : "not submitted yet"}</span>
            <button type="button" onClick={clearAbsent} disabled={saving || !absent.size} className={button}>Everyone present</button>
          </div>

          <div className="max-h-[420px] divide-y divide-line overflow-y-auto rounded-xl border border-line bg-solid">
            {roster.map(student => (
              <label key={student.id} className={cx("flex cursor-pointer items-center gap-3 px-3 py-2.5 transition hover:bg-soft", absent.has(student.id) && "bg-rose-500/5")}>
                <input type="checkbox" checked={absent.has(student.id)} disabled={saving} onChange={() => toggle(student.id)}
                  className="size-4 shrink-0 accent-rose-500" />
                <span className="min-w-0 flex-1">
                  <b className="block text-sm text-ink">{student.rollNo}</b>
                  {student.name !== student.rollNo && <span className="block truncate text-xs text-mute">{student.name}</span>}
                </span>
                <span className={cx("text-xs font-semibold", absent.has(student.id) ? "text-rose-400" : "text-emerald-400")}>
                  {absent.has(student.id) ? "Absent" : "Present"}
                </span>
              </label>
            ))}
            {!roster.length && <p className="p-5 text-center text-sm text-mute">No student accounts are available yet.</p>}
          </div>

          <div className="mt-4 rounded-xl border border-sky-500/25 bg-sky-500/5 px-3 py-2.5 text-sm text-mute">
            Saving will make <b className="text-rose-400">{absent.size} absent</b> and <b className="text-emerald-400">{presentCount} present</b>. Official records are locked against student edits, but you can reload, correct, and save this list again.
          </div>

          {notice && <p className="mt-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-400" role="status">{notice}</p>}

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button type="submit" disabled={saving || !roster.length || (!dirty && official)} className="rounded-xl bg-gradient-to-br from-sky-600 to-cyan-500 px-5 py-2.5 text-sm font-bold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50">
              {saveLabel}
            </button>
            {dirty && <span className="text-sm text-amber-400">Unsaved changes</span>}
          </div>
        </form>
      )}
    </section>
  );
}
