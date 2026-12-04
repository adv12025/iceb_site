"use client";
import { useState } from "react";
import ItemLink from "./ItemLink";
import { groupByCourseMaterial, groupByExam } from "./kinds";

const Grid = ({ items, subject }) => (
  <div className="grid gap-2 sm:grid-cols-2">
    {items.map((i, k) => <ItemLink key={i.id || k} item={i} subject={subject} />)}
  </div>
);

/* One dropdown per kind inside a subject: "🖥️ Slides  6 ›". PYQs are further split by exam. */
export default function TypeGroup({ group, subject, forceOpen }) {
  const [cycle, setCycle] = useState("CT1");
  const real = group.items.filter(i => i.url);

  /* nothing uploaded yet: a quiet, non-expandable row */
  if (!real.length) {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-dashed border-line px-3 py-2.5 text-mute opacity-70">
        <span>{group.icon}</span><span className="flex-1">{group.label}</span><span className="text-sm">soon</span>
      </div>
    );
  }

  const exams = group.kind === "pyq" ? groupByExam(real) : [];
  const courseGroups = group.kind === "slides" || group.kind === "notes" ? groupByCourseMaterial(real) : null;
  const currentCycle = courseGroups?.find(c => c.cycle === cycle) || courseGroups?.[0];
/* CT1, CT2, and End Sem remain separately selectable at all times. */
  return (
    <details open={forceOpen || undefined} className="group/t rounded-xl border border-line bg-solid/60">
      <summary className="flex cursor-pointer items-center gap-2 px-3 py-2.5 font-medium">
        <span>{group.icon}</span>
        <span className="flex-1">{group.label}</span>
        <span className="rounded-full bg-soft px-2 py-0.5 text-xs font-bold text-accent">{real.length}</span>
        <span className="text-mute transition group-open/t:rotate-90">›</span>
      </summary>
      <div className="grid gap-3 border-t border-line p-3">
        {courseGroups ? (
          <div className="overflow-hidden rounded-xl border border-line bg-card/50">
            <div className="border-b border-line bg-solid/50 px-3 py-3">
              <div className="grid grid-cols-3 gap-1 rounded-xl border border-line bg-card p-1" role="tablist" aria-label={`${group.label} cycle test folders`}>
                {courseGroups.map(folder => (
                  <button key={folder.cycle} type="button" role="tab" aria-selected={cycle === folder.cycle} onClick={() => setCycle(folder.cycle)}
                    className={`rounded-lg px-2 py-2 text-xs font-bold transition sm:text-sm ${cycle === folder.cycle ? "bg-gradient-to-br from-sky-700 via-blue-600 to-cyan-600 text-white shadow-[0_8px_26px_-10px_rgba(14,165,233,.5)] dark:from-black dark:via-red-950 dark:to-red-700 dark:shadow-[0_8px_26px_-10px_rgba(225,29,72,.5)]" : "text-mute hover:bg-soft hover:text-ink"}`}>
                    <span className="block">{folder.cycle}</span>
                    <span className={`mt-0.5 block text-[10px] font-medium ${cycle === folder.cycle ? "text-white/85" : "text-mute"}`}>{folder.items.length} {folder.items.length === 1 ? "file" : "files"}</span>
                  </button>
                ))}
              </div>
              <p className="mt-2 text-center text-xs text-mute">{currentCycle.cycle === "End Sem" ? "End of semester" : `Cycle Test ${currentCycle.cycle.slice(-1)}`}</p>
            </div>
            <div className="grid gap-4 p-3" role="tabpanel" aria-label={currentCycle.cycle}>
              {currentCycle.items.length ? currentCycle.units.map(unit => (
                <section key={unit.label}>
                  <div className="mb-2 flex items-center gap-2">
                    <h4 className="text-xs font-bold uppercase tracking-widest text-mute">{unit.label}</h4>
                    <span className="text-xs text-mute">{unit.items.length} {unit.items.length === 1 ? "file" : "files"}</span>
                  </div>
                  <Grid items={unit.items} subject={subject} />
                </section>
              )) : (
                <div className="rounded-xl border border-dashed border-line px-4 py-5 text-center text-sm text-mute">
                  No files in {currentCycle.cycle} yet. Upload slides or notes with {currentCycle.cycle} selected.
                </div>
              )}
            </div>
          </div>
        ) : exams.length > 1
          ? exams.map(e => (
              <div key={e.label}>
                <h4 className="mb-1.5 text-xs font-bold uppercase tracking-widest text-mute">{e.label}</h4>
                <Grid items={e.items} subject={subject} />
              </div>
            ))
          : <Grid items={real} subject={subject} />}
      </div>
    </details>
  );
}
