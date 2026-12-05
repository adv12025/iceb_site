"use client";

import { useMemo } from "react";
import { CLUBS } from "@/data/clubs";
import { useAuth } from "@/lib/auth/AuthContext";
import { AUTH } from "@/lib/auth/config";
import ClubPinButton from "./ClubPinButton";
import { ClubMark } from "./ClubVisuals";

/* This is a personal shelf, not a directory filter. Search and category changes
   never alter which clubs are visible here. */
export default function FavouritesShelf({ pins, onOpenClub }) {
  const { status, openAuth } = useAuth();
  const favourites = useMemo(() => CLUBS
    .filter(club => pins.pinnedIds.has(club.id))
    .sort((a, b) => a.name.localeCompare(b.name)), [pins.pinnedIds]);
  const loading = status === "loading" || (status === "in" && pins.loading && !pins.ready);

  return (
    <section id="favourites" aria-labelledby="favourites-title" className="relative mt-5 overflow-hidden rounded-3xl border border-sky-300/45 bg-gradient-to-br from-sky-500/10 via-card/90 to-cyan-300/10 p-5 shadow-card backdrop-blur-xl dark:border-sky-300/15 dark:from-blue-950/50 dark:via-card dark:to-cyan-950/25 sm:p-6">
      <div aria-hidden className="pointer-events-none absolute -right-14 -top-20 size-56 rounded-full border border-cyan-300/25" />
      <div aria-hidden className="pointer-events-none absolute -right-5 -top-10 size-40 rotate-12 rounded-[2.5rem] border border-white/40 bg-gradient-to-br from-white/20 to-sky-200/5" />
      <div className="relative flex flex-wrap items-center gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-sky-500 to-blue-700 text-xl text-white shadow-lg shadow-sky-500/20" aria-hidden>✦</span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h2 id="favourites-title" className="text-xl font-extrabold tracking-tight text-ink sm:text-2xl">Your favourites</h2>
            {status === "in" && pins.ready && <span className="rounded-full border border-sky-400/25 bg-sky-400/10 px-2.5 py-0.5 text-xs font-bold text-accent">{favourites.length} {favourites.length === 1 ? "club" : "clubs"}</span>}
          </div>
          <p className="mt-1 text-sm text-mute">Your personal shortlist stays here, separate from every filter below.</p>
        </div>
      </div>

      <div className="relative mt-5">
        {loading ? (
          <div role="status" className="rounded-2xl border border-line bg-card/70 p-5 text-sm text-mute">Loading your club space…</div>
        ) : status === "out" ? (
          <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-dashed border-sky-300/50 bg-card/65 p-5">
            <div className="min-w-56 flex-1">
              <p className="font-bold text-ink">Make this space yours.</p>
              <p className="mt-1 text-sm text-mute">Log in with your roll number to save favourite clubs to your own account.</p>
            </div>
            <button type="button" onClick={() => openAuth("login")} className="rounded-xl bg-gradient-to-br from-sky-600 to-blue-600 px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:brightness-110">Log in to save favourites</button>
          </div>
        ) : pins.loadError ? (
          <div role="alert" className="flex flex-wrap items-center gap-3 rounded-2xl border border-rose-400/35 bg-rose-500/10 p-4 text-sm text-rose-600 dark:text-rose-300">
            <span className="min-w-56 flex-1">{pins.loadError} Your previous pins have not been replaced.</span>
            <button type="button" onClick={pins.retryLoad} className="rounded-xl border border-rose-400/35 bg-solid px-3 py-2 text-xs font-bold">Retry loading</button>
          </div>
        ) : !favourites.length ? (
          <div className="flex items-center gap-4 rounded-2xl border border-dashed border-sky-300/50 bg-card/65 p-5">
            <span className="grid size-11 shrink-0 place-items-center rounded-xl border border-sky-300/35 bg-sky-400/10 text-xl text-accent" aria-hidden>☆</span>
            <div>
              <p className="font-bold text-ink">Your space is ready for its first club.</p>
              <p className="mt-1 text-sm text-mute">Tap <strong>☆ Pin</strong> on any club below and it will appear here—not in a separate filter.</p>
            </div>
          </div>
        ) : (
          <div className="flex snap-x snap-mandatory gap-3 overflow-x-auto pb-2 pt-1" aria-label="Your favourite clubs">
            {favourites.map(club => (
              <article key={club.id} className="w-[min(82vw,310px)] min-w-[260px] shrink-0 snap-start rounded-2xl border border-white/75 bg-card/90 p-4 shadow-sm backdrop-blur-xl dark:border-sky-200/15 sm:w-[310px]">
                <div className="flex items-center gap-3">
                  <ClubMark category={club.category} className="size-11" />
                  <div className="min-w-0 flex-1">
                    <p className="text-[10px] font-bold uppercase tracking-[0.15em] text-accent">{club.category}</p>
                    <h3 className="truncate text-lg font-extrabold text-ink" title={club.name}>{club.name}</h3>
                  </div>
                </div>
                <p className="mt-3 line-clamp-2 min-h-10 text-sm text-mute">{club.advisors[0].name}{club.advisors.length > 1 ? ` + ${club.advisors.length - 1} more advisor` : ""}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" onClick={() => onOpenClub(club)} aria-haspopup="dialog" className="rounded-xl bg-sky-500/10 px-3 py-2 text-sm font-bold text-accent transition hover:bg-sky-500/20">Open club <span aria-hidden>↗</span></button>
                  <ClubPinButton club={club} pins={pins} />
                </div>
              </article>
            ))}
          </div>
        )}
        {pins.saveError && (
          <div role="alert" className="mt-3 flex flex-wrap items-center gap-3 rounded-xl border border-rose-400/35 bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-300">
            <span className="min-w-56 flex-1">{pins.saveError.message} Your change was rolled back.</span>
            <button type="button" onClick={pins.retrySave} className="rounded-xl border border-rose-400/35 bg-solid px-3 py-1.5 text-xs font-bold">Retry save</button>
          </div>
        )}
        {AUTH.demoMode && status === "in" && <p className="mt-3 text-xs text-amber-600 dark:text-amber-300"><strong>Demo:</strong> favourites are stored only in this browser for this demo account.</p>}
      </div>
    </section>
  );
}
