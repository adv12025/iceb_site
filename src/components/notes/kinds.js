import { NOTE_GROUPS } from "@/data/note-groups";

/* Everything about WHAT KINDS of material exist (slides, notes, PYQs...) lives here.
   To add a new kind: add one line to KINDS. Unknown types from the admin or Sheet still work (shown under their own name). */
export const KINDS = {
  slides: { label: "Slides", icon: "🖥️" },
  notes: { label: "Notes", icon: "📝" },
  pyq: { label: "Previous year papers", icon: "📄" },
  assignment: { label: "Assignments", icon: "✏️" },
  lab: { label: "Lab", icon: "🧪" },
  other: { label: "Other", icon: "📁" },
};
const ORDER = Object.keys(KINDS);

const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
export const kindMeta = k => KINDS[k] || { label: cap(k), icon: "📁" };

/* items -> [{ kind, label, icon, items }] in a fixed, sensible order */
export function groupByKind(items) {
  const m = new Map();
  for (const i of items) {
    const k = (i.type || "other").toLowerCase();
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(i);
  }
  const rank = k => (ORDER.includes(k) ? ORDER.indexOf(k) : ORDER.length);
  return [...m.keys()]
    .sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))
    .map(kind => ({ kind, ...kindMeta(kind), items: m.get(kind) }));
}

/* ---- slides / handwritten notes: CT1 or CT2, then configurable units ---- */
function cycleOf(item) {
  const value = (NOTE_GROUPS[item.id]?.cycle || item.cycle || "").trim().toUpperCase().replace(/[ _-]+/g, " ");
  if (/^(CT 1|CYCLE TEST 1)$/.test(value)) return "CT1";
  if (/^(CT 2|CYCLE TEST 2)$/.test(value)) return "CT2";
  if (/^(END SEM|ENDSEM|END SEMESTER)$/.test(value)) return "End Sem";
  return "CT1"; // existing/untagged classroom material starts in CT1 by default
}

function unitOf(item) {
  const explicit = (NOTE_GROUPS[item.id]?.unit || item.unit || "").trim();
  if (explicit) return explicit;
  const match = (item.title || "").match(/\bunit[\s_-]*(\d+)(?:\s*(?:-|–|&|and)\s*(?:unit[\s_-]*)?(\d+))?\b/i);
  if (match?.[2]) return `Units ${match[1]}–${match[2]}`;
  if (match?.[1]) return `Unit ${match[1]}`;
  return "Unsorted";
}

export function groupByCourseMaterial(items) {
  const cycles = new Map();
  for (const item of items) {
    const cycle = cycleOf(item), unit = unitOf(item);
    if (!cycles.has(cycle)) cycles.set(cycle, new Map());
    const units = cycles.get(cycle);
    if (!units.has(unit)) units.set(unit, []);
    units.get(unit).push(item);
  }
  const cycleNames = ["CT1", "CT2", ...(cycles.has("End Sem") ? ["End Sem"] : [])];
  return cycleNames.map(cycle => {
    const units = cycles.get(cycle) || new Map();
    return {
      cycle,
      items: [...units.values()].flat(),
      units: [...units.entries()]
        .sort(([a], [b]) => (a === "Unsorted") - (b === "Unsorted") || a.localeCompare(b, undefined, { numeric: true }))
        .map(([label, unitItems]) => ({ label, items: unitItems })),
    };
  });
}

export const courseSearchText = item => `${item.title || ""} ${item.type || ""} ${cycleOf(item)} ${unitOf(item)}`.toLowerCase();

/* ---- previous year papers: split by exam so 12 PDFs are not one long list ---- */
const EXAMS = [
  ["Cycle Test 1", /(cycle\s*test|ct)[\s-]*(1|i)\b/i],
  ["Cycle Test 2", /(cycle\s*test|ct)[\s-]*(2|ii)\b/i],
  ["Quiz / Assessment", /quiz|assessment/i],
  ["End Sem", /end\s*sem|final/i],
];
export const examOf = title => (EXAMS.find(([, re]) => re.test(title)) || ["Other"])[0];

export function groupByExam(items) {
  const order = [...EXAMS.map(e => e[0]), "Other"];
  const m = new Map();
  for (const i of items) {
    const e = examOf(i.title || "");
    if (!m.has(e)) m.set(e, []);
    m.get(e).push(i);
  }
  return order.filter(e => m.has(e)).map(label => ({ label, items: m.get(label) }));
}

/* "PYQ Physics Final - 22 Dec 2025" under the Physics card -> "Final - 22 Dec 2025" (display only) */
export function shortTitle(title, subject) {
  let s = (title || "").replace(/^pyq[\s:-]*/i, "");
  if (subject && s.toLowerCase().startsWith(subject.toLowerCase())) s = s.slice(subject.length).replace(/^[\s:-]+/, "");
  return s || title;
}
