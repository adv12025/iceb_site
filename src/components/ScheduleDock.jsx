"use client";
import { useEffect, useRef } from "react";
import Schedule from "./Schedule";
import { ic } from "./nav";

/* Floating schedule launcher. The full timetable lives in a non-modal, scrollable
   surface panel so the main page can give announcements the top content position. */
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
          className="fixed inset-x-3 bottom-24 top-24 flex animate-[ice-in_.22s_ease-out] flex-col overflow-hidden rounded-2xl border border-line bg-solid shadow-sm sm:absolute sm:inset-auto sm:bottom-[calc(100%+1rem)] sm:right-0 sm:h-auto sm:max-h-[82vh] sm:w-[1000px] sm:max-w-[calc(100vw-3rem)]">
          <div className="flex items-center gap-3 border-b border-line bg-solid px-4 py-3 sm:px-5">
            <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-blue-600/20 bg-blue-600/[0.07] text-blue-700 dark:text-blue-300">
              <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{ic.schedule}</svg>
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="text-base font-semibold text-ink">Class Schedule</h2>
              <p className="mt-0.5 text-xs text-mute">Live now, next class, and the full weekly timetable</p>
            </div>
            <button ref={closeButton} onClick={onClose} aria-label="Close class schedule"
              className="grid size-9 shrink-0 place-items-center rounded-lg border border-line bg-solid text-lg transition hover:bg-soft hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">✕</button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-5">
            <Schedule changes={changes} timetable={timetable} />
          </div>
        </section>
      )}

      <button onClick={onToggle} aria-expanded={open} aria-controls="schedule"
        aria-label={open ? "Close class schedule" : "Open class schedule"} title={open ? "Close schedule" : "Class schedule"}
        className="ml-auto grid size-14 place-items-center rounded-2xl border border-blue-700 bg-blue-600 text-white shadow-sm transition hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 active:bg-blue-800 dark:border-blue-400 dark:bg-blue-500 dark:text-slate-950 dark:hover:bg-blue-400">
        {open ? <span className="text-xl font-normal" aria-hidden>✕</span> : (
          <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>{ic.schedule}</svg>
        )}
      </button>
    </div>
  );
}
