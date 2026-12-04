"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ANNOUNCEMENTS } from "@/data/announcements";
import { CLUB_CATEGORIES, CLUBS, CLUB_SOURCE, clubById } from "@/data/clubs";
import { LINKS } from "@/data/links";
import { NOTES } from "@/data/notes";
import { SCHEDULE_CHANGES, TIMETABLE } from "@/data/timetable";
import { AUTH } from "@/lib/auth/config";
import { useAuth } from "@/lib/auth/AuthContext";
import { buildData, loadSheet } from "@/lib/content";
import useClubPins from "@/lib/useClubPins";
import Background from "@/components/Background";
import Footer from "@/components/Footer";
import Header from "@/components/Header";
import { cx, Empty, href } from "@/components/ui";
import ClubDetailsModal from "./ClubDetailsModal";
import ClubPinButton from "./ClubPinButton";

const BASE = { announcements: ANNOUNCEMENTS, notes: NOTES, links: LINKS, changes: SCHEDULE_CHANGES, timetable: TIMETABLE };
const ADVISOR_COUNT = CLUBS.reduce((total, club) => total + club.advisors.length, 0);
const capitalize = value => value.charAt(0).toUpperCase() + value.slice(1);
const hashClubId = () => {
  if (typeof window === "undefined" || !window.location.hash) return "";
  try { return decodeURIComponent(window.location.hash.slice(1)); } catch { return ""; }
};

