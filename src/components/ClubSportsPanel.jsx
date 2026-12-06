"use client";
import Link from "next/link";
import { useState } from "react";
import { CAMPUS_GROUPS } from "@/data/announcements";
import { AnnouncementCard } from "./Announcements";
import { cx } from "./ui";

/* Small line icons make the five compact tap targets distinct without relying on colour alone. */
function GroupIcon({ tag }) {
  const paths = {
    clubs: <><circle cx="8" cy="8" r="3" /><circle cx="17" cy="9" r="2.5" /><path d="M3 19v-1a5 5 0 0 1 10 0v1M14 14a4 4 0 0 1 7 3v2" /></>,
    sports: <><circle cx="12" cy="12" r="9" /><path d="m9 8 3-2 3 2 1 4-4 3-4-3 1-4ZM12 6V3m4 9 4-1m-4 4 3 5m-7-3-3 4M8 12 4 11" /></>,
    fests: <><path d="M5 4v16M5 5c5-4 9 4 14 0v9c-5 4-9-4-14 0" /><path d="m8 2 .5 2M17 2l.5 2" /></>,
    "cultural-events": <><path d="M9 17V5l10-2v12M9 8l10-2" /><circle cx="6" cy="17" r="3" /><circle cx="16" cy="15" r="3" /></>,
    hackathon: <><path d="m8 7-4 5 4 5M16 7l4 5-4 5M14 4l-4 16" /></>,
  };
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className="size-4" aria-hidden>{paths[tag] || paths.clubs}</svg>;
}

/* Five compact buttons share one detail pane (and one scroll region). They never
   grow into five stacked event feeds. Existing announcement/achievement rendering stays shared. */
export default function ClubSportsPanel({ items, query }) {
  const [activeTag, setActiveTag] = useState("clubs");
  const groups = CAMPUS_GROUPS.map(group => ({
    ...group,
    posts: items
      .filter(a => a.tag === group.tag && `${a.title} ${a.body || ""} ${a.tag} ${a.contacts || ""} ${a.venue || ""} ${a.achievements || ""}`.toLowerCase().includes(query))
      .sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || b.date.localeCompare(a.date)),
  }));
  const selected = groups.find(group => group.tag === activeTag) || null;

  return (
    <aside id="clubs-sports" aria-labelledby="clubs-sports-title"
      className="relative overflow-hidden rounded-3xl border border-white/70 bg-card/75 p-4 shadow-card backdrop-blur-2xl dark:border-sky-200/15 sm:p-5">
      <span aria-hidden className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-sky-500 via-cyan-300 to-blue-600 dark:from-blue-900 dark:via-sky-600 dark:to-cyan-500" />
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-mute">Campus life</p>
          <h2 id="clubs-sports-title" className="mt-1 text-xl font-extrabold text-ink">Clubs, sports & more.</h2>
          <p className="mt-1 text-sm text-mute">Tap an activity to see its updates and achievements.</p>
        </div>
        <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-sky-600 via-blue-500 to-cyan-600 text-xl text-white shadow-sm" aria-hidden>✦</span>
      </div>

      <Link href="/clubs" className="group mt-3 flex items-center justify-between gap-3 rounded-2xl bg-gradient-to-r from-sky-600 via-blue-600 to-cyan-600 px-4 py-2.5 text-white shadow-[0_10px_25px_-12px_rgba(2,132,199,.65)] transition hover:brightness-110 dark:from-blue-900 dark:via-sky-800 dark:to-blue-900">
        <span><span className="block text-sm font-extrabold">Club Space</span><span className="mt-0.5 block text-[11px] font-medium text-sky-100">Official profiles & your favourites</span></span>
        <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-xl bg-white/15 text-lg transition group-hover:translate-x-0.5">↗</span>
      </Link>

      <div className="mt-4 grid grid-cols-5 gap-1.5" role="group" aria-label="Choose a Campus Life section">
        {groups.map(group => {
          const active = group.tag === activeTag;
          return (
            <button key={group.tag} type="button" id={`campus-block-${group.tag}`}
              data-campus-group={group.tag}
              aria-expanded={active} aria-controls="campus-details"
              aria-label={`${active ? "Hide" : "Show"} ${group.title} updates and achievements`}
              onClick={() => setActiveTag(current => current === group.tag ? "" : group.tag)}
              className={cx("flex min-h-[62px] min-w-0 flex-col items-center justify-center gap-1 rounded-xl border px-1 py-2 text-center transition",
                active ? "border-sky-400/65 bg-gradient-to-b from-sky-400/20 to-cyan-300/10 text-accent shadow-sm" : "border-line bg-card/70 text-ink hover:border-sky-300/60 hover:bg-soft")}>
              <span className={cx("grid size-6 shrink-0 place-items-center rounded-md text-white", group.color)}><GroupIcon tag={group.tag} /></span>
              <span className="block min-w-0 max-w-full text-[10px] font-bold leading-[1.15] sm:text-[11px]">{group.title}</span>
            </button>
          );
        })}
      </div>

      <section id="campus-details" aria-labelledby={selected ? `campus-block-${selected.tag}` : "campus-details-title"} className="mt-3 rounded-2xl border border-line/70 bg-solid/40 p-3">
        {selected ? (
          <>
            <div className="mb-2.5 flex items-center gap-2">
              <h3 id="campus-details-title" className="text-sm font-extrabold text-ink">{selected.title}</h3>
              <span className="ml-auto whitespace-nowrap rounded-full bg-soft px-2 py-0.5 text-xs font-semibold text-mute">{selected.posts.length} {selected.posts.length === 1 ? "update" : "updates"}</span>
            </div>
            {selected.posts.length ? (
              <div className="grid max-h-[340px] gap-3 overflow-y-auto pr-1">
                {selected.posts.map((a, i) => <AnnouncementCard key={a.id || i} a={a} compact />)}
              </div>
            ) : (
              <p className="rounded-xl border border-dashed border-line/80 bg-card/40 px-3 py-3 text-center text-xs leading-relaxed text-mute">{query ? `No matching ${selected.title.toLowerCase()} updates or achievements.` : selected.empty}</p>
            )}
          </>
        ) : (
          <p id="campus-details-title" className="px-2 py-2 text-center text-xs leading-relaxed text-mute">Choose a small block above to open its events, announcements and achievements here.</p>
        )}
      </section>
    </aside>
  );
}
