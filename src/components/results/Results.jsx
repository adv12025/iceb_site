"use client";
import { useEffect, useRef, useState } from "react";
import { AUTH } from "@/lib/auth/config";
import { useAuth } from "@/lib/auth/AuthContext";
import SubjectGrades from "./SubjectGrades";

const keyFor = (assessment, course) => `${assessment}\u0000${course}`;

function initialInputs(result) {
  const inputs = {};
  for (const subject of result?.subjects || []) {
    for (const stage of subject.stages) {
      inputs[keyFor(stage.assessment, subject.course)] = stage.score === null ? "" : String(stage.score);
    }
  }
  return inputs;
}

export default function Results() {
  const { user, status, openAuth, getResults, saveSubjectMark } = useAuth();
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [inputs, setInputs] = useState({});
  const [errors, setErrors] = useState({});
  const [savingKey, setSavingKey] = useState("");
  const [notice, setNotice] = useState("");
  const dirty = useRef({});

  useEffect(() => {
    let alive = true;
    if (!user) {
      setResult(null);
      setInputs({});
      setErrors({});
      setLoading(false);
      setNotice("");
      return () => { alive = false; };
    }
    setLoading(true);
    setLoadError("");
    getResults().then(next => {
      if (!alive) return;
      setResult(next);
      setInputs(current => {
        const rebuilt = initialInputs(next);
        for (const [key, value] of Object.entries(current)) {
          if (dirty.current[key]) rebuilt[key] = value;
        }
        return rebuilt;
      });
      setLoading(false);
    }).catch(reason => {
      if (!alive) return;
      setLoadError(reason.message || "Could not load your results. Please try again.");
      setLoading(false);
    });
    return () => { alive = false; };
  }, [user?.id, attempt, getResults]);

  const refresh = () => {
    setNotice("");
    setAttempt(value => value + 1);
  };

  const update = (assessment, course, value) => {
    const key = keyFor(assessment, course);
    dirty.current[key] = true;
    setInputs(current => ({ ...current, [key]: value }));
    setErrors(current => ({ ...current, [key]: "" }));
    setNotice("");
  };

  const save = async (assessment, course, maximum) => {
    const key = keyFor(assessment, course);
    if (savingKey) return;
    setSavingKey(key);
    setErrors(current => ({ ...current, [key]: "" }));
    setNotice("");
    try {
      await saveSubjectMark(assessment, course, inputs[key] ?? "", maximum);
      dirty.current[key] = false;
      setNotice(`${course} ${assessment} saved. Class average and median refreshed.`);
      setAttempt(value => value + 1);
    } catch (reason) {
      setErrors(current => ({ ...current, [key]: reason.message || "Could not save this mark. Nothing was changed; please try again." }));
    } finally {
      setSavingKey("");
    }
  };

  if (status === "loading") {
    return <div className="rounded-2xl border border-dashed border-line p-6 text-center text-mute">Checking your login…</div>;
  }

  if (!user) {
    return (
      <div className="mx-auto mt-10 max-w-md rounded-2xl border border-line bg-card p-6 text-center sm:p-8">
        <div className="mb-3 text-3xl">🔒</div>
        <h2 className="mb-2 text-xl font-semibold text-ink">Log in to see your results</h2>
        <p className="mb-5 text-sm leading-relaxed text-mute">Your subject marks and totals are private to your account. Use the same roll-number login as the rest of the hub.</p>
        <button onClick={() => openAuth("login")} className="rounded-lg bg-blue-600 px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 dark:bg-blue-500 dark:text-slate-950 dark:hover:bg-blue-400">Log in</button>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-5 rounded-xl border border-line bg-card p-4 sm:p-5">
        <div className="flex flex-wrap items-start gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-xl font-semibold text-ink">Subject-wise results</h2>
            <p className="mt-1 text-sm text-mute">Signed in as <b className="text-ink">{user.name}</b> · {user.rollNo}</p>
          </div>
          <button onClick={refresh} disabled={loading || !!savingKey} className="rounded-lg border border-line bg-solid px-3.5 py-2 text-sm font-semibold text-accent transition hover:bg-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50">{loading ? "Refreshing…" : "Refresh all"}</button>
        </div>
        <p className="mt-3 text-xs leading-relaxed text-mute">Each subject shows your CT1, CT2 and total marks. Type a mark and press <b className="text-ink">Save</b> (or Enter); if the box is missing, the CR has closed that exam — tap <b className="text-ink">Refresh all</b> after they open it. Class average and median use only marks students actually saved, and “submitted” is how many students saved that exam. You can see only your own scores; there is no rank, grade or leaderboard.</p>
        {AUTH.demoMode && <p className="mt-2 text-xs text-amber-700 dark:text-amber-300"><b>Demo:</b> marks and windows are saved only in this browser.</p>}
      </div>

      {notice && <p className="mb-4 rounded-lg border border-emerald-500/30 bg-emerald-500/[0.06] px-4 py-3 text-sm text-emerald-700 dark:text-emerald-300" role="status">{notice}</p>}
      {loadError && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-rose-500/30 bg-rose-500/[0.06] px-4 py-3 text-sm text-rose-700 dark:text-rose-300" role="alert">
          <span className="min-w-0 flex-1">{loadError}</span>
          <button onClick={refresh} className="rounded-lg border border-rose-500/30 bg-solid px-3 py-1.5 font-semibold transition hover:bg-rose-500/[0.06]">Try again</button>
        </div>
      )}

      {loading && !result ? (
        <div className="rounded-2xl border border-dashed border-line p-8 text-center text-sm text-mute">Loading your private results…</div>
      ) : result ? (
        <SubjectGrades
          result={result}
          inputs={inputs}
          errors={errors}
          savingKey={savingKey}
          onInput={update}
          onSave={save}
        />
      ) : null}
    </div>
  );
}
