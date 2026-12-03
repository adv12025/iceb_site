import { LIVE } from "@/lib/auth/config";
import { cx } from "../ui";

/* Account and sync status for the read-only personal attendance view. */
export default function DemoBanner({ user, sync, retrySync }) {
  const btn = "rounded-xl border border-line bg-solid px-3 py-1.5 text-sm font-semibold text-accent transition hover:bg-soft";
  return (
    <div className="mb-5 grid gap-2">
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-emerald-400/40 bg-emerald-400/10 px-4 py-3 text-sm">
        <span>Signed in as <b>{user.name}</b>. Your CR manages your attendance records.</span>
        <span className="ml-auto rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1 text-xs font-semibold text-emerald-400">View only</span>
      </div>
      {LIVE ? <SyncLine sync={sync} retrySync={retrySync} btn={btn} /> : (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-400/40 bg-amber-400/10 px-4 py-3 text-sm">
          <span className="rounded-full bg-amber-400/25 px-2.5 py-0.5 text-xs font-bold uppercase tracking-wider text-amber-500">Demo</span>
          <span>Attendance records are saved <b>only in this browser</b>. Download a backup below if you want a copy.</span>
        </div>
      )}
    </div>
  );
}

/* Live site only: is the student's latest data safely loaded/saved? */
function SyncLine({ sync, retrySync, btn }) {
  if (sync === "error") return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-rose-400/40 bg-rose-400/10 px-4 py-3 text-sm">
      <span><b>Could not reach the server.</b> You can still view the latest cached records below.</span>
      <button onClick={retrySync} className={btn + " ml-auto"}>Try again</button>
    </div>
  );
  const text = sync === "loading" ? "Loading your attendance records…" : sync === "saving" ? "Saving your attendance limit…" : "Attendance records are up to date.";
  const pending = sync === "loading" || sync === "saving";
  return (
    <div className="flex items-center gap-2.5 rounded-xl border border-line bg-card px-4 py-2.5 text-sm text-mute">
      <span className={cx("size-2 shrink-0 rounded-full", pending ? "animate-pulse bg-sky-400" : "bg-emerald-400")} aria-hidden />
      <span>{text}</span>
    </div>
  );
}
