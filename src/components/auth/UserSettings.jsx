"use client";
import { useState } from "react";
import { useAuth } from "@/lib/auth/AuthContext";
import Field from "./Field";
import SubmitButton from "./SubmitButton";
import ChangePasswordForm from "./ChangePasswordForm";

/* Account settings: the display-name save stays open for immediate feedback;
   the existing password form closes the dialog after a successful change. */
export default function UserSettings({ onDone }) {
  const { user, changeDisplayName } = useAuth();
  const [name, setName] = useState(user?.name || user?.rollNo || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const saveName = async e => {
    e.preventDefault();
    if (busy) return;
    if (name.trim().length > 40) { setError("Display name must be 40 characters or fewer."); return; }
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const updated = await changeDisplayName(name);
      setName(updated.name);
      setMessage(name.trim() ? "Display name saved. Your greeting has been updated." : "Display name cleared. Your roll number will be used instead.");
    } catch (e) {
      setError(e.message || "Could not save your display name.");
    } finally { setBusy(false); }
  };

  return (
    <div className="grid gap-5">
      <section>
        <h3 className="font-semibold text-ink">Display name</h3>
        <p className="mt-1 text-sm text-mute">Choose the name shown in your greeting and account menu.</p>
        <form onSubmit={saveName} className="mt-3 grid gap-3">
          <Field label="Your name" optional value={name} onChange={e => { setName(e.target.value); setError(""); setMessage(""); }}
            maxLength={40} autoComplete="nickname" placeholder={user?.rollNo || "Display name"} error={name.trim().length > 40 ? "Display name must be 40 characters or fewer." : ""}
            hint="Up to 40 characters. Leave blank to use your roll number." />
          {error && <p className="rounded-lg border border-rose-500/30 bg-rose-500/[0.06] px-3 py-2 text-sm text-rose-700 dark:text-rose-300" role="alert">{error}</p>}
          {message && <p className="rounded-lg border border-emerald-500/25 bg-emerald-500/[0.06] px-3 py-2 text-sm text-emerald-700 dark:text-emerald-300" role="status">{message}</p>}
          <div><SubmitButton busy={busy}>Save display name</SubmitButton></div>
        </form>
      </section>

      <section className="border-t border-line pt-5">
        <h3 className="mb-3 font-semibold text-ink">Password</h3>
        <ChangePasswordForm forced={false} onDone={onDone} onCancel={onDone} />
      </section>
    </div>
  );
}
