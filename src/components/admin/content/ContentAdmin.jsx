"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/lib/auth/AuthContext";
import { NOTES } from "@/data/notes";
import { LINKS } from "@/data/links";
import { ANNOUNCEMENT_TAGS } from "@/data/announcements";
import { CLUBS } from "@/data/clubs";
import { TIMETABLE } from "@/data/timetable";
import { normalizeContent } from "@/lib/liveContent";
import { cx } from "@/components/ui";

const field = "w-full rounded-lg border border-line bg-solid px-3 py-2 text-sm text-ink outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 dark:focus:border-sky-400";
const button = "rounded-xl border border-line bg-solid px-3.5 py-2 text-sm font-semibold text-accent transition hover:bg-soft disabled:cursor-not-allowed disabled:opacity-50";
const primary = "rounded-xl bg-gradient-to-br from-indigo-600 to-violet-500 px-5 py-2.5 text-sm font-bold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50 dark:from-blue-800 dark:to-sky-600";
const danger = "rounded-lg border border-rose-500/30 px-2.5 py-1 text-xs font-semibold text-rose-400 transition hover:bg-rose-500/10 disabled:opacity-40";

const TABS = {
  announcements: "📢 Announcements",
  notes: "📘 Notes / PPT",
  links: "🔗 Links",
  timetable: "📅 Weekly timetable",
  archive: "🗄️ Archive",
};
const NOTE_TYPES = ["notes", "slides", "pyq", "assignment", "lab", "other"];
const ARCHIVE_TYPES = ["paper", "slides", "announcement", "notice", "other"];
const ARCHIVE_STATUSES = ["archived", "retired"];
const YEARS = ["2026-27", "2025-26", "2024-25"];
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const today = () => new Date().toISOString().slice(0, 10);

function Section({ title, hint, children }) {
  return (
    <section className="rounded-2xl border border-line bg-card p-4 shadow-card sm:p-5">
      <h2 className="text-lg font-bold text-ink">{title}</h2>
      {hint && <p className="mt-1 text-sm leading-relaxed text-mute">{hint}</p>}
      <div className="mt-4 grid gap-3">{children}</div>
    </section>
  );
}

function Label({ label, children }) {
  return <label className="grid gap-1 text-xs font-semibold text-mute">{label}{children}</label>;
}

function ItemList({ title, items, line, onDelete }) {
  return (
    <div className="rounded-xl border border-line bg-solid p-3.5">
      <h3 className="text-[11px] font-bold uppercase tracking-wide text-mute">{title} · {items.length}</h3>
      {items.length ? (
        <div className="mt-2 grid gap-1">
          {items.map(item => {
            const [main, sub] = line(item);
            return (
              <div key={item.id} className="flex items-center justify-between gap-3 border-t border-line py-2 first:border-t-0">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-ink">{main}</p>
                  {sub && <p className="truncate text-[11px] text-mute">{sub}</p>}
                </div>
                <button type="button" onClick={() => onDelete(item)} className={danger}>Delete</button>
              </div>
            );
          })}
        </div>
      ) : <p className="mt-1 text-sm text-mute">Nothing yet.</p>}
    </div>
  );
}

