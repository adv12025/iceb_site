import { LIVE } from "./auth/config";

const DEMO_KEY = "iceb-extra-classes-v1";
const DEMO_CANCELLATIONS_KEY = "iceb-class-cancellations-v1";
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const validDate = value => DATE.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;

export function normalizeExtraClass(input) {
  return {
    date: input.date || "",
    course: (input.course || "").trim(),
    start: input.start || "",
    end: input.end || "",
    note: (input.note || "").trim(),
    trackerOnly: !!input.trackerOnly,
  };
}

export function validateExtraClass(input) {
  const value = normalizeExtraClass(input);
  if (!validDate(value.date)) return "Choose a valid date.";
  if (!value.course || value.course.length > 80) return "Enter a class name between 1 and 80 characters.";
  if (/[\r\n]/.test(value.course)) return "Class name must be a single line.";
  if (!TIME.test(value.start) || !TIME.test(value.end)) return "Choose valid whole-minute start and end times.";
  if (value.end <= value.start) return "End time must be after the start time.";
  if (value.note.length > 200) return "The note must be 200 characters or fewer.";
  return "";
}

export function normalizeCancellation(input) {
  return { date: input.date || "", course: (input.course || "").trim() || "*", note: (input.note || "").trim(), action: "cancelled" };
}

export function validateCancellation(input) {
  const value = normalizeCancellation(input);
  if (!validDate(value.date)) return "Choose a valid date.";
  if (!value.course || value.course.length > 80 || /[\r\n]/.test(value.course)) return "Choose a valid course or entire-day holiday.";
  if (value.note.length > 200) return "The note must be 200 characters or fewer.";
  return "";
}

function fromExtraRow(row) {
  return {
    id: row.id,
    date: row.date,
    course: row.course,
    action: "extra",
    start: (row.start_time || row.start || "").slice(0, 5),
    end: (row.end_time || row.end || "").slice(0, 5),
    note: row.note || "",
    trackerOnly: !!(row.tracker_only ?? row.trackerOnly),
  };
}

const fromCancellationRow = row => ({ id: row.id, date: row.date, course: row.course, note: row.note || "", action: "cancelled" });
const readDemo = key => {
  try { const rows = JSON.parse(localStorage.getItem(key) || "[]"); return Array.isArray(rows) ? rows : []; }
  catch { return []; }
};
const writeDemo = (key, rows) => localStorage.setItem(key, JSON.stringify(rows));

export const readDemoExtraClasses = () => readDemo(DEMO_KEY);
export const writeDemoExtraClasses = rows => writeDemo(DEMO_KEY, rows);
export const readDemoCancellations = () => readDemo(DEMO_CANCELLATIONS_KEY);
export const writeDemoCancellations = rows => writeDemo(DEMO_CANCELLATIONS_KEY, rows);

/* Merge static and live schedule sources without rendering the same logical
   extra class or no-class declaration twice. */
export function mergeLiveChanges(base, liveChanges) {
  const slot = c => c.action === "extra" ? `extra|${c.date}|${c.start}|${c.course}` : `${c.action}|${c.date}|${c.course}`;
  const seen = new Set(base.changes.filter(c => c.action === "extra" || c.action === "cancelled").map(slot));
  const additions = liveChanges.filter(c => {
    const key = slot(c);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return { ...base, changes: [...base.changes, ...additions] };
}

/* Public schedule data. Audit fields are neither selected nor exposed by the DB. */
export async function loadExtraClasses() {
  if (!LIVE) return readDemoExtraClasses();
  const { supabase } = await import("./auth/supabaseClient");
  const { data, error } = await supabase
    .from("extra_classes")
    .select("id,date,course,start_time,end_time,note,tracker_only")
    .order("date")
    .order("start_time");
  if (error) throw new Error(error.message);
  return (data || []).map(fromExtraRow);
}

export async function loadClassCancellations() {
  if (!LIVE) return readDemoCancellations();
  const { supabase } = await import("./auth/supabaseClient");
  const { data, error } = await supabase
    .from("class_cancellations")
    .select("id,date,course,note")
    .order("date")
    .order("course");
  if (error) throw new Error(error.message);
  return (data || []).map(fromCancellationRow);
}