export default function ClubDirectory({ content }) {
  const { user, status } = useAuth();
  const pins = useClubPins();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [pinnedOnly, setPinnedOnly] = useState(false);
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
      if (pinnedOnly && !pins.pinnedIds.has(club.id)) return false;
      if (!q) return true;
      const advisors = club.advisors.flatMap(advisor => [advisor.name, advisor.department, advisor.email, advisor.phone]).join(" ");
      return `${club.name} ${club.category} ${advisors}`.toLowerCase().includes(q);
    }).sort((a, b) => {
      const pinDifference = Number(pins.pinnedIds.has(b.id)) - Number(pins.pinnedIds.has(a.id));
      return pinDifference || a.name.localeCompare(b.name);
    });
  }, [query, category, pinnedOnly, pins.pinnedIds]);

  const goHub = hash => window.location.assign(`${href("/")}${hash || ""}`);

  return (
    <>
      <Background />
      <Header active="clubs" hubHome={false} onOpenTracker={() => goHub("#attendance")} onOpenResults={() => goHub("#results")} onOpenSchedule={() => goHub("")} />
      <main id="home" className="relative mx-auto max-w-[1080px] px-4 pb-12 pt-6 sm:px-5 sm:pt-8">
        <Link href="/" className="mb-4 inline-flex items-center gap-1.5 rounded-xl border border-line bg-card px-3.5 py-2 text-sm font-semibold text-accent hover:bg-soft">← Back to hub</Link>

        <section aria-labelledby="clubs-title" className="rounded-3xl border border-line bg-card/90 p-5 shadow-card backdrop-blur-xl sm:p-7">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-[var(--clubs)]">Clubs at NIT Trichy</p>
          <div className="mt-2 flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-2xl">
              <h1 id="clubs-title" className="text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">Find a club that feels like yours.</h1>
              <p className="mt-3 text-sm leading-relaxed text-mute sm:text-base">Explore technical, cultural and social clubs, find faculty advisor contacts, and pin your favourites to your own account.</p>
            </div>
            <p className="rounded-2xl border border-line bg-solid px-4 py-3 text-sm font-bold text-ink">{CLUBS.length} clubs <span className="font-normal text-mute">·</span> {ADVISOR_COUNT} advisor contacts</p>
          </div>
          <p className="mt-4 text-xs leading-relaxed text-mute">Advisor contacts are transcribed from <span className="font-semibold text-ink">{CLUB_SOURCE.title}</span>, {CLUB_SOURCE.authority}, dated {CLUB_SOURCE.date}; they have not been checked live.</p>
        </section>

        <section aria-label="Find and filter clubs" className="mt-5 rounded-2xl border border-line bg-card/85 p-4 shadow-sm backdrop-blur-xl sm:p-5">
          <label htmlFor="club-search" className="text-sm font-bold text-ink">Search clubs and advisors</label>
          <input id="club-search" type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Club name, advisor, department or email" className="mt-2 w-full rounded-xl border border-line bg-solid px-4 py-3 text-sm text-ink outline-none transition placeholder:text-mute focus:border-accent focus:ring-4 focus:ring-sky-500/15" />
          <div className="mt-4 flex flex-wrap items-center gap-2" role="group" aria-label="Club filters">
            {CLUB_CATEGORIES.map(item => (
              <button key={item} type="button" aria-pressed={category === item} onClick={() => setCategory(item)} className={cx("rounded-full border px-3.5 py-1.5 text-sm font-semibold transition", category === item ? "border-transparent bg-soft text-accent ring-1 ring-accent" : "border-line bg-solid text-ink hover:border-accent")}>{capitalize(item)}</button>
            ))}
            <button type="button" aria-pressed={pinnedOnly} onClick={() => setPinnedOnly(value => !value)} className={cx("rounded-full border px-3.5 py-1.5 text-sm font-semibold transition", pinnedOnly ? "border-amber-400/60 bg-amber-400/15 text-amber-700 dark:text-amber-300" : "border-line bg-solid text-ink hover:border-accent")}>{pinnedOnly ? "★ Pinned only" : "☆ Pinned only"}</button>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-line pt-3 text-xs text-mute">
            <p className="min-w-0 flex-1" aria-live="polite">Showing <strong className="text-ink">{visibleClubs.length}</strong> of {CLUBS.length} clubs{pinnedOnly ? " · pinned filter on" : ""}</p>
            {status === "out" && <p>Browse freely. Log in only when you want to save pins.</p>}
            {status === "in" && pins.ready && <p>{pins.pinnedIds.size} pinned {pins.pinnedIds.size === 1 ? "club" : "clubs"} in your account{user?.name ? `, ${user.name}` : ""}.</p>}
            {(status === "loading" || pins.loading) && <p role="status">Checking your account and loading personal pins…</p>}
          </div>
          {AUTH.demoMode && status === "in" && <p className="mt-3 rounded-xl border border-amber-400/40 bg-amber-400/10 px-3 py-2 text-xs text-amber-600 dark:text-amber-300"><strong>Demo:</strong> pins are saved only in this browser for the signed-in demo account.</p>}
          {pins.loadError && (
            <div role="alert" className="mt-3 flex flex-wrap items-center gap-3 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-sm text-rose-500 dark:text-rose-300">
              <span className="min-w-0 flex-1">{pins.loadError} No persisted pins are shown for this account.</span>
              <button type="button" onClick={pins.retryLoad} className="rounded-lg border border-rose-500/35 bg-solid px-3 py-1.5 text-xs font-bold">Retry loading pins</button>
            </div>
          )}
          {pins.saveError && (
            <div role="alert" className="mt-3 flex flex-wrap items-center gap-3 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-sm text-rose-500 dark:text-rose-300">
              <span className="min-w-0 flex-1">{pins.saveError.message} The optimistic change was rolled back.</span>
              <button type="button" onClick={pins.retrySave} className="rounded-lg border border-rose-500/35 bg-solid px-3 py-1.5 text-xs font-bold">Retry save</button>
            </div>
          )}
        </section>

        {visibleClubs.length ? (
          <section aria-label="Club directory" className="mt-5 grid items-stretch gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {visibleClubs.map(club => {
              const lead = club.advisors[0];
              return (
                <article key={club.id} aria-labelledby={`club-card-${club.id}`} className="flex h-full flex-col rounded-2xl border border-line bg-card/90 p-5 shadow-sm backdrop-blur-xl transition hover:-translate-y-0.5 hover:border-accent/60 hover:shadow-card">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[var(--clubs)]">{club.category}</p>
                      <h2 id={`club-card-${club.id}`} className="mt-1 text-xl font-extrabold leading-snug text-ink">{club.name}</h2>
                    </div>
                    {pins.pinnedIds.has(club.id) && <span className="shrink-0 rounded-full bg-amber-400/15 px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-amber-700 dark:text-amber-300">Pinned</span>}
                  </div>
                  <div className="mt-4 rounded-xl border border-line bg-solid/55 p-3 text-sm">
                    <p className="text-mute"><span className="font-semibold text-ink">Lead advisor:</span> {lead.name}</p>
                    <p className="mt-1 text-mute"><span className="font-semibold text-ink">Department:</span> {lead.department}</p>
                    {club.advisors.length > 1 && <p className="mt-2 text-xs font-semibold text-accent">+ {club.advisors.length - 1} more advisor in details</p>}
                  </div>
                  <div className="mt-auto flex flex-wrap items-center gap-2 pt-4">
                    <button type="button" onClick={() => openClub(club)} aria-haspopup="dialog" className="rounded-xl border border-line bg-solid px-3.5 py-2 text-sm font-bold text-accent transition hover:border-accent hover:bg-soft">View details</button>
                    <ClubPinButton club={club} pins={pins} />
                  </div>
                </article>
              );
            })}
          </section>
        ) : (
          <div className="mt-5"><Empty>{pinnedOnly ? "No pinned clubs match these filters. Pin a club or turn off the pinned-only filter." : "No clubs match your search and category filters."}</Empty></div>
        )}
      </main>
      <Footer />
      <ClubDetailsModal club={selectedClub} announcements={announcements} pins={pins} onClose={closeClub} />
    </>
  );
}
