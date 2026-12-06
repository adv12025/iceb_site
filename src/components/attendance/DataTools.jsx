import { useState } from "react";

/* Download-only backup + warning threshold. Attendance marks are read-only for students. */
export default function DataTools({ att }) {
  const [msg, setMsg] = useState("");
  const say = t => { setMsg(t); setTimeout(() => setMsg(""), 4000); };

  const download = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([att.exportJSON()], { type: "application/json" }));
    a.download = "iceb-attendance-backup.json";
    a.click();
    URL.revokeObjectURL(a.href);
    say("Backup downloaded.");
  };
  const btn = "rounded-lg border border-line bg-solid px-3.5 py-2 text-sm font-semibold transition hover:border-accent hover:bg-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

  return (
    <div className="h-full rounded-xl border border-line bg-card p-4 sm:p-5">
      <div className="mb-4">
        <h3 className="text-lg font-semibold text-ink">Backup & settings</h3>
        <p className="mt-1 text-sm text-mute">Manage your personal attendance data and goal.</p>
      </div>
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-solid p-3">
        <b className="mr-1 text-sm text-ink">Backup</b>
        <button onClick={download} className={btn}>Download attendance</button>
        <span className="text-xs text-mute">Read-only · contact your CR for corrections</span>
        <label className="flex items-center gap-2 text-sm text-mute sm:ml-auto">
          Attendance limit
          <select value={att.threshold} onChange={e => att.setThreshold(+e.target.value)} className="rounded-lg border border-line bg-solid px-2.5 py-1.5 text-ink outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15">
            {[65, 70, 75, 80, 85].map(n => <option key={n} value={n}>{n}%</option>)}
          </select>
        </label>
      </div>
      {msg && <p className="mt-3 rounded-lg border border-blue-500/25 bg-blue-500/[0.06] px-3 py-2 text-sm text-blue-700 dark:text-blue-300" role="status">{msg}</p>}
    </div>
  );
}