function AnnouncementsPanel({ content, reload, notify }) {
  const { addContentItem, deleteContentItem } = useAuth();
  const [form, setForm] = useState({ title: "", body: "", date: today(), tag: ANNOUNCEMENT_TAGS[0]?.value || "academic", pinned: false, link: "", linkLabel: "", contacts: "", achievements: "", clubId: "", eventDate: "", eventTime: "", venue: "" });
  const [busy, setBusy] = useState(false);
  const set = (key, value) => setForm(current => ({ ...current, [key]: value }));

  const save = async event => {
    event.preventDefault();
    setBusy(true);
    try {
      let link = form.link.trim();
      if (link && !/^https?:\/\//i.test(link)) {
        if (/^[a-z0-9-]+(\.[a-z0-9-]+)+([/?].*)?$/i.test(link)) link = "https://" + link;
      }
      await addContentItem("announcement", {
        title: form.title, body: form.body, date: form.date, tag: form.tag, pinned: form.pinned,
        link, linkLabel: form.linkLabel, contacts: form.contacts, achievements: form.achievements,
        clubId: form.clubId, eventDate: form.eventDate, eventTime: form.eventTime, venue: form.venue,
      });
      setForm(current => ({ ...current, title: "", body: "", link: "", linkLabel: "", contacts: "", achievements: "", pinned: false, eventDate: "", eventTime: "", venue: "" }));
      notify("Announcement published.");
      await reload();
    } catch (reason) { notify(reason.message, true); }
    finally { setBusy(false); }
  };

  const remove = async item => {
    if (!confirm(`Delete "${item.title}"?`)) return;
    try { await deleteContentItem("announcement", item.id); notify("Announcement deleted."); await reload(); }
    catch (reason) { notify(reason.message, true); }
  };

  return (
    <div className="grid gap-4">
      <Section title="New announcement" hint="Published instantly on the hub and in the club feed when a club is attached.">
        <form onSubmit={save} className="grid gap-3">
          <Label label="Title"><input className={field} value={form.title} onChange={e => set("title", e.target.value)} required /></Label>
          <Label label="Info / details"><textarea className={field} rows={4} value={form.body} onChange={e => set("body", e.target.value)} /></Label>
          <div className="grid gap-3 sm:grid-cols-2">
            <Label label="Link (optional)"><input className={field} value={form.link} onChange={e => set("link", e.target.value)} placeholder="https://" /></Label>
            <Label label="Link button text"><input className={field} value={form.linkLabel} onChange={e => set("linkLabel", e.target.value)} /></Label>
          </div>
          <Label label="Contacts (one per line)"><textarea className={field} rows={3} value={form.contacts} onChange={e => set("contacts", e.target.value)} /></Label>
          <div className="grid gap-3 sm:grid-cols-2">
            <Label label="Type"><select className={field} value={form.tag} onChange={e => set("tag", e.target.value)}>{ANNOUNCEMENT_TAGS.map(tag => <option key={tag.value} value={tag.value}>{tag.label}</option>)}</select></Label>
            <Label label="Club (optional)"><select className={field} value={form.clubId} onChange={e => set("clubId", e.target.value)}><option value="">General — no club</option>{CLUBS.map(club => <option key={club.id} value={club.id}>{club.name}</option>)}</select></Label>
          </div>
          <Label label="Achievements (optional)"><textarea className={field} rows={3} value={form.achievements} onChange={e => set("achievements", e.target.value)} /></Label>
          <div className="grid gap-3 sm:grid-cols-2">
            <Label label="Posted on"><input className={field} type="date" value={form.date} onChange={e => set("date", e.target.value)} required /></Label>
            <label className="mt-5 flex items-center gap-2 text-sm text-ink"><input type="checkbox" checked={form.pinned} onChange={e => set("pinned", e.target.checked)} className="size-4" /> Pin to top</label>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <Label label="Event date"><input className={field} type="date" value={form.eventDate} onChange={e => set("eventDate", e.target.value)} /></Label>
            <Label label="Event time"><input className={field} value={form.eventTime} onChange={e => set("eventTime", e.target.value)} placeholder="5:00 PM" /></Label>
            <Label label="Venue"><input className={field} value={form.venue} onChange={e => set("venue", e.target.value)} /></Label>
          </div>
          <button type="submit" disabled={busy} className={primary}>{busy ? "Publishing…" : "Publish announcement"}</button>
        </form>
      </Section>
      <ItemList
        title="Published announcements"
        items={content.announcements}
        onDelete={remove}
        line={item => [item.title, `${item.date} · ${item.tag}${item.pinned ? " · pinned" : ""}${item.clubId ? ` · ${item.clubId}` : ""}`]}
      />
    </div>
  );
}

