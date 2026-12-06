"use client";
import { useState, useMemo, useEffect } from "react";
import { Section, Chips, Empty } from "@/components/ui";
import Header from "@/components/Header";
import { ARCHIVE, ARCHIVE_TYPES, ARCHIVE_YEARS, groupByType } from "@/data/archive";
import staticContent from "@/data/content.json";
import { href } from "@/components/ui";

/* Archive page — separate from the live site.
   Old papers, old announcements, old notices, retired data.
   Accessible at /archive (not in the main navigation).

   Reads admin-added archive items from content.json.
   Tries to fetch a fresh copy at runtime so admin-added archives show
   without rebuilding; falls back to the statically imported copy. */
export default function ArchivePage() {
  const [yr, setYr] = useState("all");
  const [type, setType] = useState("all");
  const [liveContent, setLiveContent] = useState(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/content.json")
      .then(async r => { if (!r.ok) throw new Error("failed"); return r.json(); })
      .then(data => { if (!cancelled) setLiveContent(data); })
      .catch(() => {}); // fall back to static import
    return () => { cancelled = true; };
  }, []);

  const content = liveContent || staticContent;

  /* Group admin-added archive items (from content.json) by year into blocks,
     then merge with built-in archive.js blocks. */
  const adminArchives = useMemo(() => (content?.archives || []).map(a => ({
    id: a.id,
    type: a.type,
    title: a.title,
    year: a.year,
    semester: a.semester || "",
    exam: a.exam || "",
    date: a.date,
    url: a.url,
    status: a.status || "archived",
  })), [content]);

  const adminByYear = useMemo(() => {
    const m = new Map();
    for (const a of adminArchives) {
      if (!m.has(a.year)) m.set(a.year, { year: a.year, semester: a.semester, items: [] });
      m.get(a.year).items.push(a);
    }
    return [...m.values()];
  }, [adminArchives]);

  const allArchive = useMemo(() => [...ARCHIVE, ...adminByYear], [adminByYear]);

  const years = useMemo(() => ["all", ...ARCHIVE_YEARS], []);
  const types = useMemo(() => ["all", ...ARCHIVE_TYPES.map(t => t.id)], []);

  const blocks = useMemo(() => {
    return allArchive.filter(b => {
      if (yr !== "all" && b.year !== yr) return false;
      return true;
    }).map(b => {
      const items = type === "all"
        ? b.items
        : b.items.filter(i => {
            let tid = i.type;
            if (tid === "paper") tid = "papers";
            else if (tid === "slides") tid = "slides";
            else if (tid === "announcement") tid = "announcements";
            else if (tid === "notice") tid = "notices";
            else if (tid === "syllabus" || tid === "other") tid = "retired";
            return tid === type;
          });
      return { ...b, items };
    }).filter(b => b.items && b.items.length > 0);
  }, [yr, type, allArchive]);

  const totalItems = blocks.reduce((n, b) => n + b.items.length, 0);
  const totalFiles = blocks.reduce((n, b) => n + b.items.filter(i => i.url).length, 0);

  const statusBadge = s => s === "retired"
    ? "border-slate-300 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
    : "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-900 dark:bg-blue-950/50 dark:text-blue-300";

  const statusLabel = s => s === "retired" ? "Retired" : "Archived";

  const typeIcon = t => {
    const found = ARCHIVE_TYPES.find(x => x.id === t);
    return found ? found.icon : "📁";
  };

  return (
    <div className="min-h-screen bg-solid px-3 pb-8 pt-2 sm:px-4 sm:pt-4">
      <Header active="archive" onOpenTracker={() => {}} />

      <div className="pt-20"></div>
      <div className="mx-auto mb-5 max-w-[1080px] px-1 sm:px-0">
        <div className="border-b border-line pb-5 sm:pb-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">Archive</h1>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-mute">
                Old papers, announcements, notices, slides and retired data — segregated by year and type.
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2 text-sm text-mute">
              <span>{totalItems} item{totalItems === 1 ? "" : "s"} · {totalFiles} file{totalFiles === 1 ? "" : "s"} available</span>
            </div>
          </div>
        </div>
      </div>

      <div className="mx-auto mb-5 grid max-w-[1080px] gap-3">
        <Chips items={years} value={yr} onPick={setYr} />
        <Chips items={types} value={type} onPick={setType} />
      </div>

      <div className="mx-auto max-w-[1080px]">
        {blocks.length === 0 ? (
          <Empty>No archive items match your filters.</Empty>
        ) : (
          <div className="grid gap-4">
            {blocks.map((block, bi) => (
              <section key={bi} className="overflow-hidden rounded-lg border border-line bg-card">
                <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
                  <div>
                    <h2 className="text-base font-semibold text-ink">{block.year}</h2>
                    <p className="mt-0.5 text-xs text-mute">{block.semester || ""}</p>
                  </div>
                  <span className="shrink-0 text-xs font-medium text-mute">{block.items.length} item{block.items.length === 1 ? "" : "s"}</span>
                </div>

                {groupByType(block.items).map((group, gi) => (
                  <div key={gi} className="border-b border-line/70 p-4 last:border-0">
                    <div className="mb-3 flex flex-wrap items-center gap-2">
                      <span className="text-lg">{group.icon}</span>
                      <span className="text-sm font-semibold text-ink">{group.label}</span>
                      <span className={`ml-auto rounded-md border px-2 py-1 text-[10px] font-semibold uppercase tracking-wide ${statusBadge(group.items[0].status)}`}>
                        {statusLabel(group.items[0].status)}
                      </span>
                    </div>
                    <div className="grid gap-2">
                      {group.items.map((item, ii) => (
                        <a
                          key={ii}
                          href={href(item.url)}
                          target="_blank"
                          rel="noopener"
                          className={`group flex min-h-12 flex-wrap items-center gap-x-3 gap-y-1 rounded-md border px-3 py-2.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 sm:flex-nowrap ${
                            item.url
                              ? "border-line bg-transparent hover:border-accent/60 hover:bg-soft/40"
                              : "pointer-events-none border-dashed border-line/70 bg-transparent opacity-60"
                          }`}>
                          <span className="shrink-0 text-lg">{typeIcon(item.type)}</span>
                          <span className="min-w-0 flex-1 basis-[calc(100%_-_2.75rem)] truncate text-sm text-ink sm:basis-auto" title={item.title}>{item.title}</span>
                          <span className="shrink-0 text-xs text-mute">{item.exam || ""}</span>
                          <span className="shrink-0 text-xs text-mute">{item.date}</span>
                          <span className="ml-auto shrink-0 text-sm text-mute sm:ml-0">{item.url ? "↗" : "soon"}</span>
                        </a>
                      ))}
                    </div>
                  </div>
                ))}
              </section>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
