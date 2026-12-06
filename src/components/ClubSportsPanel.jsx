"use client";
import Link from "next/link";
import { useState } from "react";
import { CAMPUS_GROUPS } from "@/data/announcements";
import { AnnouncementCard } from "./Announcements";
import { cx } from "./ui";

/* Minimal campus-life switcher: five text buttons, one shared scrollable list,
   and no nested banner/card effects. All announcements keep their content. */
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
    <aside id="clubs-sports" aria-labelledby="clubs-sports-title" className="rounded-xl border border-line bg-card p-4">
      <div className="flex items-center justify-between gap-3">
        <h2 id="clubs-sports-title" className="text-base font-bold text-ink">Campus life</h2>
        <Link href="/clubs" className="text-xs font-semibold text-accent hover:underline">Club Space <span aria-hidden>↗</span></Link>
      </div>

      <div className="mt-4 grid grid-cols-5 gap-1" role="group" aria-label="Choose a Campus Life section">
        {groups.map(group => {
          const active = group.tag === activeTag;
          return (
            <button key={group.tag} type="button" id={`campus-block-${group.tag}`}
              data-campus-group={group.tag} aria-expanded={active} aria-controls="campus-details"
              aria-label={`${active ? "Hide" : "Show"} ${group.title} updates and achievements`}
              onClick={() => setActiveTag(current => current === group.tag ? "" : group.tag)}
              className={cx("min-h-11 min-w-0 rounded-lg border px-1 py-2 text-center text-[10px] font-semibold leading-tight transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:text-[11px]",
                active ? "border-accent/40 bg-soft text-accent" : "border-transparent text-mute hover:border-line hover:bg-soft hover:text-ink")}>
              {group.title}
            </button>
          );
        })}
      </div>

      <section id="campus-details" aria-labelledby={selected ? `campus-block-${selected.tag}` : "campus-details-title"} className="mt-4 border-t border-line pt-3">
        {selected ? (
          <>
            <div className="mb-1 flex items-center gap-2 px-1">
              <h3 id="campus-details-title" className="text-sm font-semibold text-ink">{selected.title}</h3>
              <span className="ml-auto whitespace-nowrap text-xs text-mute">{selected.posts.length} {selected.posts.length === 1 ? "update" : "updates"}</span>
            </div>
            {selected.posts.length ? (
              <div className="grid max-h-[340px] gap-0 overflow-y-auto pr-1">
                {selected.posts.map((a, i) => <AnnouncementCard key={a.id || i} a={a} compact minimal />)}
              </div>
            ) : (
              <p className="px-1 py-3 text-xs leading-relaxed text-mute">{query ? `No matching ${selected.title.toLowerCase()} updates or achievements.` : selected.empty}</p>
            )}
          </>
        ) : (
          <p id="campus-details-title" className="px-1 py-2 text-xs leading-relaxed text-mute">Choose an activity above to see its updates and achievements.</p>
        )}
      </section>
    </aside>
  );
}
