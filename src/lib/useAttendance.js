"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { REMOTE, loadRemote, saveThreshold } from "./attendanceRemote";
import { officialAttendanceFor } from "./officialAttendance";

/* READ-ONLY ATTENDANCE for students. The CR records/corrects every class from /admin.
   This hook loads and caches personal marks for viewing; it never writes attendance_marks.
   Students can still choose their preferred attendance warning threshold. */
const GUEST_KEY = "iceb-attendance-v1";
const keyFor = userId => (userId ? `${GUEST_KEY}:u:${userId}` : GUEST_KEY);
const SAVE_DELAY_MS = 400;

const load = key => {
  try {
    const d = JSON.parse(localStorage.getItem(key) || "null");
    if (d && d.v === 1) return {
      marks: d.marks && typeof d.marks === "object" ? d.marks : {},
      official: Array.isArray(d.official) ? d.official.filter(id => typeof id === "string") : [],
      threshold: Number.isFinite(d.threshold) ? d.threshold : null,
    };
  } catch { /* corrupt or blocked storage: start empty */ }
  return { marks: {}, official: [], threshold: null };
};

const withoutIds = (marks, ids) => {
  const locked = new Set(ids);
  return Object.fromEntries(Object.entries(marks).filter(([id]) => !locked.has(id)));
};

export function useAttendance(defaultThreshold, userId = null) {
  const key = keyFor(userId);
  const remote = REMOTE && !!userId;
  const [marks, setMarks] = useState({});
  const [official, setOfficial] = useState(() => new Set());
  const [threshold, setThreshold] = useState(defaultThreshold);
  const [loadedKey, setLoadedKey] = useState(null);
  const [sync, setSync] = useState(remote ? "loading" : "off");
  const [syncedKey, setSyncedKey] = useState(null);
  const [tick, setTick] = useState(0);

  const server = useRef({ threshold: null });
  const latestThreshold = useRef(defaultThreshold);
  latestThreshold.current = threshold;
  const queue = useRef(Promise.resolve());

  /* Show the local read cache immediately, then replace it with the personal
     server records. Cached/legacy marks are never uploaded by the student app. */
  useEffect(() => {
    const d = load(key);
    if (remote || !userId) {
      setMarks(d.marks);
      setOfficial(new Set(d.official));
    } else {
      const currentOfficial = officialAttendanceFor(userId);
      setMarks({ ...withoutIds(d.marks, d.official), ...currentOfficial });
      setOfficial(new Set(Object.keys(currentOfficial)));
    }
    setThreshold(d.threshold ?? defaultThreshold);
    setLoadedKey(key);
    setSyncedKey(null);
    if (!remote) { setSync("off"); return; }

    let cancelled = false;
    setSync("loading");
    loadRemote().then(r => {
      if (cancelled) return;
      const currentThreshold = latestThreshold.current;
      const cachedThreshold = d.threshold ?? defaultThreshold;
      const thresholdChangedDuringLoad = currentThreshold !== cachedThreshold;
      server.current = { threshold: r.threshold };
      setMarks(r.marks);
      setOfficial(new Set(r.official || []));
      setThreshold(thresholdChangedDuringLoad ? currentThreshold : r.threshold ?? d.threshold ?? defaultThreshold);
      setSyncedKey(key);
      setSync("saved");
    }).catch(() => { if (!cancelled) setSync("error"); });
    return () => { cancelled = true; };
  }, [key, userId, defaultThreshold, remote, tick]);

  /* Keep a local view cache for fast/offline reading. */
  useEffect(() => {
    if (loadedKey !== key) return;
    try { localStorage.setItem(key, JSON.stringify({ v: 1, marks, official: [...official], threshold })); } catch { /* storage full or blocked */ }
  }, [marks, official, threshold, key, loadedKey]);

  /* The student's warning threshold is a preference, not an attendance mark. */
  useEffect(() => {
    if (!remote || syncedKey !== key) return;
    const t = setTimeout(() => {
      queue.current = queue.current.then(async () => {
        const next = latestThreshold.current;
        if (next === (server.current.threshold ?? defaultThreshold)) return;
        setSync("saving");
        try {
          await saveThreshold(userId, next);
          server.current = { threshold: next };
          setSync("saved");
        } catch { setSync("error"); }
      });
    }, SAVE_DELAY_MS);
    return () => clearTimeout(t);
  }, [threshold, remote, syncedKey, key, userId, defaultThreshold, tick]);

  const retrySync = useCallback(() => setTick(n => n + 1), []);
  const exportJSON = () => JSON.stringify({ v: 1, app: "iceb-hub", exported: new Date().toISOString(), threshold, marks }, null, 1);

  return { marks, official, ready: loadedKey === key, threshold, setThreshold, exportJSON, sync, retrySync };
}
