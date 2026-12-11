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
  const { listUsers, resetUserPassword, createUser, setMustChange } = useAuth();
  const [tab, setTab] = useState("attendance");
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState(null);   // { type: "ok" | "error", text: string }
  const [showCreate, setShowCreate] = useState(false);
  const [resetBusy, setResetBusy] = useState(new Set());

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
      const result = await resetUserPassword(rollNo);
      notify("ok", `Temporary password for ${result.rollNo}: <b>${result.tempPassword}</b>. Send it privately — they must choose their own on next login.`);
      await load();
    } catch (e) {
      notify("error", e.message || "Reset failed.");
    } finally {
      setResetBusy(s => { const n = new Set(s); n.delete(rollNo); return n; });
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
            <p className="text-sm text-mute">Class rep: <b>{user.name}</b> ({user.rollNo}){tab === "accounts" && ` · ${students.length} student${students.length !== 1 ? "s" : ""}`}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {tab === "accounts" && (
              <>
                <button onClick={() => setShowCreate(true)} className="rounded-xl border border-line bg-solid px-3.5 py-2 text-sm font-semibold text-accent hover:bg-soft">+ New student</button>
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
              <div className="rounded-xl border border-line bg-card p-6 text-center text-sm text-mute">No students yet. Create your first account below.</div>
            )}

            {!loading && students.length > 0 && (
              <div className="space-y-2">
                {students.map(s => (
                  <StudentCard key={s.rollNo} student={s} onReset={() => handleReset(s.rollNo)}
                    onForceChange={(flag) => handleForceChange(s.rollNo, flag)} busy={resetBusy.has(s.rollNo)} />
                ))}
              </div>
            )}

            {showCreate && <CreateStudentForm onDone={handleCreate} onCancel={() => setShowCreate(false)} className="mt-4" />}
          </div>
        )}
      </div>
    </div>
  );
}
