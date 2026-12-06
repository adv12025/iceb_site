import { CAL } from "@/data/academic-calendar";
import { workingDayAsOf } from "@/lib/attendance";
import { cx } from "../ui";

export const TONE = {
  safe: { chip: "border-emerald-500/25 bg-emerald-500/[0.07] text-emerald-700 dark:text-emerald-300", bar: "bg-emerald-600 dark:bg-emerald-400", label: "Safe" },
  edge: { chip: "border-amber-500/25 bg-amber-500/[0.08] text-amber-700 dark:text-amber-300", bar: "bg-amber-500", label: "On the edge" },
  low: { chip: "border-rose-500/25 bg-rose-500/[0.07] text-rose-700 dark:text-rose-300", bar: "bg-rose-600 dark:bg-rose-400", label: "Below limit" },
  none: { chip: "border-line bg-soft text-mute", bar: "bg-slate-400", label: "No classes yet" },
};

const Tile = ({ k, v, sub, tone }) => (
  <div className="rounded-xl border border-line bg-card p-4">
    <div className="text-[11px] font-semibold uppercase tracking-wide text-mute">{k}</div>
    <div className={cx("mt-2 text-2xl font-semibold tracking-tight", tone || "text-ink")}>{v}</div>
    <div className="mt-1 text-xs leading-relaxed text-mute">{sub}</div>
  </div>
);

/* Four headline numbers: overall %, classes held, working-day progress, unmarked */
export default function Summary({ overall, now, threshold }) {
  const dayNo = workingDayAsOf(now.date);
  const tone = { safe: "text-emerald-700 dark:text-emerald-300", edge: "text-amber-700 dark:text-amber-300", low: "text-rose-700 dark:text-rose-300", none: "" }[overall.status];
  return (
    <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Tile k="Overall" v={overall.pct === null ? "–" : overall.pct.toFixed(1) + "%"} tone={tone} sub={`limit ${threshold}% · ${TONE[overall.status].label}`} />
      <Tile k="Classes attended" v={`${overall.P}/${overall.held}`} sub={`${overall.future} still to come this term`} />
      <Tile k="Working day" v={`${Math.min(dayNo, 70)}/70`} sub={`classes end ${new Date(CAL.lastClassDay + "T00:00:00Z").toLocaleDateString("en-IN", { timeZone: "UTC", day: "numeric", month: "short" })}`} />
      <Tile k="Unmarked" v={overall.U} tone={overall.U ? "text-amber-700 dark:text-amber-300" : ""} sub={overall.U ? "awaiting your CR's record" : "all classes recorded"} />
    </div>
  );
}
