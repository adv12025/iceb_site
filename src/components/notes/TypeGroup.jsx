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
      <div className="flex min-h-12 items-center gap-2 border-b border-line px-4 py-3 text-sm text-mute last:border-b-0">
        <span>{group.icon}</span><span className="flex-1">{group.label}</span><span className="text-sm">soon</span>
      </div>
    );
  }

  const exams = group.kind === "pyq" ? groupByExam(real) : [];
  const courseGroups = group.kind === "slides" || group.kind === "notes" ? groupByCourseMaterial(real) : null;
  const currentCycle = courseGroups?.find(c => c.cycle === cycle) || courseGroups?.[0];
/* CT1, CT2, and End Sem remain separately selectable at all times. */
  return (
    <details open={forceOpen || undefined} className="group/t border-b border-line last:border-b-0">
      <summary className="flex min-h-12 cursor-pointer items-center gap-2 px-4 py-3 text-sm font-medium text-ink transition-colors hover:bg-soft/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/60">
        <span>{group.icon}</span>
        <span className="flex-1">{group.label}</span>
        <span className="inline-flex min-h-6 items-center rounded-md border border-line/70 bg-solid px-2 py-0.5 text-xs font-semibold text-mute">{real.length}</span>
        <span className="text-mute transition-transform group-open/t:rotate-90">›</span>
      </summary>
      <div className="grid gap-4 border-t border-line/70 px-3 py-4 sm:px-4">
        {courseGroups ? (
          <div className="min-w-0">
            <div className="pb-1">
              <div className="grid grid-cols-3 gap-2" role="tablist" aria-label={`${group.label} cycle test folders`}>
                {courseGroups.map(folder => (
                  <button key={folder.cycle} type="button" role="tab" aria-selected={cycle === folder.cycle} onClick={() => setCycle(folder.cycle)}
                    className={`min-h-14 rounded-md border px-2 py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 sm:text-sm ${cycle === folder.cycle ? "border-accent/50 bg-blue-50 text-blue-800 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-100" : "border-transparent text-mute hover:border-line hover:bg-soft/60 hover:text-ink"}`}>
                    <span className="block">{folder.cycle}</span>
                    <span className={`mt-0.5 block text-[10px] font-medium ${cycle === folder.cycle ? "text-blue-700 dark:text-sky-300" : "text-mute"}`}>{folder.items.length} {folder.items.length === 1 ? "file" : "files"}</span>
                  </button>
                ))}
              </div>
              <p className="mt-2 text-center text-xs text-mute">{currentCycle.cycle === "End Sem" ? "End of semester" : `Cycle Test ${currentCycle.cycle.slice(-1)}`}</p>
            </div>
            <div className="grid gap-4 pt-4" role="tabpanel" aria-label={currentCycle.cycle}>
              {currentCycle.items.length ? currentCycle.units.map(unit => (
                <section key={unit.label} className="border-t border-line/60 pt-4 first:border-t-0 first:pt-0">
                  <div className="mb-2 flex items-center gap-2">
                    <h4 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-mute">{unit.label}</h4>
                    <span className="text-xs text-mute">{unit.items.length} {unit.items.length === 1 ? "file" : "files"}</span>
                  </div>
                  <Grid items={unit.items} subject={subject} />
                </section>
              )) : (
                <div className="rounded-md border border-dashed border-line px-4 py-5 text-center text-sm text-mute">
                  No files in {currentCycle.cycle} yet. Upload slides or notes with {currentCycle.cycle} selected.
                </div>
              )}
            </div>
          </div>
        ) : exams.length > 1
          ? exams.map(e => (
              <div key={e.label} className="border-t border-line/60 pt-4 first:border-t-0 first:pt-0">
                <h4 className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-mute">{e.label}</h4>
                <Grid items={e.items} subject={subject} />
              </div>
            ))
          : <Grid items={real} subject={subject} />}
      </div>
    </details>
  );
}
