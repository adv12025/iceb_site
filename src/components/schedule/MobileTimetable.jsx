"use client";
import { useState } from "react";
import { FACULTY } from "@/data/timetable";
import { hhmm, toMin } from "@/lib/schedule";
import { cx } from "../ui";

const SHORT = { Monday: "Mon", Tuesday: "Tue", Wednesday: "Wed", Thursday: "Thu", Friday: "Fri", Saturday: "Sat", Sunday: "Sun" };

/* Dedicated small-screen agenda: one day at a time and comfortably tappable
   class cards, instead of shrinking/scrolling the desktop timetable grid. */
export default function MobileTimetable({ timetable, now }) {
  const days = Object.keys(timetable);
  const [picked, setPicked] = useState(null);
  const selected = days.includes(picked) ? picked : days.includes(now?.day) ? now.day : days[0];
  const classes = [...(timetable[selected] || [])].sort((a, b) => toMin(a.start) - toMin(b.start));

  return (
    <div className="lg:hidden">
      <div className="grid grid-cols-5 gap-1 rounded-2xl border border-line bg-card p-1.5 shadow-sm" aria-label="Choose timetable day">
        {days.map(day => {
          const today = now?.day === day;
          return (
            <button key={day} onClick={() => setPicked(day)} aria-pressed={selected === day}
              className={cx("relative rounded-xl px-1 py-2.5 text-xs font-bold transition min-[380px]:text-sm",
                selected === day ? "bg-gradient-to-br from-sky-600 via-blue-500 to-blue-700 text-white shadow-[0_8px_24px_-10px_rgba(37,99,235,.5)] dark:from-blue-950 dark:via-blue-800 dark:to-sky-600" : "text-mute hover:bg-soft hover:text-ink")}>
              {SHORT[day] || day.slice(0, 3)}
              {today && <span className={cx("absolute right-1.5 top-1.5 size-1.5 rounded-full", selected === day ? "bg-white" : "bg-cyan-400")} aria-label="Today" />}
            </button>
          );
        })}
      </div>

      <div className="mb-2 mt-4 flex items-end justify-between gap-3 px-1">
        <div>
          <h3 className="font-bold text-ink">{selected}&apos;s classes</h3>
          {selected === now?.day && <p className="mt-0.5 text-xs font-medium text-cyan-600 dark:text-cyan-300">Today</p>}
        </div>
        <span className="text-xs text-mute">{classes.length} {classes.length === 1 ? "class" : "classes"}</span>
      </div>

      {classes.length ? (
        <ol className="grid gap-2.5">
          {classes.map(c => {
            const live = now?.day === selected && now.min >= toMin(c.start) && now.min < toMin(c.end);
            const finished = now?.day === selected && now.min >= toMin(c.end);
            return (
              <li key={`${c.start}-${c.course}`} className={cx("relative flex gap-3 rounded-2xl border bg-card p-3.5 shadow-sm backdrop-blur",
                live ? "border-emerald-400/60 ring-2 ring-emerald-400/10" : "border-line", finished && !live && "opacity-60")}>
                <div className="w-[64px] shrink-0 border-r border-line pr-3 text-left">
                  <b className="block text-sm tabular-nums text-ink">{hhmm(c.start)}</b>
                  <span className="mt-0.5 block text-xs tabular-nums text-mute">{hhmm(c.end)}</span>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start gap-2">
                    <b className="min-w-0 flex-1 text-sm leading-snug text-ink">{c.course}</b>
                    {live && <span className="shrink-0 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-emerald-500">Now</span>}
                  </div>
                  {FACULTY[c.course] && <p className="mt-1.5 text-xs leading-relaxed text-mute">{FACULTY[c.course]}</p>}
                </div>
              </li>
            );
          })}
        </ol>
      ) : (
        <div className="rounded-2xl border border-dashed border-line bg-card/60 p-6 text-center text-sm text-mute">No classes on {selected}.</div>
      )}
    </div>
  );
}