function NotesPanel({ content, reload, notify }) {
  const { addContentItem, deleteContentItem, uploadContentFile } = useAuth();
  const [form, setForm] = useState({ semester: "Semester 1", subject: "", code: "", type: "notes", title: "", cycle: "CT1", unit: "", url: "" });
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const fileInput = useRef(null);
  const set = (key, value) => setForm(current => ({ ...current, [key]: value }));

  const subjects = useMemo(() => {
    const map = new Map();
    for (const semester of NOTES) {
      for (const subject of semester.subjects) map.set(`${semester.semester}\u0000${subject.name}`, { semester: semester.semester, name: subject.name, code: subject.code });
    }
    for (const note of content.notes) {
      const key = `${note.semester}\u0000${note.subject}`;
      if (!map.has(key)) map.set(key, { semester: note.semester, name: note.subject, code: note.code });
    }
    return [...map.values()];
  }, [content.notes]);

  const pickSubject = name => {
    const found = subjects.find(subject => subject.name === name);
    setForm(current => ({ ...current, subject: name, code: found?.code || "" }));
  };

  const pickFile = selected => {
    setFile(selected || null);
    if (selected && !form.title) set("title", selected.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " "));
  };

  const save = async event => {
    event.preventDefault();
    if (!file && !form.url.trim()) { notify("Choose a file or paste a link.", true); return; }
    setBusy(true);
    try {
      const url = file ? await uploadContentFile(file, "notes") : form.url.trim();
      await addContentItem("note", {
        semester: form.semester, subject: form.subject, code: form.code, type: form.type,
        title: form.title, url,
        ...(form.type === "notes" || form.type === "slides" ? { cycle: form.cycle, unit: form.unit } : {}),
      });
      setFile(null);
      if (fileInput.current) fileInput.current.value = "";
      setForm(current => ({ ...current, title: "", subject: "", url: "", unit: "" }));
      notify("Note published.");
      await reload();
    } catch (reason) { notify(reason.message, true); }
    finally { setBusy(false); }
  };

  const remove = async item => {
    if (!confirm(`Delete "${item.title}"?`)) return;
    try { await deleteContentItem("note", item.id); notify("Note deleted."); await reload(); }
    catch (reason) { notify(reason.message, true); }
  };

  const needsUnit = form.type === "notes" || form.type === "slides";

  return (
    <div className="grid gap-4">
      <Section title="Upload notes / slides / paper" hint="PDF, PowerPoint, Word or image up to 50 MB. Files are stored privately from the site but publicly readable, like the existing notes.">
        <form onSubmit={save} className="grid gap-3">
          <label className="cursor-pointer rounded-xl border-2 border-dashed border-line p-5 text-center text-sm text-mute transition hover:border-indigo-400">
            <input ref={fileInput} type="file" className="hidden" accept=".pdf,.ppt,.pptx,.doc,.docx,.png,.jpg,.jpeg,.webp" onChange={e => pickFile(e.target.files?.[0])} />
            {file ? <>📄 <b className="text-ink">{file.name}</b> ({(file.size / 1048576).toFixed(1)} MB)</> : <>📎 <b className="text-ink">Choose a file</b> (or paste a link below)</>}
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <Label label="Semester"><input className={field} list="content-semesters" value={form.semester} onChange={e => set("semester", e.target.value)} required /></Label>
            <Label label="Subject"><input className={field} list="content-subjects" value={form.subject} onChange={e => pickSubject(e.target.value)} required /></Label>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Label label="Code"><input className={field} value={form.code} onChange={e => set("code", e.target.value)} /></Label>
            <Label label="Type"><select className={field} value={form.type} onChange={e => set("type", e.target.value)}>{NOTE_TYPES.map(type => <option key={type}>{type}</option>)}</select></Label>
          </div>
          <Label label="Title"><input className={field} value={form.title} onChange={e => set("title", e.target.value)} placeholder="Unit 1 – Matrices" required /></Label>
          {needsUnit && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Label label="Cycle test"><select className={field} value={form.cycle} onChange={e => set("cycle", e.target.value)}><option>CT1</option><option>CT2</option><option>End Sem</option></select></Label>
              <Label label="Unit / chapter"><input className={field} value={form.unit} onChange={e => set("unit", e.target.value)} placeholder="Unit 1" required /></Label>
            </div>
          )}
          <Label label="…or paste a link (Drive etc.)"><input className={field} value={form.url} onChange={e => set("url", e.target.value)} placeholder="https://" /></Label>
          <button type="submit" disabled={busy} className={primary}>{busy ? "Uploading…" : "Publish note"}</button>
        </form>
      </Section>
      <ItemList
        title="Published notes"
        items={content.notes}
        onDelete={remove}
        line={item => [item.title, `${item.semester} · ${item.subject} · ${item.type}${item.cycle && item.unit ? ` · ${item.cycle} · ${item.unit}` : ""}`]}
      />
    </div>
  );
}

