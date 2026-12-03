import { LIVE } from "./auth/config";

/* Personal remote attendance: read the signed-in student's marks and save only
   their warning threshold. Attendance marks are written exclusively by CR RPCs.
   Every function throws on failure; useAttendance decides what to show. */
export const REMOTE = LIVE;

const db = async () => (await import("./auth/supabaseClient")).supabase;
const PAGE = 1000;     // Supabase returns at most 1000 rows per request

const must = ({ error, data }) => { if (error) throw new Error(error.message); return data; };

export async function loadRemote() {
  const sb = await db();
  const marks = {};
  const official = [];
  for (let from = 0; ; from += PAGE) {
    const rows = must(await sb.from("attendance_marks").select("session_id,status,is_official").order("session_id").range(from, from + PAGE - 1));
    rows.forEach(r => {
      marks[r.session_id] = r.status;
      if (r.is_official) official.push(r.session_id);
    });
    if (rows.length < PAGE) break;
  }
  const s = must(await sb.from("attendance_settings").select("threshold").maybeSingle());
  return { marks, official, threshold: s?.threshold ?? null };
}

/* Students only read attendance_marks; the CR writes through the secure admin RPC. */

export async function saveThreshold(userId, threshold) {
  const sb = await db();
  must(await sb.from("attendance_settings").upsert({ user_id: userId, threshold, updated_at: new Date().toISOString() }, { onConflict: "user_id" }));
}
