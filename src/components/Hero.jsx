"use client";
import { SITE } from "@/data/site";
import { useAuth } from "@/lib/auth/AuthContext";
import TrackerButton from "./attendance/TrackerButton";
import ClubSportsPanel from "./ClubSportsPanel";

/* Big title + search, with a dedicated campus-life board at the top-right. */
export default function Hero({ q, setQ, search, onOpenTracker, announcements, query }) {
  const { user } = useAuth();
  const preferredName = user?.name?.trim() || user?.rollNo?.trim() || "there";
  const firstName = preferredName.split(/\s+/)[0];
  return (
    <section id="home" className="mx-auto grid max-w-[1080px] gap-8 px-5 pb-4 pt-10 sm:pt-12 lg:grid-cols-[minmax(0,1fr)_390px] lg:items-start">
      <div className="relative min-w-0">
        <span aria-hidden className="absolute -top-5 left-0 h-0.5 w-48 bg-gradient-to-r from-cyan-200 via-sky-400 to-blue-600 shadow-[0_0_18px_rgba(59,130,246,.45)] dark:from-rose-800 dark:via-red-600 dark:to-rose-400 dark:shadow-[0_0_18px_rgba(225,29,72,.5)]" />
        <p className="mb-4 text-4xl font-extrabold tracking-tight text-mute drop-shadow-[0_0_18px_rgba(34,211,238,.22)] sm:text-5xl">Hi, <span className="bg-gradient-to-r from-sky-600 via-cyan-500 to-blue-700 bg-clip-text text-transparent drop-shadow-[0_0_16px_rgba(37,99,235,.2)] dark:from-blue-600 dark:via-sky-500 dark:to-cyan-300">{firstName || "there"}</span> 👋</p>
        <p className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/70 bg-card/80 px-3 py-1 text-sm font-semibold text-mute shadow-sm backdrop-blur-xl dark:border-sky-200/15">
          <span className="size-2 rounded-full bg-gradient-to-br from-cyan-200 to-blue-600 shadow-[0_0_10px_rgba(59,130,246,.38)] dark:from-red-800 dark:to-rose-400" />{SITE.batch}
        </p>
        <h1 className="bg-gradient-to-br from-sky-700 via-cyan-500 to-blue-800 bg-clip-text text-2xl font-bold tracking-tight text-transparent dark:from-rose-800 dark:via-red-700 dark:to-rose-400 sm:text-3xl">{SITE.title}</h1>
        <p className="mt-3 max-w-xl text-lg text-mute">{SITE.subtitle}</p>
        <label className="relative isolate mt-8 block max-w-xl">
          <span aria-hidden className="absolute -inset-1.5 -z-10 rounded-[1.4rem] bg-gradient-to-r from-cyan-200/65 via-sky-400/30 to-blue-600/45 blur-lg dark:from-red-900/50 dark:via-red-800/35 dark:to-rose-600/45" />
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
