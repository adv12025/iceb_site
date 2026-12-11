"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ANNOUNCEMENTS } from "@/data/announcements";
import { CLUB_CATEGORIES, CLUBS, CLUB_SOURCE, clubById } from "@/data/clubs";
import { CLUB_PROFILES, CLUB_PROFILE_REVIEW_DATE } from "@/data/club-profiles";
import { LINKS } from "@/data/links";
import { NOTES } from "@/data/notes";
import { SCHEDULE_CHANGES, TIMETABLE } from "@/data/timetable";
import { useAuth } from "@/lib/auth/AuthContext";
import { buildData, loadSheet } from "@/lib/content";
import useClubPins from "@/lib/useClubPins";
import Background from "@/components/Background";
import Footer from "@/components/Footer";
import Header from "@/components/Header";
import { cx, Empty, href } from "@/components/ui";
import ClubDetailsModal from "./ClubDetailsModal";
import ClubPinButton from "./ClubPinButton";
import FavouritesShelf from "./FavouritesShelf";
import { ClubMark } from "./ClubVisuals";
import { useLiveContent } from "@/lib/useLiveContent";

const BASE = { announcements: ANNOUNCEMENTS, notes: NOTES, links: LINKS, changes: SCHEDULE_CHANGES, timetable: TIMETABLE };
const ADVISOR_COUNT = CLUBS.reduce((total, club) => total + club.advisors.length, 0);
const capitalize = value => value.charAt(0).toUpperCase() + value.slice(1);
const hashClubId = () => {
  if (typeof window === "undefined" || !window.location.hash) return "";
  try { return decodeURIComponent(window.location.hash.slice(1)); } catch { return ""; }
};

