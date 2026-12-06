import { Empty, href, cx } from "./ui";

export default function Links({ links, q }) {
  const groups = {};
  links.filter(l => `${l.name} ${l.desc} ${l.group}`.toLowerCase().includes(q)).forEach(l => (groups[l.group] ??= []).push(l));
  const entries = Object.entries(groups);
  if (!entries.length) return <Empty>No links found.</Empty>;
  return entries.map(([g, ls]) => (
    <div key={g} className="mb-8 last:mb-0">
      <h3 className="mb-1 border-b border-line pb-2 text-xs font-semibold uppercase tracking-[0.16em] text-mute">{g}</h3>
      <div className="grid gap-x-6 sm:grid-cols-2 lg:grid-cols-3">
        {ls.map((l, i) => (
          <a key={l.id || i} href={href(l.url)} target="_blank" rel="noopener"
            className={cx("group flex min-h-[4.5rem] items-center gap-3 border-b border-line py-3 pr-2 transition-colors hover:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50", !l.url && "pointer-events-none border-dashed opacity-60")}>
            <span className="grid size-10 shrink-0 place-items-center rounded-lg border border-line/70 bg-soft text-xl">{l.icon}</span>
            <span className="min-w-0"><b className="block text-sm font-semibold text-ink transition-colors group-hover:text-accent">{l.name}</b><small className="mt-0.5 block truncate text-mute">{l.url ? l.desc : "link coming soon"}</small></span>
          </a>
        ))}
      </div>
    </div>
  ));
}
