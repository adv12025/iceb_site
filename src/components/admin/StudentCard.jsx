"use client";

/* One account row: roll number, role, access, password controls. Role/access
   changes are live; password resets are copied as a PC command because they
   need the Supabase service key. */
export default function StudentCard({ student, onReset, onForceChange, onRole, onActive, busy, isSelf }) {
  const mustChange = student.mustChangePassword;
  const isCR = student.role === "cr";
  const active = student.isActive !== false;

  return (
    <div className="rounded-xl border border-line bg-card p-3.5 shadow-sm">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-bold text-ink">{student.rollNo}</span>
            <span className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${isCR ? "border-indigo-400/40 bg-indigo-400/10 text-indigo-400" : "border-line bg-soft text-mute"}`}>
              {isCR ? "Class rep" : "Student"}
            </span>
            {!active && <span className="rounded-full border border-rose-400/40 bg-rose-400/10 px-2 py-0.5 text-xs font-semibold text-rose-400">Disabled</span>}
            {isSelf && <span className="rounded-full border border-emerald-400/40 bg-emerald-400/10 px-2 py-0.5 text-xs font-semibold text-emerald-400">You</span>}
            <span className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${mustChange ? "border-amber-400/40 bg-amber-400/10 text-amber-600" : "border-emerald-400/40 bg-emerald-400/10 text-emerald-600"}`}>
              {mustChange ? "Must change password" : "Own password"}
            </span>
          </div>
          <p className="mt-1 text-sm text-mute">{student.name || "—"}</p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => onReset()} disabled={busy}
            className="rounded-xl border border-line bg-solid px-3 py-2 text-sm font-semibold text-accent transition hover:bg-accent/10 disabled:cursor-not-allowed disabled:opacity-50">
            {busy ? "Working…" : "Create reset code"}
          </button>
          <button type="button" onClick={() => onForceChange(!mustChange)} disabled={busy}
            className="rounded-xl border border-line bg-solid px-3 py-2 text-sm font-semibold text-accent transition hover:bg-accent/10 disabled:cursor-not-allowed disabled:opacity-50">
            {mustChange ? "Clear forced change" : "Force change next login"}
          </button>
          {!isSelf && (
            <>
              <button type="button" onClick={() => onRole()} disabled={busy}
                className="rounded-xl border border-line bg-solid px-3 py-2 text-sm font-semibold text-indigo-400 transition hover:bg-indigo-500/10 disabled:cursor-not-allowed disabled:opacity-50">
                {isCR ? "Remove admin" : "Make class rep"}
              </button>
              <button type="button" onClick={() => onActive()} disabled={busy}
                className={`rounded-xl border px-3 py-2 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${active ? "border-rose-500/30 text-rose-400 hover:bg-rose-500/10" : "border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/10"}`}>
                {active ? "Disable access" : "Enable access"}
              </button>
            </>
          )}
        </div>
      </div>

      {isSelf && <p className="mt-2 text-xs text-mute">You cannot remove your own admin role or disable your own account. Another class rep can do it if needed.</p>}
    </div>
  );
}
