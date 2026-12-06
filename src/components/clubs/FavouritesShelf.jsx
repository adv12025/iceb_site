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
    <section id="favourites" aria-labelledby="favourites-title" className="mt-6 overflow-hidden rounded-xl border border-line bg-card">
      <div className="border-b border-line px-4 py-4 sm:px-5">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h2 id="favourites-title" className="text-lg font-semibold text-ink">Your favourites</h2>
          {status === "in" && pins.ready && <span className="rounded-md border border-line bg-soft px-2 py-0.5 text-xs font-semibold text-accent">{favourites.length} {favourites.length === 1 ? "club" : "clubs"}</span>}
        </div>
        <p className="mt-1 text-sm text-mute">Your personal shortlist stays here, separate from every filter below.</p>
      </div>

      <div className="p-4 sm:p-5">
        {loading ? (
          <div role="status" className="rounded-lg border border-line bg-solid p-4 text-sm text-mute">Loading your club space…</div>
        ) : status === "out" ? (
          <div className="flex flex-wrap items-center gap-4 rounded-lg border border-dashed border-line bg-solid p-4">
            <div className="min-w-56 flex-1">
              <p className="font-semibold text-ink">Make this space yours.</p>
              <p className="mt-1 text-sm text-mute">Log in with your roll number to save favourite clubs to your own account.</p>
            </div>
            <button type="button" onClick={() => openAuth("login")} className="rounded-lg border border-accent px-4 py-2 text-sm font-semibold text-accent transition-colors hover:bg-soft">Log in to save favourites</button>
          </div>
        ) : pins.loadError ? (
          <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-rose-300 bg-rose-50 p-4 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-300">
            <span className="min-w-56 flex-1">{pins.loadError} Your previous pins have not been replaced.</span>
            <button type="button" onClick={pins.retryLoad} className="rounded-lg border border-rose-300 bg-solid px-3 py-2 text-xs font-semibold dark:border-rose-900">Retry loading</button>
          </div>
        ) : !favourites.length ? (
          <div className="rounded-lg border border-dashed border-line bg-solid p-4">
            <p className="font-semibold text-ink">Your space is ready for its first club.</p>
            <p className="mt-1 text-sm text-mute">Tap <strong>☆ Pin</strong> on any club below and it will appear here—not in a separate filter.</p>
          </div>
        ) : (
          <div className="flex snap-x snap-mandatory gap-3 overflow-x-auto pb-2" aria-label="Your favourite clubs">
            {favourites.map(club => (
              <article key={club.id} className="w-[min(82vw,310px)] min-w-[260px] shrink-0 snap-start rounded-lg border border-line bg-solid p-4 sm:w-[310px]">
                <div className="flex items-center gap-3">
                  <ClubMark category={club.category} className="size-10 rounded-lg" />
                  <div className="min-w-0 flex-1">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-accent">{club.category}</p>
                    <h3 className="truncate text-base font-semibold text-ink" title={club.name}>{club.name}</h3>
                  </div>
                </div>
                <p className="mt-3 line-clamp-2 min-h-10 text-sm text-mute">{club.advisors[0].name}{club.advisors.length > 1 ? ` + ${club.advisors.length - 1} more advisor` : ""}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" onClick={() => onOpenClub(club)} aria-haspopup="dialog" className="rounded-lg border border-line bg-card px-3 py-2 text-sm font-semibold text-accent transition-colors hover:border-accent hover:bg-soft">Open club <span aria-hidden>↗</span></button>
                  <ClubPinButton club={club} pins={pins} />
                </div>
              </article>
            ))}
          </div>
        )}
        {pins.saveError && (
          <div role="alert" className="mt-3 flex flex-wrap items-center gap-3 rounded-lg border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-300">
            <span className="min-w-56 flex-1">{pins.saveError.message} Your change was rolled back.</span>
            <button type="button" onClick={pins.retrySave} className="rounded-lg border border-rose-300 bg-solid px-3 py-1.5 text-xs font-semibold dark:border-rose-900">Retry save</button>
          </div>
        )}
        {AUTH.demoMode && status === "in" && <p className="mt-3 text-xs text-amber-700 dark:text-amber-300"><strong>Demo:</strong> favourites are stored only in this browser for this demo account.</p>}
      </div>
    </section>
  );
}
