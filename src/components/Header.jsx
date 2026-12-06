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
    <header className="sticky top-0 z-20 border-b border-line bg-solid">
      <div className="mx-auto flex max-w-[1080px] items-center gap-4 px-5 py-3">
        {hubHome ? (
          <a href="#home" className="flex shrink-0 items-center gap-2 whitespace-nowrap font-semibold">
            <span className="rounded-md border border-accent/20 bg-accent px-2 py-1 text-xs font-bold tracking-wide text-white dark:bg-soft dark:text-accent">ICE</span>{SITE.title}
          </a>
        ) : (
          <Link href="/" className="flex shrink-0 items-center gap-2 whitespace-nowrap font-semibold">
            <span className="rounded-md border border-accent/20 bg-accent px-2 py-1 text-xs font-bold tracking-wide text-white dark:bg-soft dark:text-accent">ICE</span>{SITE.title}
          </Link>
        )}
        <nav className="ml-auto hidden gap-1 lg:flex" aria-label="Sections">
          <ResultsButton onClick={onOpenResults} />
          {NAV.map(([id, label, url]) => {
            if (id === "schedule") {
              return <button key={id} onClick={onOpenSchedule} className={"rounded-md px-3 py-1.5 text-sm font-medium transition-colors hover:bg-soft hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent " + (active === id ? "bg-soft text-accent" : "text-mute")}>{label}</button>;
            }
            const className = "rounded-md px-3 py-1.5 text-sm font-medium transition-colors hover:bg-soft hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent " + (active === id ? "bg-soft text-accent" : "text-mute");
            if (url) return <Link key={id} href={url} className={className}>{label}</Link>;
            return hubHome
              ? <a key={id} href={"#" + id} className={className}>{label}</a>
              : <Link key={id} href={"/#" + id} className={className}>{label}</Link>;
          })}
        </nav>
        <div className="lg:hidden"><ResultsButton onClick={onOpenResults} /></div>
        <TrackerButton onClick={onOpenTracker} />
        <UserMenu onOpenTracker={onOpenTracker} onOpenResults={onOpenResults} />
        <button onClick={toggleTheme} aria-label="Toggle dark mode" title="Toggle theme" className="grid size-9 place-items-center rounded-lg border border-line bg-solid transition-colors hover:bg-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
          <span className="dark:hidden">🌙</span><span className="hidden dark:inline">☀️</span>
        </button>
      </div>
    </header>
  );
}
