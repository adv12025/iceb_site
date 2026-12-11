import { LIVE } from "@/lib/auth/config";

const array = value => Array.isArray(value) ? value : [];
const text = value => typeof value === "string" ? value : "";
const id = value => typeof value === "string" && /^[a-z0-9]{6,40}$/.test(value) ? value : null;

function announcement(row) {
  if (!row || typeof row !== "object" || !id(row.id) || !text(row.title).trim()) return null;
  return {
    id: row.id,
    date: text(row.date),
    tag: text(row.tag) || "academic",
    pinned: row.pinned === true,
    title: text(row.title),
    body: text(row.body),
    link: text(row.link),
    ...(text(row.linkLabel) ? { linkLabel: text(row.linkLabel) } : {}),
    ...(text(row.contacts) ? { contacts: text(row.contacts) } : {}),
    ...(text(row.achievements) ? { achievements: text(row.achievements) } : {}),
    ...(text(row.clubId) ? { clubId: text(row.clubId) } : {}),
    ...(text(row.eventDate) ? { eventDate: text(row.eventDate) } : {}),
    ...(text(row.eventTime) ? { eventTime: text(row.eventTime) } : {}),
    ...(text(row.venue) ? { venue: text(row.venue) } : {}),
  };
}

function note(row) {
  if (!row || typeof row !== "object" || !id(row.id) || !text(row.title).trim() || !text(row.url).trim()) return null;
  return {
    id: row.id,
    semester: text(row.semester),
    subject: text(row.subject),
    code: text(row.code),
    type: text(row.type) || "notes",
    title: text(row.title),
    url: text(row.url),
    ...(text(row.cycle) ? { cycle: text(row.cycle) } : {}),
    ...(text(row.unit) ? { unit: text(row.unit) } : {}),
  };
}

function link(row) {
  if (!row || typeof row !== "object" || !id(row.id) || !text(row.name).trim() || !text(row.url).trim()) return null;
  return {
    id: row.id,
    group: text(row.group) || "Links",
    icon: text(row.icon) || "🔗",
    name: text(row.name),
    desc: text(row.desc),
    url: text(row.url),
  };
}

function archive(row) {
  if (!row || typeof row !== "object" || !id(row.id) || !text(row.title).trim()) return null;
  return {
    id: row.id,
    type: text(row.type) || "other",
    title: text(row.title),
    year: text(row.year),
    semester: text(row.semester),
    exam: text(row.exam),
    date: text(row.date),
    url: text(row.url),
    status: text(row.status) || "archived",
  };
}

/* Rebuild exactly the public content shape the site already uses. Unknown
   fields are dropped so a bad row can never reach the UI. */
export function normalizeContent(value) {
  const source = value && typeof value === "object" ? value : {};
  return {
    initialized: source.initialized === true,
    announcements: array(source.announcements).map(announcement).filter(Boolean),
    notes: array(source.notes).map(note).filter(Boolean),
    links: array(source.links).map(link).filter(Boolean),
    archives: array(source.archives).map(archive).filter(Boolean),
    timetable: source.timetable && typeof source.timetable === "object" && !Array.isArray(source.timetable)
      ? source.timetable
      : null,
  };
}

/* Returns null when the live backend is not configured or has not been
   initialized yet, so the site keeps its built-in/static content. */
export async function fetchLiveContent() {
  if (!LIVE) return null;
  const { supabase } = await import("@/lib/auth/supabaseClient");
  const { data, error } = await supabase.rpc("get_public_content");
  if (error) throw error;
  const content = normalizeContent(data);
  return content.initialized ? content : null;
}
