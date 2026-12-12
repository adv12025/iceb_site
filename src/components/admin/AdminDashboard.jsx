"use client";
import { useState, useCallback, useEffect } from "react";
import { useAuth } from "@/lib/auth/AuthContext";
import StudentCard from "@/components/admin/StudentCard";
import CreateStudentForm from "@/components/admin/CreateStudentForm";
import AttendanceAdmin from "@/components/admin/AttendanceAdmin";
import ExtraClassesAdmin from "@/components/admin/ExtraClassesAdmin";
import CancellationAdmin from "@/components/admin/CancellationAdmin";
import AssessmentResultsAdmin from "@/components/admin/AssessmentResultsAdmin";
import ContentAdmin from "@/components/admin/content/ContentAdmin";
import { cx } from "@/components/ui";

/* Admin dashboard: official daily attendance plus the existing account tools. CR only. */
export default function AdminDashboard({ user, onSignOut, timetable, changes, extraItems, cancellations, extrasLoading, extrasError, onExtrasChanged }) {
  const { listUsers, createUser, createPasswordResetCode, setMustChange, setStudentRole, setStudentActive } = useAuth();
  const [tab, setTab] = useState("attendance");
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState(null);   // { type: "ok" | "error", text: string }
  const [showCreate, setShowCreate] = useState(false);
  const [resetBusy, setResetBusy] = useState(new Set());
  const [resetCode, setResetCode] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setNotice(null);
    try {
      const data = await listUsers();
      setStudents(data.sort((a, b) => a.rollNo.localeCompare(b.rollNo)));
    } catch (e) {
      setNotice({ type: "error", text: e.message || "Could not load students." });
    } finally {
      setLoading(false);
    }
  }, [listUsers]);

  /* Attendance is the useful live landing page; account management is loaded
     only when opened (some live account tools still use the local CR script). */
  useEffect(() => { if (tab === "accounts") load(); }, [load, tab]);

  const notify = (type, text) => { setNotice({ type, text }); setTimeout(() => setNotice(null), 6000); };

  const handleReset = async (rollNo) => {
    setResetBusy(s => new Set(s).add(rollNo));
    setNotice(null);
    try {
      const result = await createPasswordResetCode(rollNo);
      setResetCode({ rollNo, ...result });
      notify("ok", `Reset code created for ${rollNo}.`);
    } catch (e) {
      notify("error", e.message || "Could not create a reset code.");
    } finally {
      setResetBusy(s => { const n = new Set(s); n.delete(rollNo); return n; });
    }
  };

  const handleRole = async (student) => {
    const makeCR = student.role !== "cr";
    if (!confirm(`${makeCR ? "Make" : "Remove class rep from"} ${student.rollNo}? ${makeCR ? "They will get every admin tool." : "They will lose all admin access."}`)) return;
    setResetBusy(s => new Set(s).add(student.rollNo));
    setNotice(null);
    try {
      await setStudentRole(student.rollNo, makeCR ? "cr" : "student");
      notify("ok", `${student.rollNo} is now ${makeCR ? "a class rep" : "a student"}.`);
      await load();
    } catch (e) {
      notify("error", e.message || "Could not change this role.");
    } finally {
      setResetBusy(s => { const n = new Set(s); n.delete(student.rollNo); return n; });
    }
  };

  const handleActive = async (student) => {
    const enable = !student.isActive;
    if (!confirm(`${enable ? "Enable" : "Disable"} access for ${student.rollNo}? ${enable ? "They can log in again." : "They will be blocked immediately and signed out on their next refresh."}`)) return;
    setResetBusy(s => new Set(s).add(student.rollNo));
    setNotice(null);
    try {
      await setStudentActive(student.rollNo, enable);
      notify("ok", `${student.rollNo} access is now ${enable ? "enabled" : "disabled"}.`);
      await load();
    } catch (e) {
      notify("error", e.message || "Could not change this account's access.");
    } finally {
      setResetBusy(s => { const n = new Set(s); n.delete(student.rollNo); return n; });
    }
  };

  const handleCreate = async (rollNo, password, name) => {
    setNotice(null);
    try {
      await createUser(rollNo, password, name);
      notify("ok", `Account created for ${rollNo}. They must choose their own password on first login.`);
      setShowCreate(false);
      await load();
    } catch (e) {
      notify("error", e.message || "Could not create account.");
    }
  };

  const handleForceChange = async (rollNo, flag) => {
    try {
      await setMustChange(rollNo, flag);
      await load();
    } catch (e) {
      notify("error", e.message || "Could not update.");
    }
  };

  return (
    <div className="min-h-screen bg-solid p-2 sm:p-4">
      <div className="max-w-[900px] mx-auto">
        <div className="mb-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="text-lg font-bold text-ink">Admin panel</h1>
            <p className="text-sm text-mute">Class rep: <b>{user.name}</b> ({user.rollNo}){tab === "accounts" && ` · ${students.length} account${students.length !== 1 ? "s" : ""}`}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {tab === "accounts" && (
              <>
                <button onClick={load} className="rounded-xl border border-line bg-solid px-3.5 py-2 text-sm font-semibold text-accent hover:bg-soft">Refresh</button>
              </>
            )}
            <button onClick={() => onSignOut()} className="rounded-xl border border-line bg-solid px-3.5 py-2 text-sm font-semibold text-rose-400 hover:bg-rose-500/10">Log out</button>
          </div>
        </div>

        <div className="mb-4 flex flex-wrap gap-1 rounded-xl border border-line bg-card p-1" role="tablist" aria-label="Admin tools">
          {[["attendance", "Class attendance"], ["extras", "Schedule editor"], ["results", "Results & marks"], ["content", "Content"], ["accounts", "Student accounts"]].map(([id, label]) => (
            <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
              className={cx("min-w-[140px] flex-1 rounded-lg px-3 py-2 text-sm font-semibold transition", tab === id ? "bg-gradient-to-br from-sky-600 to-cyan-500 text-white" : "text-mute hover:bg-soft hover:text-ink")}>
              {label}
            </button>
          ))}
        </div>

        {tab === "attendance" ? (
          <AttendanceAdmin timetable={timetable} changes={changes} />
        ) : tab === "extras" ? (
          <div className="grid gap-4">
            <ExtraClassesAdmin timetable={timetable} changes={changes} items={extraItems} loading={extrasLoading} loadError={extrasError} reload={onExtrasChanged} />
            <CancellationAdmin timetable={timetable} changes={changes} items={cancellations} loading={extrasLoading} loadError={extrasError} reload={onExtrasChanged} />
          </div>
        ) : tab === "results" ? (
          <AssessmentResultsAdmin />
        ) : tab === "content" ? (
          <ContentAdmin />
        ) : (
          <div role="tabpanel">
            {notice && (
              <p className={`mb-4 rounded-xl px-3 py-2 text-sm ${
                notice.type === "ok" ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/30" : "bg-rose-500/10 text-rose-400 border border-rose-500/30"
              }`} dangerouslySetInnerHTML={{ __html: notice.text }} />
            )}

            {loading && <div className="rounded-xl border border-line bg-card p-6 text-center text-sm text-mute">Loading students…</div>}

            {!loading && students.length === 0 && (
              <div className="rounded-xl border border-line bg-card p-6 text-center text-sm text-mute">No accounts yet. Create accounts with the PC script: <code>backend/scripts/create-students.mjs</code>.</div>
            )}

            {!loading && students.length > 0 && (
              <div className="space-y-2">
                {students.map(s => (
                  <StudentCard
                    key={s.rollNo}
                    student={s}
                    isSelf={s.rollNo === user.rollNo}
                    onReset={() => handleReset(s.rollNo)}
                    onForceChange={(flag) => handleForceChange(s.rollNo, flag)}
                    onRole={() => handleRole(s)}
                    onActive={() => handleActive(s)}
                    busy={resetBusy.has(s.rollNo)}
                  />
                ))}
              </div>
            )}

            <p className="mt-4 text-xs leading-relaxed text-mute">
              Role and access changes are live. Disabled accounts are blocked immediately and signed out on their next page load. Reset codes come from the reset-password Edge Function; new accounts and the fallback password reset still run from the PC script.
            </p>
          </div>
        )}
      </div>

      {resetCode && (
        <div className="fixed inset-x-3 bottom-4 z-50 mx-auto max-w-lg rounded-2xl border border-emerald-500/30 bg-card p-4 shadow-2xl" role="dialog" aria-label="Password reset code">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-ink">Reset code for {resetCode.rollNo}</p>
              <code className="mt-2 block text-2xl font-bold tracking-[0.18em] text-emerald-400">{resetCode.code}</code>
              <p className="mt-1 text-xs leading-relaxed text-mute">Valid {resetCode.ttlMinutes || 15} minutes · single use. The student opens <b>/reset</b> and enters their roll, this code, and a new password.</p>
            </div>
            <button type="button" onClick={() => setResetCode(null)} aria-label="Close reset code" className="grid size-8 shrink-0 place-items-center rounded-lg border border-line bg-solid text-lg hover:bg-soft">✕</button>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={() => navigator.clipboard.writeText(resetCode.code)} className="rounded-xl border border-line bg-solid px-3.5 py-2 text-sm font-semibold text-accent hover:bg-soft">Copy code</button>
            <a href={`${process.env.NEXT_PUBLIC_BASE_PATH || ""}/reset/`} target="_blank" rel="noopener" className="rounded-xl border border-line bg-solid px-3.5 py-2 text-sm font-semibold text-accent hover:bg-soft">Open /reset</a>
          </div>
        </div>
      )}
    </div>
  );
}
