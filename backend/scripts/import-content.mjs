#!/usr/bin/env node
/* One-time import of src/data/content.json into Supabase (migration 0012).

   Usage (inside the backend folder):
     node scripts/import-content.mjs            dry run: shows what would be imported
     node scripts/import-content.mjs --apply    really upsert the rows + timetable

   Safe to run twice: items are upserted by id and nothing is deleted. */
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const backend = join(here, "..");
const repo = join(backend, "..");
const contentFile = join(repo, "src", "data", "content.json");
const envFile = join(backend, ".env.local");
const APPLY = process.argv.includes("--apply");

function loadEnv() {
  const env = { ...process.env };
  if (existsSync(envFile)) {
    for (const line of readFileSync(envFile, "utf8").split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
      if (m && !line.trim().startsWith("#")) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
  }
  return env;
}

const env = loadEnv();
const URL_ = (env.SUPABASE_URL || "").replace(/\/+$/, "");
const KEY = env.SUPABASE_SECRET_KEY || "";
const die = msg => { console.error("\n" + msg); process.exit(1); };

if (!existsSync(contentFile)) die(`Missing content file: ${contentFile}`);
if (APPLY && (!URL_ || !KEY)) die("Put SUPABASE_URL and SUPABASE_SECRET_KEY in backend/.env.local first.");

let content;
try { content = JSON.parse(readFileSync(contentFile, "utf8")); }
catch (e) { die(`content.json is not valid JSON: ${e.message}`); }

const tables = [
  ["note", content.notes || []],
  ["announcement", content.announcements || []],
  ["link", content.links || []],
  ["archive", content.archives || []],
];

const rows = [];
for (const [kind, items] of tables) {
  for (const item of items) {
    if (!item || typeof item.id !== "string" || !item.id) {
      console.warn(`  skip one ${kind}: missing id`);
      continue;
    }
    const { id, ...data } = item;
    rows.push({ id, kind, data });
  }
}

console.log(`content.json: ${tables.map(([kind, items]) => `${items.length} ${kind}${items.length === 1 ? "" : "s"}`).join(", ")}`);
console.log(`timetable override: ${content.timetable ? "yes" : "no"}`);
console.log(`importable rows: ${rows.length}`);

if (!APPLY) {
  console.log("\nDRY RUN: nothing was written. Re-run with --apply to import.");
  process.exit(0);
}

const headers = {
  apikey: KEY,
  Authorization: `Bearer ${KEY}`,
  "Content-Type": "application/json",
};

async function rest(path, options = {}) {
  const res = await fetch(`${URL_}/rest/v1/${path}`, { ...options, headers: { ...headers, ...(options.headers || {}) } });
  const text = await res.text();
  if (!res.ok) throw new Error(`${res.status} ${text || res.statusText}`);
  return text;
}

for (let i = 0; i < rows.length; i += 50) {
  await rest("content_items?on_conflict=id", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify(rows.slice(i, i + 50)),
  });
  console.log(`  imported ${Math.min(i + 50, rows.length)}/${rows.length}`);
}

const settings = [{ key: "content_initialized", value: true }];
if (content.timetable) settings.push({ key: "timetable", value: content.timetable });
await rest("content_settings?on_conflict=key", {
  method: "POST",
  headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
  body: JSON.stringify(settings),
});

console.log(`\nDone. ${rows.length} content rows and ${settings.length} setting(s) are now in Supabase.`);
