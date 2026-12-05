"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { CLUB_SOURCE } from "@/data/clubs";
import { CLUB_PROFILES, CLUB_PROFILE_REVIEW_DATE } from "@/data/club-profiles";
import { useAuth } from "@/lib/auth/AuthContext";
import { AnnouncementCard } from "@/components/Announcements";
import { cx } from "@/components/ui";
import ClubPinButton from "./ClubPinButton";

const capitalize = value => value.charAt(0).toUpperCase() + value.slice(1);
const SOURCE_BADGES = {
  profile: "Source: NITT & NITT-linked club profiles",
  history: "Source: dated NITT council reports",
  listing: "Official advisor list · no dedicated profile found",
};
const localToday = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
};

export default function ClubDetailsModal({ club, announcements, pins, onClose }) {
  const { dialog: authDialog } = useAuth();
  const [tab, setTab] = useState("announcements");
  const [copyStatus, setCopyStatus] = useState("");

  useEffect(() => {
    setTab("announcements");
    setCopyStatus("");
  }, [club?.id]);

  useEffect(() => {
    if (!club) return;
    const previousOverflow = document.body.style.overflow;
    const onKey = event => {
      if (event.key === "Escape" && !authDialog) onClose();
    };
    document.body.style.overflow = "hidden";
    addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      removeEventListener("keydown", onKey);
    };
  }, [club, authDialog, onClose]);

  const clubUpdates = useMemo(() => announcements
    .filter(item => item.clubId === club?.id)
    .sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || String(b.date || "").localeCompare(String(a.date || ""))), [announcements, club?.id]);
  const upcoming = useMemo(() => {
    const today = localToday();
    return clubUpdates
      .filter(item => /^\d{4}-\d{2}-\d{2}$/.test(item.eventDate || "") && item.eventDate >= today)
      .sort((a, b) => a.eventDate.localeCompare(b.eventDate) || String(a.eventTime || "").localeCompare(String(b.eventTime || "")));
  }, [clubUpdates]);

  if (!club) return null;

  async function copyLink() {
    const url = new URL(window.location.href);
    url.hash = club.id;
    let copied = false;
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard API unavailable");
      await navigator.clipboard.writeText(url.href);
      copied = true;
    } catch {
      const box = document.createElement("textarea");
      box.value = url.href;
      box.setAttribute("readonly", "");
      box.style.position = "fixed";
      box.style.opacity = "0";
      document.body.appendChild(box);
      box.select();
      try { copied = document.execCommand("copy"); } catch { copied = false; }
      box.remove();
    }
    setCopyStatus(copied ? "Club link copied." : "Could not copy automatically. Copy the link from your browser address bar.");
  }

  const list = tab === "announcements" ? clubUpdates : upcoming;
  const labelledBy = `club-${club.id}-title`;
  const profile = CLUB_PROFILES[club.id];

  return (
    <div className="fixed inset-0 z-40 overflow-y-auto bg-black/55 p-3 backdrop-blur-sm sm:p-5" onMouseDown={event => event.target === event.currentTarget && onClose()}>
      <section role="dialog" aria-modal="true" aria-labelledby={labelledBy} aria-describedby={`club-${club.id}-source`} className="mx-auto my-3 w-full max-w-4xl rounded-3xl border border-line bg-solid shadow-card sm:my-6">
        <header className="sticky top-0 z-10 rounded-t-3xl border-b border-line bg-solid/95 p-4 backdrop-blur-xl sm:px-6">
          <div className="flex flex-wrap items-start gap-3">
            <div className="min-w-0 flex-1">
              <button type="button" onClick={onClose} className="mb-3 rounded-lg border border-line bg-solid px-3 py-1.5 text-sm font-semibold text-accent hover:bg-soft">← Back to directory</button>
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-[var(--clubs)]">{capitalize(club.category)} club</p>
              <h2 id={labelledBy} className="mt-1 text-2xl font-extrabold text-ink sm:text-3xl">{club.name}</h2>
            </div>
            <ClubPinButton club={club} pins={pins} />
            <button type="button" onClick={onClose} aria-label={`Close ${club.name} details`} className="grid size-10 place-items-center rounded-xl border border-line bg-solid text-lg text-ink hover:bg-soft">✕</button>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button type="button" onClick={copyLink} className="rounded-lg border border-line bg-solid px-3 py-1.5 text-sm font-semibold text-accent hover:bg-soft">Copy club link</button>
            <Link href="/" className="rounded-lg border border-line bg-solid px-3 py-1.5 text-sm font-semibold text-accent hover:bg-soft">Back to hub</Link>
          </div>
          {copyStatus && <p className="mt-2 text-xs text-mute" role="status">{copyStatus}</p>}
          {pins.loadError && (
            <div role="alert" className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-500 dark:text-rose-300">
              <span className="min-w-0 flex-1">{pins.loadError}</span>
              <button type="button" onClick={pins.retryLoad} className="rounded-lg border border-rose-500/35 bg-solid px-2.5 py-1 font-bold">Retry loading pins</button>
            </div>
          )}
          {pins.saveError && (
            <div role="alert" className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-500 dark:text-rose-300">
              <span className="min-w-0 flex-1">{pins.saveError.message} The optimistic change was rolled back.</span>
              <button type="button" onClick={pins.retrySave} className="rounded-lg border border-rose-500/35 bg-solid px-2.5 py-1 font-bold">Retry save</button>
            </div>
          )}
        </header>

        <div className="grid gap-6 p-4 sm:p-6">
          <section aria-labelledby={`club-${club.id}-about`} className="relative overflow-hidden rounded-3xl border border-sky-300/35 bg-gradient-to-br from-sky-500/10 via-card to-cyan-300/10 p-5 dark:border-sky-300/15 dark:from-blue-950/35 dark:to-cyan-950/20">
            <div aria-hidden className="pointer-events-none absolute -right-10 -top-14 size-40 rotate-12 rounded-[2rem] border border-white/40 bg-gradient-to-br from-sky-200/20 to-cyan-100/5" />
            <div className="relative">
              <p className="text-[11px] font-bold uppercase tracking-[0.17em] text-accent">About the club</p>
              <h3 id={`club-${club.id}-about`} className="mt-2 max-w-2xl text-xl font-extrabold leading-snug text-ink">{profile.summary}</h3>
              <p className="mt-3 max-w-3xl text-sm leading-relaxed text-mute">{profile.description || "The official advisor document confirms this club, but no dedicated public NITT profile was found during the December 2026 website review. No purpose or activities have been inferred."}</p>
              {profile.tags.length > 0 && <div className="mt-4 flex flex-wrap gap-2">{profile.tags.map(tag => <span key={tag} className="rounded-lg border border-sky-300/35 bg-sky-400/10 px-2.5 py-1 text-xs font-semibold text-sky-700 dark:text-sky-300">{tag}</span>)}</div>}
              <div className="mt-4 flex flex-wrap gap-2">
                {profile.links.map(link => <a key={`${link.label}-${link.url}`} href={link.url} target="_blank" rel="noopener noreferrer" className="rounded-xl border border-sky-300/35 bg-solid/80 px-3.5 py-2 text-sm font-bold text-accent shadow-sm transition hover:border-accent hover:bg-soft">{link.label} <span aria-hidden>↗</span></a>)}
              </div>
              <p className="mt-4 rounded-xl border border-sky-300/25 bg-sky-400/[0.06] px-3 py-2 text-xs leading-relaxed text-mute">{SOURCE_BADGES[profile.sourceStatus]}. Reviewed {CLUB_PROFILE_REVIEW_DATE}; historical reports are identified so they are not mistaken for current events.</p>
            </div>
          </section>

          <section aria-labelledby={`club-${club.id}-advisors`} className="rounded-2xl border border-line bg-card p-4 sm:p-5">
            <h3 id={`club-${club.id}-advisors`} className="text-lg font-bold text-ink">Faculty advisors ({club.advisors.length})</h3>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {club.advisors.map((advisor, index) => (
                <address key={`${advisor.email}-${index}`} className="rounded-xl border border-line bg-solid p-4 not-italic">
                  <h4 className="font-bold text-ink">{advisor.name}</h4>
                  <p className="mt-1 text-sm text-mute"><span className="font-semibold text-ink">Department:</span> {advisor.department}</p>
                  <dl className="mt-3 grid gap-2 text-sm">
                    <div><dt className="inline font-semibold text-ink">Email: </dt><dd className="inline break-all"><a className="text-accent hover:underline" href={`mailto:${advisor.email}`}>{advisor.email}</a></dd></div>
                    <div><dt className="inline font-semibold text-ink">Phone: </dt><dd className="inline"><a className="text-accent hover:underline" href={`tel:${advisor.phone}`}>{advisor.phone}</a></dd></div>
                  </dl>
                </address>
              ))}
            </div>
            <div id={`club-${club.id}-source`} className="mt-4 rounded-xl border border-sky-400/25 bg-sky-400/[0.07] p-3 text-xs leading-relaxed text-mute">
              <p><span className="font-bold text-ink">Official advisor source:</span> {CLUB_SOURCE.title}</p>
              <p>{CLUB_SOURCE.authority} · Notice dated {CLUB_SOURCE.date} · PDF checked {CLUB_SOURCE.checkedOn}</p>
              <a href={CLUB_SOURCE.url} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block font-bold text-accent hover:underline">Read the official advisor notice <span aria-hidden>↗</span></a>
              <p className="mt-2">Contacts may change after this published notice. Please verify with the institute if a contact does not respond.</p>
            </div>
          </section>

          <section aria-labelledby={`club-${club.id}-updates`}>
            <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
              <div>
                <h3 id={`club-${club.id}-updates`} className="text-lg font-bold text-ink">Club updates</h3>
                <p className="text-xs text-mute">Only announcements explicitly linked to {club.name} appear here.</p>
              </div>
            </div>
            <div className="mb-4 flex rounded-xl border border-line bg-card p-1" role="tablist" aria-label={`${club.name} updates`}>
              {[["announcements", `Announcements (${clubUpdates.length})`], ["events", `Upcoming events (${upcoming.length})`]].map(([id, label]) => (
                <button key={id} id={`club-${club.id}-tab-${id}`} type="button" role="tab" aria-selected={tab === id} aria-controls={`club-${club.id}-panel-${id}`} onClick={() => setTab(id)} className={cx("flex-1 rounded-lg px-3 py-2.5 text-sm font-semibold transition", tab === id ? "bg-soft text-accent" : "text-mute hover:bg-soft hover:text-ink")}>{label}</button>
              ))}
            </div>
            <div id={`club-${club.id}-panel-${tab}`} role="tabpanel" aria-labelledby={`club-${club.id}-tab-${tab}`}>
              {list.length ? (
                <div className="grid gap-3">{list.map((item, index) => <AnnouncementCard key={`${item.id || item.title}-${item.date}-${index}`} a={item} compact />)}</div>
              ) : (
                <div className="rounded-2xl border border-dashed border-line bg-card p-6 text-center text-sm text-mute">
                  {tab === "announcements" ? `No announcements have been linked to ${club.name} yet.` : `No upcoming events have been linked to ${club.name}.`}
                </div>
              )}
            </div>
          </section>
        </div>
      </section>
    </div>
  );
}
