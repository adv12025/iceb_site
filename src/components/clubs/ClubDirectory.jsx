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

  const announcements = useMemo(() => buildData(BASE, content, sheet).announcements, [content, sheet]);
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
        <Link href="/" className="mb-4 inline-flex items-center gap-1.5 rounded-xl border border-line bg-card px-3.5 py-2 text-sm font-semibold text-accent hover:bg-soft">← Back to hub</Link>

        <section aria-labelledby="clubs-title" className="relative isolate overflow-hidden rounded-[1.8rem] border border-white/80 bg-gradient-to-br from-white/95 via-sky-50/85 to-cyan-100/60 p-6 shadow-card backdrop-blur-2xl dark:border-sky-200/15 dark:from-slate-950 dark:via-slate-900 dark:to-sky-950/40 sm:p-8">
          <div aria-hidden className="pointer-events-none absolute -right-16 -top-24 size-80 rounded-full border border-sky-300/30" />
          <div aria-hidden className="pointer-events-none absolute -right-4 -top-12 size-60 rounded-full border border-cyan-300/25" />
          <div className="relative flex items-start justify-between gap-5">
            <div className="max-w-2xl">
              <div className="inline-flex items-center gap-2 rounded-full border border-sky-300/45 bg-white/65 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.19em] text-accent shadow-sm dark:bg-sky-950/25">
                <span className="size-1.5 rounded-full bg-cyan-500" aria-hidden /> Club Space · NIT Trichy
              </div>
              <h1 id="clubs-title" className="mt-5 text-4xl font-extrabold leading-[1.06] tracking-[-0.04em] text-ink sm:text-5xl">Find your crowd.<br /><span className="bg-gradient-to-r from-sky-700 via-blue-600 to-cyan-600 bg-clip-text text-transparent dark:from-sky-300 dark:via-blue-300 dark:to-cyan-300">Make it yours.</span></h1>
              <p className="mt-4 max-w-xl text-sm leading-relaxed text-mute sm:text-base">Meet the people and ideas behind campus life. Discover official club profiles, faculty-advisor contacts and updates—all in your own Club Space.</p>
              <div className="mt-5 flex flex-wrap gap-2" aria-label="Club Space contents">
                {["Official club profiles", "Club-linked notices", "Your saved favourites"].map(label => <span key={label} className="rounded-full border border-sky-200/65 bg-white/65 px-3 py-1.5 text-xs font-semibold text-sky-800 shadow-sm dark:border-sky-300/15 dark:bg-sky-950/25 dark:text-sky-200">{label}</span>)}
              </div>
            </div>
            <div aria-hidden className="relative hidden h-48 w-36 shrink-0 lg:block">
              <div className="absolute right-3 top-0 size-24 rotate-12 rounded-full bg-cyan-300/25 blur-2xl" />
              <ClubMark category="technical" className="absolute right-8 top-2 size-24 rotate-12 rounded-[1.8rem]" />
              <ClubMark category="cultural" className="absolute bottom-5 left-0 size-16 -rotate-12 rounded-2xl opacity-90" />
              <span className="absolute bottom-5 right-2 grid size-12 place-items-center rotate-6 rounded-2xl border border-white/80 bg-white/55 text-xl text-sky-600 shadow-md backdrop-blur-xl dark:bg-slate-900/60 dark:text-sky-300">✦</span>
            </div>
          </div>
          <div className="relative mt-6 flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-sky-200/50 pt-5 text-sm dark:border-sky-300/15">
            <p className="flex items-baseline gap-2"><strong className="text-2xl font-extrabold text-ink">{CLUBS.length}</strong><span className="text-mute">clubs to discover</span></p>
            <p className="flex items-baseline gap-2"><strong className="text-2xl font-extrabold text-ink">{ADVISOR_COUNT}</strong><span className="text-mute">faculty contacts</span></p>
            <a href={CLUB_SOURCE.url} target="_blank" rel="noreferrer" className="ml-auto text-xs font-semibold text-accent hover:underline">Official sources, reviewed {CLUB_PROFILE_REVIEW_DATE} <span aria-hidden>↗</span></a>
          </div>
        </section>

        <FavouritesShelf pins={pins} onOpenClub={openClub} />

        <section aria-labelledby="find-clubs-title" className="mt-5 rounded-3xl border border-line bg-card/85 p-4 shadow-sm backdrop-blur-xl sm:p-5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.17em] text-accent">The directory</p>
              <h2 id="find-clubs-title" className="mt-1 text-xl font-extrabold text-ink">Find something that clicks.</h2>
            </div>
            <p className="text-xs text-mute">Search now includes official activities and focus areas.</p>
          </div>
          <label htmlFor="club-search" className="mt-4 block text-sm font-bold text-ink">Search clubs, activities or advisors</label>
          <input id="club-search" type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Try robotics, photography, consulting or a faculty name…" className="mt-2 w-full rounded-2xl border border-line bg-solid px-4 py-3 text-sm text-ink outline-none transition placeholder:text-mute focus:border-accent focus:ring-4 focus:ring-sky-500/15" />
          <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Directory category filters">
            {CLUB_CATEGORIES.map(item => {
              const count = item === "all" ? CLUBS.length : CLUBS.filter(club => club.category === item).length;
              return <button key={item} type="button" aria-pressed={category === item} onClick={() => setCategory(item)} className={cx("rounded-full border px-3.5 py-2 text-sm font-semibold transition", category === item ? "border-transparent bg-gradient-to-r from-sky-600 to-blue-600 text-white shadow-md shadow-sky-500/15" : "border-line bg-solid text-ink hover:border-accent")}>{item === "all" ? "All clubs" : capitalize(item)} <span className={cx("ml-1 text-xs", category === item ? "text-sky-100" : "text-mute")}>{count}</span></button>;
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
                <article key={club.id} aria-labelledby={`club-card-${club.id}`} className="group relative flex h-full flex-col overflow-hidden rounded-3xl border border-white/75 bg-card/90 p-5 shadow-sm backdrop-blur-xl transition duration-300 hover:-translate-y-1 hover:border-sky-300/65 hover:shadow-card dark:border-sky-200/10">
                  <div aria-hidden className="absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r from-transparent via-sky-400/70 to-transparent opacity-0 transition group-hover:opacity-100" />
                  <div className="flex items-start gap-3">
                    <ClubMark category={club.category} className="size-11" />
                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] font-bold uppercase tracking-[0.15em] text-accent">{club.category}</p>
                      <h2 id={`club-card-${club.id}`} className="mt-0.5 text-xl font-extrabold leading-snug text-ink">{club.name}</h2>
                    </div>
                    {pins.pinnedIds.has(club.id) && <span className="shrink-0 rounded-full bg-amber-400/15 px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-amber-700 dark:text-amber-300">Pinned</span>}
                  </div>
                  <p className="mt-4 min-h-[66px] text-sm leading-relaxed text-mute">{profile.summary}</p>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {profile.tags.slice(0, 3).map(tag => <span key={tag} className="rounded-lg border border-sky-200/65 bg-sky-400/[0.07] px-2 py-1 text-[11px] font-semibold text-sky-700 dark:border-sky-300/15 dark:text-sky-300">{tag}</span>)}
                  </div>
                  <div className="mt-4 rounded-2xl border border-line bg-solid/60 p-3 text-sm">
                    <p className="text-mute"><span className="font-semibold text-ink">{club.advisors.length > 1 ? "Faculty advisors:" : "Faculty advisor:"}</span> {lead.name}</p>
                    <p className="mt-1 text-xs text-mute">{lead.department}{club.advisors.length > 1 ? ` · +${club.advisors.length - 1} more in details` : ""}</p>
                  </div>
                  <div className="mt-auto flex flex-wrap items-center gap-2 pt-4">
                    <button type="button" onClick={() => openClub(club)} aria-haspopup="dialog" className="flex-1 rounded-xl bg-sky-500/10 px-3.5 py-2.5 text-sm font-bold text-accent transition hover:bg-sky-500/20">View club <span aria-hidden>↗</span></button>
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
