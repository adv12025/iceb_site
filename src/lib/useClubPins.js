"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/lib/auth/AuthContext";

const NO_PINS = new Set();
const replacePin = (current, clubId, pinned) => {
  const next = new Set(current);
  if (pinned) next.add(clubId);
  else next.delete(clubId);
  return next;
};

/* Account-scoped club pins. Persisted IDs become visible only after the RPC for
   the current account finishes; an older account's set is never reused. */
export default function useClubPins() {
  const { user, status, openAuth, getClubPins, toggleClubPin } = useAuth();
  const userId = user?.id || null;
  const accountRef = useRef(userId);
  accountRef.current = userId;
  const operations = useRef(new Map());
  const [loadedUserId, setLoadedUserId] = useState(null);
  const [pins, setPins] = useState(() => new Set());
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [pending, setPending] = useState(() => new Set());
  const [saveError, setSaveError] = useState(null);

  useEffect(() => {
    let alive = true;
    operations.current.clear();
    setLoadedUserId(null);
    setPins(new Set());
    setPending(new Set());
    setSaveError(null);
    setLoadError("");

    if (status === "loading") {
      setLoading(false);
      return () => { alive = false; };
    }
    if (status !== "in" || !userId) {
      setLoading(false);
      return () => { alive = false; };
    }

    setLoading(true);
    getClubPins().then(ids => {
      if (!alive || accountRef.current !== userId) return;
      setPins(new Set(Array.isArray(ids) ? ids.filter(id => typeof id === "string") : []));
      setLoadedUserId(userId);
      setLoading(false);
    }).catch(error => {
      if (!alive || accountRef.current !== userId) return;
      setLoadError(error?.message || "Could not load your pinned clubs. Please try again.");
      setLoading(false);
    });
    return () => { alive = false; };
  }, [userId, status, getClubPins, attempt]);

  const toggle = useCallback(async (rawClubId, requestedState) => {
    const clubId = String(rawClubId || "").trim();
    if (!clubId || status === "loading") return;
    if (status !== "in" || !userId) {
      openAuth("login");
      return;
    }
    if (accountRef.current !== userId || loadedUserId !== userId || loading || loadError || operations.current.has(clubId)) return;

    const account = userId;
    const before = new Set(pins);
    const desired = typeof requestedState === "boolean" ? requestedState : !before.has(clubId);
    const token = Symbol(clubId);
    operations.current.set(clubId, token);
    setPending(current => new Set(current).add(clubId));
    setSaveError(null);
    setPins(current => replacePin(current, clubId, desired));

    try {
      const result = await toggleClubPin(clubId);
      if (accountRef.current !== account || operations.current.get(clubId) !== token) return;
      if (result?.clubId !== clubId || typeof result?.pinned !== "boolean") {
        throw new Error("The server returned an unexpected response.");
      }
      setPins(current => replacePin(current, clubId, result.pinned));
    } catch (error) {
      if (accountRef.current !== account || operations.current.get(clubId) !== token) return;
      setPins(before);
      setSaveError({
        clubId,
        desired,
        message: error?.message || "Could not save your club pin. Your change was undone; please try again.",
      });
    } finally {
      if (operations.current.get(clubId) === token) {
        operations.current.delete(clubId);
        setPending(current => {
          const next = new Set(current);
          next.delete(clubId);
          return next;
        });
      }
    }
  }, [status, userId, loadedUserId, loading, loadError, pins, openAuth, toggleClubPin]);

  const ready = status === "out" || (status === "in" && loadedUserId === userId && !loading && !loadError);
  const pinnedIds = status === "in" && loadedUserId === userId ? pins : NO_PINS;

  return {
    pinnedIds,
    pending,
    ready,
    loading: status === "loading" || loading,
    loadError,
    saveError,
    toggle,
    retryLoad: () => setAttempt(value => value + 1),
    retrySave: () => saveError && toggle(saveError.clubId, saveError.desired),
  };
}
