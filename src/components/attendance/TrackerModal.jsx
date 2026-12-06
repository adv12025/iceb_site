"use client";
import { useEffect } from "react";
import Attendance from "../Attendance";

/* Full-screen page for the tracker, opened from the button. Closes with the X, the Esc key or the browser Back button.
   Deep link: add #attendance to the address to open it directly. */
export default function TrackerModal({ open, onClose, timetable, changes }) {
  useEffect(() => {
    if (!open) return;
    const onKey = e => e.key === "Escape" && onClose();
    addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";                 // page behind does not scroll
    return () => { removeEventListener("keydown", onKey); document.body.style.overflow = prev; };
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div role="dialog" aria-modal="true" aria-label="Attendance tracker" className="fixed inset-0 z-40 overflow-y-auto bg-solid">
      <div className="sticky top-0 z-10 border-b border-line bg-solid">
        <div className="mx-auto flex max-w-[1080px] items-center gap-3 px-3 py-3 sm:px-5">
          <button onClick={onClose} className="flex items-center gap-1.5 rounded-lg border border-line bg-solid px-3.5 py-2 text-sm font-semibold transition hover:bg-soft hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">← Back to hub</button>
          <b className="ml-1 hidden text-base font-semibold text-ink min-[420px]:block">Attendance Tracker</b>
          <button onClick={onClose} aria-label="Close attendance tracker" className="ml-auto grid size-9 place-items-center rounded-lg border border-line bg-solid text-lg transition hover:bg-soft hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">✕</button>
        </div>
      </div>
      <div className="mx-auto max-w-[1080px] px-3 py-5 sm:px-5 sm:py-6">
        <Attendance timetable={timetable} changes={changes} />
      </div>
    </div>
  );
}
