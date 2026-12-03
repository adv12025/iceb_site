"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { loadClassCancellations, loadExtraClasses } from "./extraClasses";

/* Shared live schedule changes. Only the newest request may commit results, so
   a slow response cannot undo a newer add/delete/holiday operation. */
export function useExtraClasses() {
  const [extraClasses, setExtraClasses] = useState([]);
  const [cancellations, setCancellations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const generation = useRef(0);

  const reload = useCallback(async () => {
    const request = ++generation.current;
    setLoading(true);
    try {
      const [extras, cancelled] = await Promise.all([loadExtraClasses(), loadClassCancellations()]);
      if (request !== generation.current) return null;
      setExtraClasses(extras);
      setCancellations(cancelled);
      setError("");
      return { extras, cancelled };
    } catch (e) {
      if (request === generation.current) setError(e.message || "Could not load live schedule changes.");
      return null;
    } finally {
      if (request === generation.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    reload();
    return () => { generation.current += 1; };
  }, [reload]);

  const changes = useMemo(() => [...cancellations, ...extraClasses], [cancellations, extraClasses]);
  return { extraClasses, cancellations, changes, loading, error, reload };
}