function LinksPanel({ content, reload, notify }) {
  const { addContentItem, deleteContentItem } = useAuth();
  const groups = [...new Set([...LINKS.map(link => link.group), ...content.links.map(link => link.group)])].filter(Boolean);
  const [form, setForm] = useState({ group: groups[0] || "Academics", icon: "🔗", name: "", desc: "", url: "" });
  const [busy, setBusy] = useState(false);
  const set = (key, value) => setForm(current => ({ ...current, [key]: value }));

  const save = async event => {
    event.preventDefault();
    setBusy(true);
    try {
      let url = form.url.trim();
      if (url && !/^https?:\/\//i.test(url) && /^[a-z0-9-]+(\.[a-z0-9-]+)+([/?].*)?$/i.test(url)) url = "https://" + url;
      await addContentItem("link", { ...form, url });
      setForm(current => ({ ...current, name: "", desc: "", url: "" }));
      notify("Link published.");
      await reload();
    } catch (reason) { notify(reason.message, true); }
    finally { setBusy(false); }
  };

  const remove = async item => {
    if (!confirm(`Delete "${item.name}"?`)) return;
    try { await deleteContentItem("link", item.id); notify("Link deleted."); await reload(); }
    catch (reason) { notify(reason.message, true); }
  };

  return (
    <div className="grid gap-4">
      <Section title="Add a quick link" hint="Shown in the Quick Links grid on the hub.">
        <form onSubmit={save} className="grid gap-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Label label="Group"><input className={field} list="content-groups" value={form.group} onChange={e => set("group", e.target.value)} required /></Label>
            <Label label="Icon"><input className={field} value={form.icon} onChange={e => set("icon", e.target.value)} maxLength={8} /></Label>
          </div>
          <Label label="Name"><input className={field} value={form.name} onChange={e => set("name", e.target.value)} required /></Label>
          <Label label="Description"><input className={field} value={form.desc} onChange={e => set("desc", e.target.value)} /></Label>
          <Label label="URL"><input className={field} value={form.url} onChange={e => set("url", e.target.value)} placeholder="https://" required /></Label>
          <button type="submit" disabled={busy} className={primary}>{busy ? "Publishing…" : "Publish link"}</button>
        </form>
      </Section>
      <ItemList title="Added links" items={content.links} onDelete={remove} line={item => [item.name, `${item.group} · ${item.url}`]} />
    </div>
  );
}

function TimetablePanel({ content, reload, notify }) {
  const { setWeeklyTimetable, clearWeeklyTimetable } = useAuth();
  const [tt, setTt] = useState(() => structuredClone(content.timetable || TIMETABLE));
  const [busy, setBusy] = useState(false);

  useEffect(() => { setTt(structuredClone(content.timetable || TIMETABLE)); }, [content.timetable]);

  const courses = useMemo(() => [...new Set(Object.values(TIMETABLE).flat().map(item => item.course).concat(Object.values(tt).flat().map(item => item.course)))], [tt]);
  const set = (day, index, key, value) => setTt(current => ({ ...current, [day]: current[day].map((item, i) => i === index ? { ...item, [key]: value } : item) }));
  const add = day => setTt(current => ({ ...current, [day]: [...(current[day] || []), { course: "", start: "09:20", end: "10:10" }] }));
  const remove = (day, index) => setTt(current => ({ ...current, [day]: current[day].filter((_, i) => i !== index) }));

  const save = async () => {
    setBusy(true);
    try { await setWeeklyTimetable(tt); notify("Weekly timetable saved."); await reload(); }
    catch (reason) { notify(reason.message, true); }
    finally { setBusy(false); }
  };

  const reset = async () => {
    if (!confirm("Throw away the edited timetable and go back to the default?")) return;
    setBusy(true);
    try { await clearWeeklyTimetable(); notify("Default timetable restored."); await reload(); }
    catch (reason) { notify(reason.message, true); }
    finally { setBusy(false); }
  };

  return (
    <Section title="Weekly timetable" hint="The site grid and Today box update from this. Saving replaces the whole week; reset returns to the built-in timetable.">
      {DAYS.map(day => (
        <div key={day} className="rounded-xl border border-line bg-solid p-3">
          <div className="mb-2 flex items-center justify-between">
            <b className="text-sm text-ink">{day}</b>
            <button type="button" onClick={() => add(day)} className={button}>+ Add class</button>
          </div>
          {(tt[day] || []).length === 0 && <p className="text-sm text-mute">No classes</p>}
          {(tt[day] || []).map((item, index) => (
            <div key={index} className="mb-2 grid gap-2 sm:grid-cols-[1fr_auto_auto_auto] sm:items-center">
              <input className={field} list="content-courses" value={item.course} placeholder="Class name" onChange={e => set(day, index, "course", e.target.value)} />
              <input className={field} type="time" value={item.start} onChange={e => set(day, index, "start", e.target.value)} />
              <input className={field} type="time" value={item.end} onChange={e => set(day, index, "end", e.target.value)} />
              <button type="button" onClick={() => remove(day, index)} className={danger}>✕</button>
            </div>
          ))}
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={save} disabled={busy} className={primary}>{busy ? "Saving…" : "Save weekly timetable"}</button>
        <button type="button" onClick={reset} disabled={busy || !content.timetable} className={button}>Reset to default</button>
      </div>
      <datalist id="content-courses">{courses.filter(Boolean).map(course => <option key={course} value={course} />)}</datalist>
    </Section>
  );
}

function ArchivePanel({ content, reload, notify }) {
  const { addContentItem, deleteContentItem } = useAuth();
  const [form, setForm] = useState({ type: "paper", title: "", year: YEARS[0], semester: "", exam: "", date: today(), url: "", status: "archived" });
  const [busy, setBusy] = useState(false);
  const set = (key, value) => setForm(current => ({ ...current, [key]: value }));

  const save = async event => {
    event.preventDefault();
    setBusy(true);
    try { await addContentItem("archive", form); setForm(current => ({ ...current, title: "", semester: "", exam: "", url: "" })); notify("Archive item published."); await reload(); }
    catch (reason) { notify(reason.message, true); }
    finally { setBusy(false); }
  };

  const remove = async item => {
    if (!confirm(`Delete "${item.title}"?`)) return;
    try { await deleteContentItem("archive", item.id); notify("Archive item deleted."); await reload(); }
    catch (reason) { notify(reason.message, true); }
  };

  return (
    <div className="grid gap-4">
      <Section title="Add to the archive" hint="Old papers, notices and retired data shown on the Archive page.">
        <form onSubmit={save} className="grid gap-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Label label="Type"><select className={field} value={form.type} onChange={e => set("type", e.target.value)}>{ARCHIVE_TYPES.map(type => <option key={type}>{type}</option>)}</select></Label>
            <Label label="Year"><select className={field} value={form.year} onChange={e => set("year", e.target.value)}>{YEARS.map(year => <option key={year}>{year}</option>)}</select></Label>
          </div>
          <Label label="Title"><input className={field} value={form.title} onChange={e => set("title", e.target.value)} required /></Label>
          <div className="grid gap-3 sm:grid-cols-2">
            <Label label="Semester"><input className={field} value={form.semester} onChange={e => set("semester", e.target.value)} /></Label>
            <Label label="Exam / event"><input className={field} value={form.exam} onChange={e => set("exam", e.target.value)} /></Label>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Label label="Date"><input className={field} type="date" value={form.date} onChange={e => set("date", e.target.value)} required /></Label>
            <Label label="Status"><select className={field} value={form.status} onChange={e => set("status", e.target.value)}>{ARCHIVE_STATUSES.map(status => <option key={status}>{status}</option>)}</select></Label>
          </div>
          <Label label="Link"><input className={field} value={form.url} onChange={e => set("url", e.target.value)} placeholder="https://" /></Label>
          <button type="submit" disabled={busy} className={primary}>{busy ? "Publishing…" : "Publish archive item"}</button>
        </form>
      </Section>
      <ItemList title="Added archive items" items={content.archives} onDelete={remove} line={item => [item.title, `${item.year} · ${item.semester || "—"} · ${item.status}`]} />
    </div>
  );
}

export default function ContentAdmin() {
  const { getContent } = useAuth();
  const [content, setContent] = useState(null);
  const [tab, setTab] = useState("announcements");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const reload = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await getContent();
      setContent(normalizeContent(data));
    } catch (reason) {
      setError(reason.message || "Could not load the published content.");
    } finally {
      setLoading(false);
    }
  }, [getContent]);

  useEffect(() => { reload(); }, [reload]);

  /* One option per semester+subject, even after the same subject has many notes
     or the built-in and database copies overlap. Duplicate React keys here
     caused the "two children with the same key" warning. */
  const subjectOptions = useMemo(() => {
    const map = new Map();
    for (const semester of NOTES) {
      for (const subject of semester.subjects) {
        map.set(`${semester.semester}\u0000${subject.name}`, subject.name);
      }
    }
    for (const note of content?.notes || []) {
      map.set(`${note.semester}\u0000${note.subject}`, note.subject);
    }
    return [...map.entries()].map(([key, name]) => ({ key, name }));
  }, [content?.notes]);

  const semesterOptions = useMemo(() => [...new Set([
    ...NOTES.map(semester => semester.semester),
    ...(content?.notes || []).map(note => note.semester),
  ].filter(Boolean))], [content?.notes]);

  const notify = (message, bad = false) => {
    if (bad) { setError(message); setNotice(""); }
    else { setNotice(message); setError(""); }
  };

  return (
    <div className="grid gap-4">
      <section className="rounded-2xl border border-line bg-card p-4 shadow-card sm:p-5">
        <div className="flex flex-wrap items-start gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-bold text-ink">Content publishing</h2>
            <p className="mt-1 text-sm leading-relaxed text-mute">Notes, announcements, links, the weekly timetable and the archive — published instantly without git or a local server. Files go to the class Supabase storage bucket; only the CR can upload.</p>
          </div>
          <button type="button" onClick={reload} disabled={loading} className={button}>{loading ? "Refreshing…" : "Refresh"}</button>
        </div>
        <div className="mt-3 rounded-xl border border-amber-400/30 bg-amber-400/10 px-3.5 py-2.5 text-xs leading-relaxed text-amber-700 dark:text-amber-300">
          <b>Safety:</b> uploads are restricted to PDF/PPT/DOC/PNG/JPEG/WebP, max 50 MB, and only an active CR can write. No secret key or GitHub token is used by the site.
        </div>
      </section>

      {notice && <p className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-400" role="status">{notice}</p>}
      {error && <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-400" role="alert">{error}</p>}
      {content && !content.initialized && (
        <p className="rounded-xl border border-amber-400/30 bg-amber-400/10 px-4 py-3 text-sm text-amber-700 dark:text-amber-300">
          The database content is not initialized yet. Run <code>node scripts/import-content.mjs --apply</code> once in <code>backend</code> to copy the existing notes, announcements and archive. Until then the public site keeps using the built-in copy.
        </p>
      )}

      <div className="flex flex-wrap gap-1 rounded-xl border border-line bg-card p-1" role="tablist" aria-label="Content tools">
        {Object.entries(TABS).map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => { setTab(id); setError(""); setNotice(""); }} className={cx("min-w-[130px] flex-1 rounded-lg px-3 py-2 text-sm font-semibold transition", tab === id ? "bg-gradient-to-br from-indigo-600 to-violet-500 text-white dark:from-blue-800 dark:to-sky-600" : "text-mute hover:bg-soft hover:text-ink")}>{label}</button>
        ))}
      </div>

      {loading && !content ? (
        <div className="rounded-2xl border border-dashed border-line p-6 text-center text-sm text-mute">Loading published content…</div>
      ) : content ? (
        <>
          {tab === "announcements" && <AnnouncementsPanel content={content} reload={reload} notify={notify} />}
          {tab === "notes" && <NotesPanel content={content} reload={reload} notify={notify} />}
          {tab === "links" && <LinksPanel content={content} reload={reload} notify={notify} />}
          {tab === "timetable" && <TimetablePanel content={content} reload={reload} notify={notify} />}
          {tab === "archive" && <ArchivePanel content={content} reload={reload} notify={notify} />}
        </>
      ) : (
        <p className="rounded-xl border border-dashed border-line p-6 text-center text-sm text-mute">Content is unavailable. Apply migration 0012, then refresh.</p>
      )}

      <datalist id="content-semesters">{semesterOptions.map(semester => <option key={semester} value={semester} />)}</datalist>
      <datalist id="content-subjects">{subjectOptions.map(subject => <option key={subject.key} value={subject.name} />)}</datalist>
      <datalist id="content-groups">{[...new Set([...LINKS.map(link => link.group), ...(content?.links || []).map(link => link.group)].filter(Boolean))].map(group => <option key={group} value={group} />)}</datalist>
    </div>
  );
}
