"use client";
import { useState } from "react";
import { ANNOUNCEMENT_TAGS, CAMPUS_GROUPS } from "@/data/announcements";
import { Chips, Empty, fmtDate, href, cx } from "./ui";

const TAGS = ["all", "events", "scholarships", "academic", "class"];
const TAG_LABELS = Object.fromEntries(ANNOUNCEMENT_TAGS.map(type => [type.value, type.label]));
const CAMPUS_TAGS = new Set(CAMPUS_GROUPS.map(group => group.tag));
const TAG_COLOR = { clubs: "text-[var(--clubs)]", events: "text-[var(--events)]", scholarships: "text-[var(--scholarships)]", academic: "text-[var(--academic)]", class: "text-[var(--class)]", sports: "text-[var(--sports)]", fests: "text-violet-600 dark:text-violet-300", "cultural-events": "text-rose-600 dark:text-rose-300", hackathon: "text-amber-600 dark:text-amber-300" };

/* One contact per line; phone numbers and emails become tap-to-call / tap-to-mail links. */
function Contact({ line }) {
  const mail = line.match(/[^\s@]+@[^\s@]+\.[^\s@]+/);
  const tel = line.match(/\+?\d[\d\s-]{7,}\d/);
  const link = mail ? "mailto:" + mail[0] : tel ? "tel:" + tel[0].replace(/[\s-]/g, "") : null;
  return <li>{link ? <a className="font-medium text-accent hover:underline" href={link}>{line}</a> : line}</li>;
}

/* Shared editorial card; the campus-life board uses the compact treatment. */
export function AnnouncementCard({ a, compact = false }) {
  const featured = a.pinned && !compact;
  return (
    <article className={cx(
      "group relative flex h-full flex-col overflow-hidden rounded-2xl border bg-card/80 p-5 backdrop-blur-xl transition duration-300 hover:-translate-y-1 hover:border-cyan-300/50 hover:shadow-[0_20px_50px_-24px_rgba(14,165,233,.65)]",
      featured ? "border-cyan-300/60 bg-gradient-to-br from-sky-500/[0.12] via-card to-blue-500/[0.12] shadow-card ring-1 ring-cyan-300/20 dark:via-card dark:to-red-700/[0.15] dark:ring-red-700/25 md:col-span-2" : a.pinned ? "border-cyan-300/50 bg-gradient-to-br from-cyan-400/[0.07] to-blue-400/[0.09] shadow-card ring-1 ring-cyan-300/15 dark:border-red-800/60 dark:to-red-700/[0.12] dark:ring-red-700/20" : "border-line shadow-sm"
    )}>
      <span aria-hidden className={cx("pointer-events-none absolute -right-10 -top-12 size-36 rounded-full opacity-30 blur-3xl transition duration-300 group-hover:opacity-70", a.pinned ? "bg-blue-300/40 dark:bg-red-700/35" : "bg-cyan-300/30 dark:bg-red-950/40")} />
      {a.pinned && <span aria-hidden className="absolute inset-y-0 left-0 w-1 bg-gradient-to-b from-sky-500 via-cyan-300 to-blue-600 dark:from-red-900 dark:via-red-700 dark:to-rose-500" />}

      <div className="relative flex h-full flex-col">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 text-xs text-mute">
            <span className={cx("rounded-full border border-line bg-solid/50 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider", TAG_COLOR[a.tag] || "text-accent")}>{TAG_LABELS[a.tag] || a.tag}</span>
            <span className="font-medium">{fmtDate(a.date)}</span>
          </div>
          {a.pinned && (
            <span className="inline-flex items-center gap-1 rounded-full border border-cyan-300/35 bg-cyan-400/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-sky-600 dark:border-red-700/40 dark:bg-red-700/15 dark:text-rose-300">
              ✦ {featured ? "Featured" : "Pinned"}
            </span>
          )}
        </div>

        <h3 className={cx("mt-3 font-extrabold leading-snug tracking-tight text-ink", featured ? "text-2xl sm:text-3xl" : compact ? "text-base" : "text-lg")}>{a.title}</h3>
        {a.body && <p className={cx("mt-2 whitespace-pre-line leading-relaxed text-mute", featured && "max-w-3xl")}>{a.body}</p>}

        {(a.eventDate || a.eventTime || a.venue) && (
          <div className="mt-3 flex flex-wrap gap-2 text-xs font-semibold text-ink">
            {(a.eventDate || a.eventTime) && <span className="rounded-lg border border-line bg-solid/45 px-2.5 py-1.5">📅 {[a.eventDate && fmtDate(a.eventDate), a.eventTime].filter(Boolean).join(" · ")}</span>}
            {a.venue && <span className="rounded-lg border border-line bg-solid/45 px-2.5 py-1.5">📍 {a.venue}</span>}
          </div>
        )}
        {CAMPUS_TAGS.has(a.tag) && (
          <section aria-label={`Achievements for ${a.title}`} className="mt-3 rounded-xl border border-amber-300/35 bg-gradient-to-br from-amber-400/10 to-cyan-300/5 px-3 py-2.5">
            <h4 className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-amber-700 dark:text-amber-300"><span aria-hidden>🏆</span> Achievements</h4>
            <p className="mt-1.5 whitespace-pre-line text-xs leading-relaxed text-ink">{String(a.achievements || "").trim() || "No achievements posted yet."}</p>
          </section>
        )}
        {a.contacts && (
          <ul className="mt-3 grid gap-1 rounded-xl border border-line bg-solid/40 px-3 py-2.5 text-xs">
            {a.contacts.split("\n").map(l => l.trim()).filter(Boolean).map((l, k) => <Contact key={k} line={l} />)}
          </ul>
        )}
        {a.link && (
          <div className="mt-auto pt-4">
            <a className="inline-flex items-center gap-2 rounded-xl border border-cyan-300/35 bg-solid/55 px-3.5 py-2 text-sm font-bold text-accent transition group-hover:border-cyan-300/60 group-hover:bg-cyan-400/10" href={href(a.link)} target="_blank" rel="noopener">
              {a.linkLabel || "Open announcement"}<span aria-hidden className="transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5">↗</span>
            </a>
          </div>
        )}
      </div>
    </article>
  );
}

export default function Announcements({ items, q }) {
  const [tag, setTag] = useState("all");
  const list = [...items]
    .filter(a => !CAMPUS_TAGS.has(a.tag))
    .sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || b.date.localeCompare(a.date))
    .filter(a => (tag === "all" || a.tag === tag) && `${a.title} ${a.body} ${a.tag} ${a.contacts || ""} ${a.venue || ""} ${a.achievements || ""}`.toLowerCase().includes(q));
  return (
    <>
      <div className="mb-5 flex flex-wrap items-center gap-3 rounded-2xl border border-white/70 bg-card/65 p-3 shadow-sm backdrop-blur-xl dark:border-sky-200/15">
        <div className="min-w-0 flex-1"><Chips items={TAGS} value={tag} onPick={setTag} /></div>
        <span className="whitespace-nowrap rounded-full bg-soft px-3 py-1.5 text-xs font-bold text-mute">{list.length} {list.length === 1 ? "update" : "updates"}</span>
      </div>
      <div className="grid items-stretch gap-4 md:grid-cols-2">
        {list.length ? list.map((a, i) => <AnnouncementCard key={a.id || i} a={a} />) : <div className="md:col-span-2"><Empty>No announcements found.</Empty></div>}
      </div>
    </>
  );
}
