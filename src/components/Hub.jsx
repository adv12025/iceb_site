"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { ANNOUNCEMENTS } from "@/data/announcements";
import { NOTES } from "@/data/notes";
import { LINKS } from "@/data/links";
import { SCHEDULE_CHANGES, TIMETABLE } from "@/data/timetable";
import { buildData, loadSheet } from "@/lib/content";
import { useExtraClasses } from "@/lib/useExtraClasses";
import { mergeLiveChanges } from "@/lib/extraClasses";
import { useLiveContent } from "@/lib/useLiveContent";
import { Section } from "./ui";
import { NAV, ic } from "./nav";
import Background from "./Background";
import Header from "./Header";
import Hero from "./Hero";
import Footer from "./Footer";
import ScheduleDock from "./ScheduleDock";
import Announcements from "./Announcements";
import Notes from "./Notes";
import TrackerModal from "./attendance/TrackerModal";
import ResultsModal from "./results/ResultsModal";
import Links from "./Links";

const BASE = { announcements: ANNOUNCEMENTS, notes: NOTES, links: LINKS, changes: SCHEDULE_CHANGES, timetable: TIMETABLE };
export default function Hub({ content }) {
  const [q, setQ] = useState("");
  const [sheet, setSheet] = useState(null);
  const [active, setActive] = useState("");
  const [tracker, setTracker] = useState(false);
  const [resultsOpen, setResultsOpen] = useState(false);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const openTracker = () => { setResultsOpen(false); history.pushState(null, "", "#attendance"); setTracker(true); };
  const closeTracker = () => { setTracker(false); if (location.hash === "#attendance") history.back(); };
  const openResults = () => { setTracker(false); history.pushState(null, "", "#results"); setResultsOpen(true); };
  const closeResults = () => { setResultsOpen(false); if (location.hash === "#results") history.back(); };
  const search = useRef(null);
  const { changes: liveChanges } = useExtraClasses();
  const liveContent = useLiveContent(content);
  const data = useMemo(() => {
    const base = buildData(BASE, liveContent, sheet);
    return mergeLiveChanges(base, liveChanges);
  }, [liveContent, sheet, liveChanges]);
  const query = q.trim().toLowerCase();

  useEffect(() => { loadSheet(BASE).then(setSheet); }, []);

  /* Account deep links open their own full-screen page; Back closes it. */
  useEffect(() => {
    const sync = () => {
      setTracker(location.hash === "#attendance");
      setResultsOpen(location.hash === "#results");
    };
    sync();
    addEventListener("hashchange", sync);
    addEventListener("popstate", sync);
    return () => { removeEventListener("hashchange", sync); removeEventListener("popstate", sync); };
  }, []);

  useEffect(() => {
    const onKey = e => {
      if (e.key === "/" && !/input|textarea/i.test(document.activeElement.tagName)) { e.preventDefault(); search.current?.focus(); }
    };
    addEventListener("keydown", onKey);
    const spy = new IntersectionObserver(es => es.forEach(e => e.isIntersecting && setActive(e.target.id)), { rootMargin: "-40% 0px -55% 0px" });
    NAV.forEach(([id]) => { const el = document.getElementById(id); if (el) spy.observe(el); });
    return () => { removeEventListener("keydown", onKey); spy.disconnect(); };
  }, []);

  return (
    <>
      <Background />

      <Header active={active} onOpenTracker={openTracker} onOpenResults={openResults} onOpenSchedule={() => setScheduleOpen(true)} />

      <main>
        <Hero q={q} setQ={setQ} search={search} onOpenTracker={openTracker} announcements={data.announcements} query={query} />

        <Section id="announcements" title="Announcements" icon={ic.announcements}><Announcements items={data.announcements} q={query} /></Section>
        <Section id="notes" title="Notes" icon={ic.notes}><Notes notes={data.notes} q={query} /></Section>
        <Section id="links" title="Quick Links" icon={ic.links}><Links links={data.links} q={query} /></Section>
      </main>

      <Footer />

      <ScheduleDock open={scheduleOpen} onToggle={() => setScheduleOpen(value => !value)} onClose={() => setScheduleOpen(false)} changes={data.changes} timetable={data.timetable} />
      <TrackerModal open={tracker} onClose={closeTracker} timetable={data.timetable} changes={data.changes} />
      <ResultsModal open={resultsOpen} onClose={closeResults} />
    </>
  );
}
