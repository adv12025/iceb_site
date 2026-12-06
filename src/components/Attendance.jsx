"use client";
import { useEffect, useMemo, useState } from "react";
import { CAL } from "@/data/academic-calendar";
import { allStats, lastClassDayOnOrBefore } from "@/lib/attendance";
import { istNow } from "@/lib/schedule";
import { useAttendance } from "@/lib/useAttendance";
import { useAuth } from "@/lib/auth/AuthContext";
import DemoBanner from "./attendance/DemoBanner";
import Summary from "./attendance/Summary";
import DayMarker from "./attendance/DayMarker";
import CalendarGrid from "./attendance/CalendarGrid";
import SubjectStats from "./attendance/SubjectStats";
import KeyDates from "./attendance/KeyDates";
import DataTools from "./attendance/DataTools";

/* Attendance tracker: wires the pieces in ./attendance together.
   Logic lives in lib/attendance.js, storage in lib/useAttendance.js, dates in data/academic-calendar.js. */
export default function Attendance({ timetable, changes }) {
  const { user, status, openAuth } = useAuth();
  const att = useAttendance(CAL.minAttendance, user?.id);
  /* The clock is read only after mount: the page is pre-built, so a build-time "now" would be wrong and mismatch on hydration. */
  const [now, setNow] = useState(null);
  const [selected, setSelected] = useState(null);

  useEffect(() => {
    const n = istNow();
    setNow(n);
    setSelected(lastClassDayOnOrBefore(n.date));
    const t = setInterval(() => setNow(istNow()), 60_000);
    return () => clearInterval(t);
  }, []);

  const stats = useMemo(
    () => (now ? allStats(timetable, changes, att.marks, now, att.threshold) : null),
    [timetable, changes, att.marks, now, att.threshold]
  );
  /* The tracker is for logged-in students only. */
  if (status === "loading") return <div className="rounded-2xl border border-dashed border-line p-6 text-center text-mute">Checking your login…</div>;
  if (status === "out") {
    return (
      <div className="mx-auto mt-10 max-w-md rounded-2xl border border-line bg-card p-6 text-center sm:p-8">
        <div className="mb-3 text-3xl">🔒</div>
        <h3 className="mb-2 text-xl font-semibold text-ink">Log in to use the Attendance Tracker</h3>
        <p className="mb-5 text-sm leading-relaxed text-mute">Your marks are saved under your own account. Log in with your roll number and the password the CR gave you.</p>
        <button onClick={() => openAuth("login")} className="rounded-lg bg-blue-600 px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 dark:bg-blue-500 dark:text-slate-950 dark:hover:bg-blue-400">Log in</button>
      </div>
    );
  }
  if (!stats || !selected) return <div className="rounded-2xl border border-dashed border-line p-6 text-center text-mute">Loading tracker…</div>;
  const { per, overall } = stats;

  return (
    <>
      <DemoBanner user={user} sync={att.sync} retrySync={att.retrySync} />
      <Summary overall={overall} now={now} threshold={att.threshold} />
      <div className="mb-6 grid gap-4 lg:grid-cols-[1.1fr_1fr]">
        <DayMarker date={selected} setDate={setSelected} timetable={timetable} changes={changes} marks={att.marks} official={att.official} now={now} />
        <CalendarGrid selected={selected} setSelected={setSelected} timetable={timetable} changes={changes} marks={att.marks} now={now} />
      </div>
      <div className="mb-6">
        <div className="mb-3">
          <h3 className="text-lg font-semibold text-ink">Attendance by subject</h3>
          <p className="mt-1 text-sm text-mute">Your progress and what to focus on next.</p>
        </div>
        <SubjectStats per={per} threshold={att.threshold} />
      </div>
      <div className="grid items-stretch gap-4 lg:grid-cols-[1fr_1.2fr]">
        <KeyDates now={now} />
        <DataTools att={att} />
      </div>
      <p className="mt-4 rounded-lg border border-line bg-card px-4 py-3 text-xs leading-relaxed text-mute">
        This tracker is view-only: your CR records and corrects every class. Each timetable entry counts once (a lab block counts once);
        past classes without a record count as missed; &quot;Not held&quot; removes a class from the totals. The {att.threshold}% limit is a display preference. Check your department&apos;s rule.
      </p>
    </>
  );
}
