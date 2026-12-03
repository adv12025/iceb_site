"use client";
import { useEffect, useRef } from "react";
import Schedule from "./Schedule";
import { ic } from "./nav";

/* Floating schedule launcher. The full timetable lives in a non-modal, scrollable
   glass panel so the main page can give announcements the top content position. */
export default function ScheduleDock({ open, onToggle, onClose, changes, timetable }) {
  const box = useRef(null);
  const closeButton = useRef(null);

  useEffect(() => {
    if (!open) return;
    closeButton.current?.focus();
    const onKey = event => { if (event.key === "Escape") onClose(); };
    const onOutside = event => { if (!box.current?.contains(event.target)) onClose(); };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onOutside);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onOutside);
    };
  }, [open, onClose]);

  return (
    <div ref={box} className="fixed bottom-5 right-5 z-30 sm:bottom-6 sm:right-6">
      {open && (
        <section id="schedule" role="dialog" aria-label="Class schedule"
          className="fixed inset-x-3 bottom-24 top-24 flex animate-[ice-in_.22s_ease-out] flex-col overflow-hidden rounded-3xl border border-cyan-200/70 bg-card ring-1 ring-orange-300/20 shadow-[0_28px_90px_-20px_rgba(2,132,199,.45)] backdrop-blur-2xl dark:border-sky-200/15 sm:absolute sm:inset-auto sm:bottom-[calc(100%+1rem)] sm:right-0 sm:h-auto sm:max-h-[82vh] sm:w-[1000px] sm:max-w-[calc(100vw-3rem)]">
          <div className="flex items-center gap-3 border-b border-line bg-gradient-to-r from-sky-400/10 via-card to-orange-400/10 px-4 py-3 sm:px-5">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-sky-700 via-cyan-500 to-orange-500 text-white shadow-sm">
              <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{ic.schedule}</svg>
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="text-lg font-bold text-ink">Class Schedule</h2>
              <p className="text-xs text-mute">Live now, next class, and the full weekly timetable</p>
            </div>
            <button ref={closeButton} onClick={onClose} aria-label="Close class schedule"
              className="grid size-9 shrink-0 place-items-center rounded-xl border border-line bg-solid text-lg transition hover:bg-soft hover:text-accent">✕</button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-5">
            <Schedule changes={changes} timetable={timetable} />
          </div>
        </section>
      )}

      <button onClick={onToggle} aria-expanded={open} aria-controls="schedule"
        aria-label={open ? "Close class schedule" : "Open class schedule"} title={open ? "Close schedule" : "Class schedule"}
        className="group relative ml-auto grid size-15 place-items-center rounded-full border border-white/70 bg-gradient-to-br from-sky-700 via-cyan-500 to-orange-500 text-white shadow-[0_12px_45px_-8px_rgba(249,115,22,.6)] ring-4 ring-sky-200/35 transition duration-200 hover:-translate-y-1 hover:scale-105 hover:brightness-110 active:translate-y-0 active:scale-95 dark:border-sky-200/20 dark:ring-cyan-300/10">
        {open ? <span className="text-2xl font-light" aria-hidden>✕</span> : (
          <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>{ic.schedule}</svg>
        )}
        <span className="pointer-events-none absolute inset-1 rounded-full border border-white/30" aria-hidden />
      </button>
    </div>
  );
}
