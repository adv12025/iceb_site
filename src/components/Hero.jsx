"use client";
import { SITE } from "@/data/site";
import { useAuth } from "@/lib/auth/AuthContext";
import TrackerButton from "./attendance/TrackerButton";
import ClubSportsPanel from "./ClubSportsPanel";

/* Welcome + search, with a dedicated campus-life board at the top-right. */
export default function Hero({ q, setQ, search, onOpenTracker, announcements, query }) {
  const { user } = useAuth();
  const preferredName = user?.name?.trim() || user?.rollNo?.trim() || "there";
  const firstName = preferredName.split(/\s+/)[0];
  return (
    <section id="home" className="mx-auto grid max-w-[1080px] gap-8 px-5 pb-4 pt-10 sm:pt-12 lg:grid-cols-[minmax(0,1fr)_390px] lg:items-start">
      <div className="min-w-0">
        <p className="mb-3 text-sm text-mute">Hi, <span className="font-semibold text-ink">{firstName || "there"}</span><span aria-hidden className="mx-2 text-line">/</span>{SITE.batch}</p>
        <h1 className="text-3xl font-semibold tracking-tight text-ink sm:text-4xl">{SITE.title}</h1>
        <p className="mt-3 max-w-xl text-base leading-relaxed text-mute sm:text-lg">{SITE.subtitle}</p>
        <label className="relative mt-7 block max-w-xl">
          <input ref={search} value={q} onChange={e => setQ(e.target.value)} type="search" autoComplete="off"
            placeholder="Search announcements, notes, links…"
            className="w-full rounded-xl border border-line bg-solid py-3 pl-4 pr-12 text-ink outline-none transition-colors placeholder:text-mute/80 focus:border-accent focus:ring-2 focus:ring-accent/15" />
          <kbd className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 rounded-md border border-line bg-bg px-2 py-0.5 text-xs font-medium text-mute">/</kbd>
        </label>
        {/* <TrackerButton big onClick={onOpenTracker} /> */}
      </div>
      <ClubSportsPanel items={announcements} query={query} />
    </section>
  );
}
