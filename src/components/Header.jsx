"use client";
import Link from "next/link";
import { SITE } from "@/data/site";
import { NAV } from "./nav";
import TrackerButton from "./attendance/TrackerButton";
import ResultsButton from "./results/ResultsButton";
import UserMenu from "./auth/UserMenu";

/* Sticky top bar: logo, section links, dark-mode button. `active` = section currently on screen. */
export default function Header({ active, onOpenTracker, onOpenResults, onOpenSchedule, hubHome = true }) {
  const toggleTheme = () => {
    const t = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = t;
    localStorage.setItem("theme", t);
  };

  return (
    <header className="sticky top-0 z-20 border-b border-line bg-bg/70 backdrop-blur-2xl after:absolute after:inset-x-0 after:bottom-0 after:h-px after:bg-gradient-to-r after:from-cyan-300/70 after:via-transparent after:to-blue-400/70 dark:after:to-sky-400/70 after:content-['']">
      <div className="mx-auto flex max-w-[1080px] items-center gap-4 px-5 py-3">
        {hubHome ? (
          <a href="#home" className="flex shrink-0 items-center gap-2 whitespace-nowrap font-bold">
            <span className="rounded-lg bg-gradient-to-br from-sky-700 via-blue-600 to-blue-800 dark:from-blue-950 dark:via-blue-700 dark:to-sky-500 px-2 py-1 text-xs text-white shadow-sm">ICE</span>{SITE.title}
          </a>
        ) : (
          <Link href="/" className="flex shrink-0 items-center gap-2 whitespace-nowrap font-bold">
            <span className="rounded-lg bg-gradient-to-br from-sky-700 via-blue-600 to-blue-800 dark:from-blue-950 dark:via-blue-700 dark:to-sky-500 px-2 py-1 text-xs text-white shadow-sm">ICE</span>{SITE.title}
          </Link>
        )}
        <nav className="ml-auto hidden gap-1 lg:flex" aria-label="Sections">
          <ResultsButton onClick={onOpenResults} />
          {NAV.map(([id, label, url]) => {
            if (id === "schedule") {
              return <button key={id} onClick={onOpenSchedule} className={"rounded-full px-3 py-1.5 text-sm font-semibold transition hover:bg-soft " + (active === id ? "bg-soft text-accent" : "text-mute")}>{label}</button>;
            }
            const className = "rounded-full px-3 py-1.5 text-sm font-semibold transition hover:bg-soft " + (active === id ? "bg-soft text-accent" : "text-mute");
            if (url) return <Link key={id} href={url} className={className}>{label}</Link>;
            return hubHome
              ? <a key={id} href={"#" + id} className={className}>{label}</a>
              : <Link key={id} href={"/#" + id} className={className}>{label}</Link>;
          })}
        </nav>
        <div className="lg:hidden"><ResultsButton onClick={onOpenResults} /></div>
        <TrackerButton onClick={onOpenTracker} />
        <UserMenu onOpenTracker={onOpenTracker} onOpenResults={onOpenResults} />
        <button onClick={toggleTheme} aria-label="Toggle dark mode" title="Toggle theme" className="grid size-9 place-items-center rounded-full border border-line bg-solid">
          <span className="dark:hidden">🌙</span><span className="hidden dark:inline">☀️</span>
        </button>
      </div>
    </header>
  );
}
