"use client";
import { useState } from "react";
import { ANNOUNCEMENT_TAGS, CAMPUS_GROUPS } from "@/data/announcements";
import { Chips, Empty, fmtDate, href, cx } from "./ui";

const TAGS = ["all", "events", "scholarships", "academic", "class"];
const TAG_LABELS = Object.fromEntries(ANNOUNCEMENT_TAGS.map(type => [type.value, type.label]));
const CAMPUS_TAGS = new Set(CAMPUS_GROUPS.map(group => group.tag));
const TAG_COLOR = { clubs: "text-[var(--clubs)]", events: "text-[var(--events)]", scholarships: "text-[var(--scholarships)]", academic: "text-[var(--academic)]", class: "text-[var(--class)]", sports: "text-[var(--sports)]", fests: "text-[var(--clubs)]", "cultural-events": "text-[var(--events)]", hackathon: "text-[var(--academic)]" };

/* One contact per line; phone numbers and emails become tap-to-call / tap-to-mail links. */
function Contact({ line }) {
  const mail = line.match(/[^\s@]+@[^\s@]+\.[^\s@]+/);
  const tel = line.match(/\+?\d[\d\s-]{7,}\d/);
  const link = mail ? "mailto:" + mail[0] : tel ? "tel:" + tel[0].replace(/[\s-]/g, "") : null;
  return <li>{link ? <a className="font-medium text-accent hover:underline" href={link}>{line}</a> : line}</li>;
}

/* Shared editorial card; the campus-life board uses the compact treatment. */
export function AnnouncementCard({ a, compact = false, minimal = false }) {
  const featured = a.pinned && !compact;
  return (
    <article className={cx(
      "relative flex h-full flex-col",
      !minimal && "rounded-xl border bg-card p-5",
      featured ? "border-accent/50 bg-soft/40 md:col-span-2" : a.pinned && !minimal ? "border-accent/40 bg-soft/30" : !minimal && !featured && !a.pinned && "border-line",
      minimal && "border-b border-line/70 py-3 text-sm last:border-b-0"
    )}>
      <div className="flex h-full flex-col">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 text-xs text-mute">
            {!minimal && <span className={cx("rounded-md border border-line bg-solid px-2 py-1 text-[10px] font-semibold uppercase tracking-wide", TAG_COLOR[a.tag] || "text-accent")}>{TAG_LABELS[a.tag] || a.tag}</span>}
            <span className="font-medium">{fmtDate(a.date)}</span>
          </div>
          {a.pinned && (
            <span className="inline-flex items-center rounded-md border border-accent/30 bg-soft px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-accent">
              {featured ? "Featured" : "Pinned"}
            </span>
          )}
        </div>

        <h3 className={cx("mt-3 font-semibold leading-snug tracking-tight text-ink", featured ? "text-xl sm:text-2xl" : compact ? "text-base" : "text-lg")}>{a.title}</h3>
        {a.body && <p className={cx("mt-2 whitespace-pre-line leading-relaxed text-mute", featured && "max-w-3xl")}>{a.body}</p>}

        {(a.eventDate || a.eventTime || a.venue) && (
          <div className={cx("mt-3 flex flex-wrap gap-2 text-xs", minimal ? "text-mute" : "font-medium text-ink")}>
            {(a.eventDate || a.eventTime) && <span className={cx(minimal ? "pr-2" : "rounded-md border border-line bg-solid px-2.5 py-1.5")}>{[a.eventDate && fmtDate(a.eventDate), a.eventTime].filter(Boolean).join(" · ")}</span>}
            {a.venue && <span className={cx(minimal ? "pr-2" : "rounded-md border border-line bg-solid px-2.5 py-1.5")}>{a.venue}</span>}
          </div>
        )}
        {CAMPUS_TAGS.has(a.tag) && (
          <section aria-label={`Achievements for ${a.title}`} className={cx("mt-3 border-l-2 border-amber-400/70 pl-3", !minimal && "py-1")}>
            <h4 className={cx("font-semibold uppercase tracking-wide", minimal ? "text-[10px] text-mute" : "text-[11px] text-amber-800 dark:text-amber-200")}>Achievements</h4>
            <p className="mt-1.5 whitespace-pre-line text-xs leading-relaxed text-ink">{String(a.achievements || "").trim() || "No achievements posted yet."}</p>
          </section>
        )}
        {a.contacts && (
          <ul className={cx("mt-3 grid gap-1 border-t border-line/70 text-xs", minimal ? "pt-2" : "pt-3")}>
            {a.contacts.split("\n").map(l => l.trim()).filter(Boolean).map((l, k) => <Contact key={k} line={l} />)}
          </ul>
        )}
        {a.link && (
          <div className="mt-auto pt-4">
            <a className="inline-flex items-center gap-2 text-sm font-semibold text-accent hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent" href={href(a.link)} target="_blank" rel="noopener">
              {a.linkLabel || "Open announcement"}<span aria-hidden>↗</span>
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
      <div className="mb-5 flex flex-wrap items-center gap-3 rounded-xl border border-line bg-card p-3">
        <div className="min-w-0 flex-1"><Chips items={TAGS} value={tag} onPick={setTag} /></div>
        <span className="whitespace-nowrap rounded-md border border-line bg-bg px-2.5 py-1 text-xs font-medium text-mute">{list.length} {list.length === 1 ? "update" : "updates"}</span>
      </div>
      <div className="grid items-stretch gap-4 md:grid-cols-2">
        {list.length ? list.map((a, i) => <AnnouncementCard key={a.id || i} a={a} />) : <div className="md:col-span-2"><Empty>No announcements found.</Empty></div>}
      </div>
    </>
  );
}
