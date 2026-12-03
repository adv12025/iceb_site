"use client";
import { SITE } from "@/data/site";
import { useAuth } from "@/lib/auth/AuthContext";
import TrackerButton from "./attendance/TrackerButton";
import ClubSportsPanel from "./ClubSportsPanel";

/* Big title + search, with a dedicated campus-life board at the top-right. */
export default function Hero({ q, setQ, search, onOpenTracker, announcements, query }) {
  const { user } = useAuth();
  const firstName = user?.name?.trim().split(/\s+/)[0];
  return (
    <section id="home" className="mx-auto grid max-w-[1080px] gap-8 px-5 pb-4 pt-10 sm:pt-12 lg:grid-cols-[minmax(0,1fr)_390px] lg:items-start">
      <div className="min-w-0">
        <p className="mb-4 text-4xl font-extrabold tracking-tight text-mute sm:text-5xl">Hi, <span className="bg-gradient-to-r from-sky-600 via-cyan-400 to-orange-500 bg-clip-text text-transparent dark:from-sky-300 dark:via-cyan-200 dark:to-orange-300">{firstName || "there"}</span> 👋</p>
        <p className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/70 bg-card/80 px-3 py-1 text-sm font-semibold text-mute shadow-sm backdrop-blur-xl dark:border-sky-200/15">
          <span className="size-2 rounded-full bg-gradient-to-br from-cyan-300 to-orange-400 shadow-[0_0_10px_rgba(251,146,60,.45)]" />{SITE.batch}
        </p>
        <h1 className="bg-gradient-to-br from-sky-700 via-cyan-400 to-orange-400 bg-clip-text text-2xl font-bold tracking-tight text-transparent dark:from-sky-300 dark:via-cyan-200 dark:to-orange-300 sm:text-3xl">{SITE.title}</h1>
        <p className="mt-3 max-w-xl text-lg text-mute">{SITE.subtitle}</p>
        <label className="relative isolate mt-8 block max-w-xl">
          <span aria-hidden className="absolute -inset-1.5 -z-10 rounded-[1.4rem] bg-gradient-to-r from-cyan-300/35 via-sky-300/15 to-orange-300/35 blur-lg" />
          <input ref={search} value={q} onChange={e => setQ(e.target.value)} type="search" autoComplete="off"
            placeholder="Search announcements, notes, links…"
            className="w-full rounded-2xl border border-white/70 bg-card/80 py-3.5 pl-5 pr-12 shadow-card outline-none backdrop-blur-2xl transition placeholder:text-mute/80 focus:border-accent focus:ring-4 focus:ring-cyan-300/15 dark:border-sky-200/15" />
          <kbd className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 rounded-md border border-b-2 border-line bg-solid px-2 text-xs font-semibold text-mute">/</kbd>
        </label>
        {/* <TrackerButton big onClick={onOpenTracker} /> */}
      </div>
      <ClubSportsPanel items={announcements} query={query} />
    </section>
  );
}
