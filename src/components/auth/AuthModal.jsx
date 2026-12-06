"use client";
import { useEffect } from "react";
import { AUTH } from "@/lib/auth/config";
import { useAuth } from "@/lib/auth/AuthContext";
import LoginForm from "./LoginForm";
import SignupForm from "./SignupForm";
import ForgotForm from "./ForgotForm";
import ChangePasswordForm from "./ChangePasswordForm";
import UserSettings from "./UserSettings";

const TITLES = { login: "Log in", signup: "Create your account", forgot: "Forgot password?", password: "Choose your password", settings: "Account settings" };

/* The login dialog. Open it from anywhere with useAuth().openAuth("login").
   FORCED mode: while the logged-in user still has the CR's first password (user.mustChangePassword) the dialog
   shows the change-password form and cannot be dismissed; the only way out is to change it or log out. */
export default function AuthModal() {
  const { user, dialog, openAuth, closeAuth, signOut } = useAuth();
  const forced = !!user?.mustChangePassword;
  const mode = forced ? "password" : dialog === "signup" && !AUTH.selfSignup ? "login" : dialog;

  useEffect(() => {
    if (!mode || forced) return;
    const onKey = e => e.key === "Escape" && closeAuth();
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [mode, forced, closeAuth]);

  if (!mode) return null;
  return (
    <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-slate-950/45 p-4"
      onMouseDown={e => e.target === e.currentTarget && !forced && closeAuth()}>
      <div role="dialog" aria-modal="true" aria-label={TITLES[mode]} className="my-auto w-full max-w-md rounded-2xl border border-line bg-solid p-5 shadow-sm sm:p-6">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold text-ink">{TITLES[mode]}</h2>
            <p className="mt-1 text-sm text-mute">{forced ? `Hi ${user.name.split(" ")[0]}!` : "ICE B Hub"}</p>
          </div>
          {!forced && <button onClick={closeAuth} aria-label="Close" className="grid size-8 place-items-center rounded-lg border border-line transition hover:bg-soft hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">✕</button>}
        </div>

        {AUTH.demoMode && (
          <p className="mb-4 rounded-lg border border-amber-500/30 bg-amber-500/[0.06] px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
            <b className="text-amber-700 dark:text-amber-300">Demo.</b> Accounts are saved only in this browser, not on a server.
            {AUTH.demoSeed && mode === "login" && <> Try roll no. <b>DEMO0001</b> with password <b>Welcome-7421</b>.</>}
          </p>
        )}

        {/* key = mode, so switching starts a fresh form */}
        {mode === "login" && <LoginForm key="login" onDone={closeAuth} switchTo={openAuth} />}
        {mode === "signup" && <SignupForm key="signup" onDone={closeAuth} switchTo={openAuth} />}
        {mode === "forgot" && <ForgotForm key="forgot" switchTo={openAuth} />}
        {mode === "password" && (
          <ChangePasswordForm key="password" forced={forced} onDone={closeAuth} onCancel={forced ? signOut : closeAuth} />
        )}
        {mode === "settings" && user && <UserSettings key="settings" onDone={closeAuth} />}
      </div>
    </div>
  );
}
