"use client";
import { useState } from "react";
import { href } from "@/components/ui";
import { redeemPasswordReset } from "@/lib/auth/resetCode";

const field = "w-full rounded-xl border border-line bg-solid px-3.5 py-2.5 text-sm text-ink outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15";

export default function ResetPage() {
  const [values, setValues] = useState({ rollNo: "", code: "", password: "", confirm: "" });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const set = key => event => {
    setValues(current => ({ ...current, [key]: event.target.value }));
    setErrors(current => ({ ...current, [key]: "", form: "" }));
  };

  const submit = async event => {
    event.preventDefault();
    const next = {};
    const rollNo = values.rollNo.trim().toUpperCase();
    const code = values.code.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (!/^[A-Z0-9]{6,12}$/.test(rollNo)) next.rollNo = "Enter your roll number.";
    if (code.length !== 8) next.code = "The reset code has 8 characters.";
    if (values.password.length < 8 || !/[A-Za-z]/.test(values.password) || !/\d/.test(values.password)) {
      next.password = "Use at least 8 characters with letters and numbers.";
    } else if (values.password !== values.confirm) {
      next.confirm = "Passwords do not match.";
    }
    setErrors(next);
    if (Object.keys(next).length) return;

    setBusy(true);
    try {
      await redeemPasswordReset({ rollNo, code, password: values.password });
      setDone(true);
    } catch (reason) {
      setErrors({ form: reason.message || "Could not reset the password." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-solid px-4 py-10">
      <div className="w-full max-w-md rounded-2xl border border-line bg-card p-6 shadow-card sm:p-8">
        <div className="mb-5 text-center">
          <div className="mb-2 text-3xl">🔑</div>
          <h1 className="text-xl font-semibold text-ink">Set a new password</h1>
          <p className="mt-1.5 text-sm leading-relaxed text-mute">Use the one-time code your class rep gave you. It expires in 15 minutes and works once.</p>
        </div>

        {done ? (
          <div className="grid gap-4 text-center">
            <p className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-300">Password changed. You can log in with your new password now.</p>
            <a href={href("/")} className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700 dark:bg-blue-500 dark:text-slate-950">Back to ICE B Hub</a>
          </div>
        ) : (
          <form onSubmit={submit} noValidate className="grid gap-3.5">
            {errors.form && <p role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-sm text-rose-700 dark:text-rose-300">{errors.form}</p>}
            <label className="grid gap-1 text-xs font-semibold text-mute">Roll number
              <input className={field} value={values.rollNo} onChange={set("rollNo")} autoCapitalize="characters" spellCheck={false} autoComplete="username" />
              {errors.rollNo && <span className="text-xs text-rose-600 dark:text-rose-300">{errors.rollNo}</span>}
            </label>
            <label className="grid gap-1 text-xs font-semibold text-mute">Reset code
              <input className={`${field} font-mono tracking-widest`} value={values.code} onChange={set("code")} placeholder="ABCD2345" autoCapitalize="characters" spellCheck={false} />
              {errors.code && <span className="text-xs text-rose-600 dark:text-rose-300">{errors.code}</span>}
            </label>
            <label className="grid gap-1 text-xs font-semibold text-mute">New password
              <input className={field} type="password" value={values.password} onChange={set("password")} autoComplete="new-password" />
              {errors.password && <span className="text-xs text-rose-600 dark:text-rose-300">{errors.password}</span>}
            </label>
            <label className="grid gap-1 text-xs font-semibold text-mute">Confirm new password
              <input className={field} type="password" value={values.confirm} onChange={set("confirm")} autoComplete="new-password" />
              {errors.confirm && <span className="text-xs text-rose-600 dark:text-rose-300">{errors.confirm}</span>}
            </label>
            <button type="submit" disabled={busy} className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-blue-500 dark:text-slate-950 dark:hover:bg-blue-400">
              {busy ? "Saving…" : "Set new password"}
            </button>
            <a href={href("/")} className="text-center text-sm font-semibold text-accent hover:underline">← Back to ICE B Hub</a>
          </form>
        )}
      </div>
    </div>
  );
}
