import Link from "next/link";
import { AnnouncementCard } from "./Announcements";
import { cx } from "./ui";

const GROUPS = [
  { tag: "clubs", title: "Clubs", empty: "No club updates yet.", color: "bg-[var(--clubs)]" },
  { tag: "sports", title: "Sports", empty: "No sports updates yet.", color: "bg-[var(--sports)]" },
];

/* Dedicated campus-life board beside the hero. All matching posts remain accessible
   in a desktop scroll region; mobile naturally expands below the hero. */
export default function ClubSportsPanel({ items, query }) {
  return (
    <aside id="clubs-sports" aria-labelledby="clubs-sports-title"
      className="relative overflow-hidden rounded-3xl border border-white/70 bg-card/75 p-4 shadow-card backdrop-blur-2xl dark:border-sky-200/15 sm:p-5">
      <span aria-hidden className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-sky-500 via-cyan-300 to-blue-600 dark:from-red-900 dark:via-red-700 dark:to-rose-500" />
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-mute">Campus life</p>
          <h2 id="clubs-sports-title" className="mt-1 text-xl font-extrabold text-ink">Clubs & Sports</h2>
          <p className="mt-1 text-sm text-mute">A separate space for activities beyond classes.</p>
        </div>
        <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-sky-600 via-blue-500 to-blue-700 dark:from-blue-950 dark:via-blue-800 dark:to-sky-600 text-xl text-white shadow-sm" aria-hidden>✦</span>
      </div>

      <Link href="/clubs" className="group mt-4 flex items-center justify-between gap-3 rounded-2xl bg-gradient-to-r from-sky-600 via-blue-600 to-cyan-600 px-4 py-3 text-white shadow-[0_10px_25px_-12px_rgba(2,132,199,.65)] transition hover:brightness-110 dark:from-blue-900 dark:via-sky-800 dark:to-blue-900">
        <span><span className="block text-sm font-extrabold">Club Space</span><span className="mt-0.5 block text-[11px] font-medium text-sky-100">Official profiles & your favourites</span></span>
        <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-xl bg-white/15 text-lg transition group-hover:translate-x-0.5">↗</span>
      </Link>

      <div className="mt-4 grid gap-5 lg:max-h-[calc(100vh-11rem)] lg:overflow-y-auto lg:pr-1">
        {GROUPS.map(group => {
          const posts = items
            .filter(a => a.tag === group.tag && `${a.title} ${a.body} ${a.tag} ${a.contacts || ""} ${a.venue || ""}`.toLowerCase().includes(query))
            .sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || b.date.localeCompare(a.date));
          return (
            <section key={group.tag} aria-labelledby={`${group.tag}-title`}>
              <div className="mb-2.5 flex items-center gap-2 px-1">
                <span className={cx("size-2 rounded-full", group.color)} aria-hidden />
                <h3 id={`${group.tag}-title`} className="text-sm font-bold text-ink">{group.title}</h3>
                <span className="ml-auto rounded-full bg-soft px-2 py-0.5 text-xs font-semibold text-mute">{posts.length}</span>
              </div>
              {posts.length ? (
                <div className="grid gap-3">
                  {posts.map((a, i) => <AnnouncementCard key={a.id || i} a={a} compact />)}
                </div>
              ) : (
                <div className="rounded-2xl border border-dashed border-line bg-solid/45 px-4 py-6 text-center text-sm text-mute">
                  {query ? `No matching ${group.title.toLowerCase()} updates.` : group.empty}
                </div>
              )}
            </section>
          );
        })}
      </div>
    </aside>
  );
}
