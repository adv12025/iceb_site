import TypeGroup from "./TypeGroup";
import { groupByKind } from "./kinds";

/* One dropdown per subject. Inside it: one dropdown per kind (slides / notes / PYQs ...). */
export default function SubjectCard({ subject, semester, items, forceOpen, showSemester }) {
  const has = g => g.items.some(i => i.url);
  const groups = groupByKind(items).sort((a, b) => has(b) - has(a));   // kinds with files first, empty "soon" ones last
  const total = items.filter(i => i.url).length;
  return (
    <details open={forceOpen || undefined} className="group overflow-hidden rounded-lg border border-line bg-card">
      <summary className="flex min-h-16 cursor-pointer items-center gap-3 px-4 py-3 transition-colors hover:bg-soft/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/60">
        <span className="min-w-0 flex-1">
          <b className="block font-semibold text-ink">{subject.name}</b>
          <small className="mt-0.5 block text-mute">{subject.code}{showSemester && " · " + semester}</small>
        </span>
        <span className="hidden flex-wrap justify-end gap-1.5 sm:flex">
          {groups.filter(has).map(g => (
            <span key={g.kind} title={g.label} className="inline-flex min-h-6 items-center gap-1 rounded-md border border-line/70 bg-solid px-2 py-0.5 text-xs font-medium text-mute">
              {g.icon} {g.items.filter(i => i.url).length}
            </span>
          ))}
          {!total && <span className="text-xs text-mute">nothing yet</span>}
        </span>
        <span className="text-mute transition-transform group-open:rotate-90">›</span>
      </summary>
      <div className="border-t border-line">
        {groups.map(g => <TypeGroup key={g.kind} group={g} subject={subject.name} forceOpen={forceOpen} />)}
      </div>
    </details>
  );
}
