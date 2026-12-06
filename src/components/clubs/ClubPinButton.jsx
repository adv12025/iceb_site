"use client";

import { useAuth } from "@/lib/auth/AuthContext";
import { cx } from "@/components/ui";

export default function ClubPinButton({ club, pins, className = "" }) {
  const { status } = useAuth();
  const pinned = pins.pinnedIds.has(club.id);
  const saving = pins.pending.has(club.id);
  const disabled = saving || status === "loading" || (status === "in" && !pins.ready);

  return (
    <button
      type="button"
      onClick={() => pins.toggle(club.id)}
      disabled={disabled}
      aria-pressed={pinned}
      aria-label={`${pinned ? "Unpin" : "Pin"} ${club.name}${status !== "in" ? " (log in to save)" : ""}`}
      title={status !== "in" ? "Log in to save this pin to your account" : saving ? "Saving your pin" : pinned ? "Remove this club from your pins" : "Save this club to your pins"}
      className={cx(
        "rounded-lg border px-3.5 py-2 text-sm font-semibold transition-colors disabled:cursor-wait disabled:opacity-60",
        pinned ? "border-amber-400/60 bg-amber-50 text-amber-800 dark:border-amber-700/60 dark:bg-amber-950/30 dark:text-amber-300" : "border-line bg-solid text-ink hover:border-accent hover:bg-soft",
        className,
      )}
    >
      {saving ? "Saving…" : pinned ? "★ Pinned" : "☆ Pin"}
    </button>
  );
}
