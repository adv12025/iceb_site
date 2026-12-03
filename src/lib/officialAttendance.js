"use client";

/* Browser-only mirror of official attendance for demo accounts. Live attendance is
   stored and locked in Supabase instead (see attendanceRemote.js). */
const KEY = "iceb-official-attendance-v1";

export function readOfficialAttendance() {
  try {
    const value = JSON.parse(localStorage.getItem(KEY) || "null");
    return value && typeof value === "object" ? value : {};
  } catch {
    return {};
  }
}

export function writeOfficialAttendance(records) {
  localStorage.setItem(KEY, JSON.stringify(records));
}

/* Return one demo user's official marks, keyed by the same session IDs as the tracker. */
export function officialAttendanceFor(userId) {
  const marks = {};
  if (!userId) return marks;
  for (const [sessionId, record] of Object.entries(readOfficialAttendance())) {
    const status = record?.marks?.[userId];
    if (status === "P" || status === "A") marks[sessionId] = status;
  }
  return marks;
}