export default function ClubDirectory({ content }) {
  const { status } = useAuth();
  const pins = useClubPins();
  const liveContent = useLiveContent(content);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [selectedId, setSelectedId] = useState("");
  const [sheet, setSheet] = useState(null);
  const openedFromDirectory = useRef(false);
  const returnFocus = useRef(null);

  useEffect(() => {
    let alive = true;
    loadSheet(BASE).then(value => { if (alive) setSheet(value); });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    const syncHash = () => {
      const id = hashClubId();
      const club = id ? clubById(id) : null;
      setSelectedId(club?.id || "");
      if (!club) openedFromDirectory.current = false;
    };
    syncHash();
    addEventListener("hashchange", syncHash);
    addEventListener("popstate", syncHash);
    return () => {
      removeEventListener("hashchange", syncHash);
      removeEventListener("popstate", syncHash);
    };
  }, []);

  const announcements = useMemo(() => buildData(BASE, liveContent, sheet).announcements, [liveContent, sheet]);
  const selectedClub = selectedId ? clubById(selectedId) : null;

  const openClub = club => {
    returnFocus.current = document.activeElement;
    const url = `${window.location.pathname}${window.location.search}#${encodeURIComponent(club.id)}`;
    window.history.pushState(null, "", url);
    openedFromDirectory.current = true;
    setSelectedId(club.id);
  };

  const closeClub = useCallback(() => {
    if (!selectedId) return;
    const closingId = selectedId;
    setSelectedId("");
    if (hashClubId() === closingId) {
      if (openedFromDirectory.current) {
        openedFromDirectory.current = false;
        window.history.back();
      } else {
        window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}`);
      }
    }
    const target = returnFocus.current;
    returnFocus.current = null;
    setTimeout(() => { if (target?.isConnected) target.focus(); }, 0);
  }, [selectedId]);

  const visibleClubs = useMemo(() => {
    const q = query.trim().toLowerCase();
    return CLUBS.filter(club => {
      if (category !== "all" && club.category !== category) return false;
      if (!q) return true;
      const advisors = club.advisors.flatMap(advisor => [advisor.name, advisor.department, advisor.email, advisor.phone]).join(" ");
      const profile = CLUB_PROFILES[club.id];
      const activities = `${profile.summary} ${profile.description || ""} ${profile.tags.join(" ")}`;
      return `${club.name} ${club.category} ${advisors} ${activities}`.toLowerCase().includes(q);
    }).sort((a, b) => a.name.localeCompare(b.name));
  }, [query, category]);

  const goHub = hash => window.location.assign(`${href("/")}${hash || ""}`);

  return (
    <>
      <Background />
      <Header active="clubs" hubHome={false} onOpenTracker={() => goHub("#attendance")} onOpenResults={() => goHub("#results")} onOpenSchedule={() => goHub("")} />
      <main id="home" className="relative mx-auto max-w-[1080px] px-4 pb-12 pt-6 sm:px-5 sm:pt-8">
        <Link href="/" className="mb-5 inline-flex items-center gap-1.5 rounded-lg border border-line bg-card px-3 py-2 text-sm font-semibold text-ink transition-colors hover:border-accent hover:text-accent">← Back to hub</Link>

        <section aria-labelledby="clubs-title" className="border-b border-line pb-7 sm:pb-8">
          <div className="flex items-center gap-3">
            <ClubMark category="technical" className="size-10 rounded-lg" />
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-accent">NIT Trichy</p>
              <h1 id="clubs-title" className="mt-0.5 text-2xl font-bold tracking-tight text-ink sm:text-3xl">Club Space</h1>
            </div>
          </div>
          <p className="mt-4 max-w-2xl text-sm leading-relaxed text-mute sm:text-base">Meet the people and ideas behind campus life. Discover official club profiles, faculty-advisor contacts and updates—all in your own Club Space.</p>
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-mute" aria-label="Club Space contents">
            {["Official club profiles", "Club-linked notices", "Your saved favourites"].map(label => <span key={label}>{label}</span>)}
          </div>
          <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-mute sm:text-sm">
            <p><strong className="font-semibold text-ink">{CLUBS.length}</strong> clubs</p>
            <p><strong className="font-semibold text-ink">{ADVISOR_COUNT}</strong> faculty contacts</p>
            <a href={CLUB_SOURCE.url} target="_blank" rel="noreferrer" className="font-semibold text-accent hover:underline sm:ml-auto">Official sources, reviewed {CLUB_PROFILE_REVIEW_DATE} <span aria-hidden>↗</span></a>
          </div>
        </section>

        <FavouritesShelf pins={pins} onOpenClub={openClub} />

        <section aria-labelledby="find-clubs-title" className="mt-6 rounded-xl border border-line bg-card p-4 sm:p-5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-accent">The directory</p>
              <h2 id="find-clubs-title" className="mt-1 text-lg font-semibold text-ink">Find something that clicks.</h2>
            </div>
            <p className="text-xs text-mute">Search now includes official activities and focus areas.</p>
          </div>
          <label htmlFor="club-search" className="mt-4 block text-sm font-semibold text-ink">Search clubs, activities or advisors</label>
          <input id="club-search" type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Try robotics, photography, consulting or a faculty name…" className="mt-2 w-full rounded-lg border border-line bg-solid px-3.5 py-2.5 text-sm text-ink outline-none transition-colors placeholder:text-mute focus:border-accent focus:ring-2 focus:ring-sky-500/15" />
          <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Directory category filters">
            {CLUB_CATEGORIES.map(item => {
              const count = item === "all" ? CLUBS.length : CLUBS.filter(club => club.category === item).length;
              return <button key={item} type="button" aria-pressed={category === item} onClick={() => setCategory(item)} className={cx("rounded-lg border px-3 py-2 text-sm font-semibold transition-colors", category === item ? "border-accent bg-soft text-accent" : "border-line bg-solid text-ink hover:border-accent hover:bg-soft")}>{item === "all" ? "All clubs" : capitalize(item)} <span className={cx("ml-1 text-xs", category === item ? "text-accent" : "text-mute")}>{count}</span></button>;
            })}
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-line pt-3 text-xs text-mute">
            <p className="min-w-0 flex-1" aria-live="polite">Showing <strong className="text-ink">{visibleClubs.length}</strong> of {CLUBS.length} clubs</p>
            <p>These filters never change Your favourites above.</p>
          </div>
        </section>

        {visibleClubs.length ? (
          <section aria-label="Club directory" className="mt-5 grid items-stretch gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {visibleClubs.map(club => {
              const lead = club.advisors[0];
              const profile = CLUB_PROFILES[club.id];
              return (
                <article key={club.id} aria-labelledby={`club-card-${club.id}`} className="flex h-full flex-col rounded-xl border border-line bg-card p-4 transition-colors hover:border-sky-300 dark:hover:border-sky-800 sm:p-5">
                  <div className="flex items-start gap-3">
                    <ClubMark category={club.category} className="size-10 rounded-lg" />
                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-accent">{club.category}</p>
                      <h2 id={`club-card-${club.id}`} className="mt-0.5 text-lg font-semibold leading-snug text-ink">{club.name}</h2>
                    </div>
                    {pins.pinnedIds.has(club.id) && <span className="shrink-0 rounded-md bg-amber-50 px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">Pinned</span>}
                  </div>
                  <p className="mt-3 line-clamp-2 min-h-10 text-sm leading-relaxed text-mute">{profile.summary}</p>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {profile.tags.slice(0, 3).map(tag => <span key={tag} className="rounded-md border border-line bg-solid px-2 py-1 text-[11px] font-medium text-mute">{tag}</span>)}
                  </div>
                  <div className="mt-4 border-t border-line pt-3 text-sm">
                    <p className="text-mute"><span className="font-semibold text-ink">{club.advisors.length > 1 ? "Faculty advisors:" : "Faculty advisor:"}</span> {lead.name}</p>
                    <p className="mt-1 text-xs text-mute">{lead.department}{club.advisors.length > 1 ? ` · +${club.advisors.length - 1} more in details` : ""}</p>
                  </div>
                  <div className="mt-auto flex flex-wrap items-center gap-2 pt-4">
                    <button type="button" onClick={() => openClub(club)} aria-haspopup="dialog" className="flex-1 rounded-lg border border-line bg-solid px-3.5 py-2 text-sm font-semibold text-accent transition-colors hover:border-accent hover:bg-soft">View club <span aria-hidden>↗</span></button>
                    <ClubPinButton club={club} pins={pins} />
                  </div>
                </article>
              );
            })}
          </section>
        ) : (
          <div className="mt-5"><Empty>No clubs match this search and category. Your favourites above are unchanged.</Empty></div>
        )}

        <p className="mt-7 text-center text-xs leading-relaxed text-mute">Advisor details: {CLUB_SOURCE.title}, dated {CLUB_SOURCE.date}. Club descriptions use official NITT sources; dated historical reports and unavailable profiles are clearly identified in each club.</p>
        {status === "out" && <p className="mt-2 text-center text-xs text-mute">Browse every profile freely. Log in only when you want to save favourites.</p>}
      </main>
      <Footer />
      <ClubDetailsModal club={selectedClub} announcements={announcements} pins={pins} onClose={closeClub} />
    </>
  );
}
