"use client";
import { useEffect, useState } from "react";
import { ASSESSMENT_TABS, assessmentCourses, validateAssessmentMarks } from "@/lib/assessment";
import { AUTH } from "@/lib/auth/config";
import { useAuth } from "@/lib/auth/AuthContext";
import { cx } from "@/components/ui";
import ResultSummary from "./ResultSummary";

const EMPTY_RESULTS = { CT1: null, CT2: null, ALL: null };
const EMPTY_DIRTY = { CT1: false, CT2: false };
const inputClass = "w-full rounded-lg border border-line bg-solid px-3 py-2.5 text-sm text-ink outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 read-only:bg-soft read-only:text-mute disabled:cursor-wait disabled:opacity-60 dark:focus:border-blue-400";

function courseInputs(assessment, result, previous = null) {
  const scores = new Map((result?.marks || []).map(mark => [mark.course, mark.score]));
  const courses = Array.isArray(result?.courses) ? result.courses : assessmentCourses(assessment);
  return Object.fromEntries(courses.map(({ course }) => [course,
    previous && Object.hasOwn(previous, course)
      ? previous[course]
      : scores.has(course) ? String(scores.get(course)) : "",
  ]));
}

function initialInputs(results) {
  return Object.fromEntries(["CT1", "CT2"].map(assessment => [assessment, courseInputs(assessment, results[assessment])]));
}

export default function Results() {
  const { user, status, openAuth, getAssessmentResult, submitAssessmentMarks } = useAuth();
  const [active, setActive] = useState("CT1");
  const [attempt, setAttempt] = useState(0);
  const [results, setResults] = useState(EMPTY_RESULTS);
  const [loadErrors, setLoadErrors] = useState({});
  const [loading, setLoading] = useState(false);
  const [inputs, setInputs] = useState(() => initialInputs(EMPTY_RESULTS));
  const [dirty, setDirty] = useState(EMPTY_DIRTY);
  const [formErrors, setFormErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");

  /* All three views come from their own privacy-safe RPC, in parallel. A retry
     after either stage save also refreshes every independent cumulative subject. */
  useEffect(() => {
    let alive = true;
    setResults(EMPTY_RESULTS);
    setLoadErrors({});
    if (!user) {
      setLoading(false);
      setNotice("");
      setInputs(initialInputs(EMPTY_RESULTS));
      setDirty(EMPTY_DIRTY);
      return () => { alive = false; };
    }
    setLoading(true);
    Promise.allSettled(ASSESSMENT_TABS.map(({ id }) => getAssessmentResult(id))).then(settled => {
      if (!alive) return;
      const nextResults = { ...EMPTY_RESULTS };
      const nextErrors = {};
      settled.forEach((entry, index) => {
        const assessment = ASSESSMENT_TABS[index].id;
        if (entry.status === "fulfilled") nextResults[assessment] = entry.value;
        else nextErrors[assessment] = entry.reason?.message || "Could not load this result. Please try again.";
      });
      setResults(nextResults);
      setLoadErrors(nextErrors);
      setLoading(false);
    });
    return () => { alive = false; };
  }, [user?.id, attempt, getAssessmentResult]);

  useEffect(() => {
    /* Refresh only pristine stages. A save/refresh must not destroy the other
       stage's unsaved draft or leak that draft after the account signs out. */
    setInputs(current => ({
      CT1: courseInputs("CT1", results.CT1, dirty.CT1 ? current.CT1 : null),
      CT2: courseInputs("CT2", results.CT2, dirty.CT2 ? current.CT2 : null),
    }));
    setFormErrors({});
  }, [results.CT1, results.CT2, user?.id]);

  const retry = () => { setNotice(""); setAttempt(value => value + 1); };
  const selectTab = id => {
    setActive(id);
    setFormErrors({});
    setNotice("");
  };
  const updateScore = (assessment, course, value) => {
    setInputs(current => ({ ...current, [assessment]: { ...current[assessment], [course]: value } }));
    setDirty(current => ({ ...current, [assessment]: true }));
    setFormErrors(current => ({ ...current, [course]: "", form: "" }));
    setNotice("");
  };

  const save = async (event, assessment) => {
    event.preventDefault();
    if (saving || loading) return;
    if (!results[assessment]?.isOpen) {
      setFormErrors({ form: `${assessment} submissions are closed. Reload to check whether the CR has opened them.` });
      return;
    }
    const { valid, marks, errors } = validateAssessmentMarks(assessment, inputs[assessment], results[assessment]?.courses);
    setFormErrors(errors);
    setNotice("");
    if (!valid) return;
    setSaving(true);
    try {
      await submitAssessmentMarks(assessment, marks, results[assessment]?.courses);
      setDirty(current => ({ ...current, [assessment]: false }));
      setNotice(`${assessment} marks saved.`);
      setAttempt(value => value + 1);
    } catch (error) {
      setFormErrors({ form: error.message || "Could not save your marks. Nothing was changed; please try again." });
    } finally {
      setSaving(false);
    }
  };

  if (status === "loading") return <div className="rounded-2xl border border-dashed border-line p-6 text-center text-mute">Checking your login…</div>;
  if (!user) {
    return (
      <div className="mx-auto mt-10 max-w-md rounded-2xl border border-line bg-card p-6 text-center sm:p-8">
        <div className="mb-3 text-3xl">🔒</div>
        <h2 className="mb-2 text-xl font-semibold text-ink">Log in to see your results</h2>
        <p className="mb-5 text-sm leading-relaxed text-mute">Your subject marks, independent subject ranks and relative grades are private to your account. Use the same roll-number login as the rest of the hub.</p>
        <button onClick={() => openAuth("login")} className="rounded-lg bg-blue-600 px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 dark:bg-blue-500 dark:text-slate-950 dark:hover:bg-blue-400">Log in</button>
      </div>
    );
  }

  const result = results[active];
  const failedTabs = Object.keys(loadErrors);
  const hasAnyResult = Object.values(results).some(Boolean);
  const stageCourses = active === "ALL" ? [] : result ? result.courses : assessmentCourses(active);
  const stageMaximum = stageCourses.reduce((sum, item) => sum + item.max, 0);
  const stage = active === "ALL" ? null : { courses: stageCourses };
  const editable = active !== "ALL" && result?.isOpen && !loading && !saving;

  return (
    <div>
      <div className="mb-5 rounded-xl border border-line bg-card p-4 sm:p-5">
        <div className="flex flex-wrap items-start gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-xl font-semibold text-ink">Subject-wise assessment results</h2>
            <p className="mt-1 text-sm text-mute">Signed in as <b className="text-ink">{user.name}</b> · {user.rollNo}</p>
          </div>
          <button onClick={retry} disabled={loading || saving} className="rounded-lg border border-line bg-solid px-3.5 py-2 text-sm font-semibold text-accent transition hover:bg-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50">Refresh all</button>
        </div>
        <p className="mt-3 text-xs leading-relaxed text-mute">Marks are self-reported. Each course has its own completed-student cohort, class average, rank, ties and S/A/B/C/D grade; no all-subject total is ranked. Only you can see your scores, and aggregates never reveal another student&apos;s name or marks. There is no leaderboard.</p>
        {AUTH.demoMode && <p className="mt-2 text-xs text-amber-700 dark:text-amber-300"><b>Demo:</b> marks and windows are saved only in this browser.</p>}
      </div>

      <div className="mb-5 flex rounded-xl border border-line bg-card p-1" role="tablist" aria-label="Assessment results">
        {ASSESSMENT_TABS.map(tab => (
          <button key={tab.id} id={`result-tab-${tab.id}`} role="tab" aria-selected={active === tab.id} aria-controls={`result-panel-${tab.id}`} onClick={() => selectTab(tab.id)} className={cx("flex-1 rounded-lg px-3 py-2.5 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue-500", active === tab.id ? "bg-blue-600 text-white dark:bg-blue-500 dark:text-slate-950" : "text-mute hover:bg-soft hover:text-ink")}>
            {tab.label}
          </button>
        ))}
      </div>

      {loading && (hasAnyResult || notice) && <p className="mb-4 rounded-lg border border-line bg-card px-4 py-2.5 text-sm text-mute" role="status"><span className="mr-2 inline-block size-2 animate-pulse rounded-full bg-blue-500" />Syncing CT1, CT2 and cumulative results…</p>}
      {!loading && notice && <p className="mb-4 rounded-lg border border-emerald-500/30 bg-emerald-500/[0.06] px-4 py-3 text-sm text-emerald-700 dark:text-emerald-300" role="status">{notice}{failedTabs.length === 0 && " Results are up to date."}</p>}
      {failedTabs.length > 0 && !loading && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-rose-500/30 bg-rose-500/[0.06] px-4 py-3 text-sm text-rose-700 dark:text-rose-300" role="alert">
          <span className="min-w-0 flex-1"><b>Some results could not be refreshed.</b> {loadErrors[failedTabs[0]]}</span>
          <button onClick={retry} className="rounded-lg border border-rose-500/30 bg-solid px-3 py-1.5 font-semibold transition hover:bg-rose-500/[0.06] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-500">Try all again</button>
        </div>
      )}

      <div id={`result-panel-${active}`} role="tabpanel" aria-labelledby={`result-tab-${active}`} className="grid gap-5">
        {(loading || !loadErrors[active]) && !result ? (
          <div className="rounded-2xl border border-dashed border-line p-8 text-center text-sm text-mute">Loading your private result…</div>
        ) : !result ? (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/[0.06] p-6 text-center">
            <p className="text-sm text-rose-700 dark:text-rose-300">{loadErrors[active] || "This result is not available."}</p>
            <button onClick={retry} className="mt-3 rounded-lg border border-line bg-solid px-4 py-2 text-sm font-semibold text-accent transition hover:bg-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">Try again</button>
          </div>
        ) : (
          <>
            <ResultSummary result={result} stageResults={{ CT1: results.CT1, CT2: results.CT2 }} />
            {stage ? (
              <section className="rounded-xl border border-line bg-card p-4 sm:p-5">
                <div className="mb-4 flex flex-wrap items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <h3 className="text-lg font-semibold text-ink">{active} subject marks</h3>
                    <p className="mt-1 text-sm text-mute">All {stage.courses.length} active subjects are required to save this stage · configured maxima total {stageMaximum} marks. Grades still use each subject independently.</p>
                  </div>
                  <span className={cx("rounded-md border px-2.5 py-1 text-xs font-semibold", result.isOpen ? "border-emerald-500/25 bg-emerald-500/[0.06] text-emerald-700 dark:text-emerald-300" : "border-line bg-soft text-mute")}>{result.isOpen ? "Submissions open" : "Read only · closed"}</span>
                </div>
                <form onSubmit={event => save(event, active)} noValidate className="grid gap-4">
                  <div className="grid gap-3 md:grid-cols-2">
                    {stage.courses.map(({ course, max }) => (
                      <label key={course} className="grid gap-1.5 text-sm font-semibold text-ink">
                        <span>{course} <span className="font-normal text-mute">(max {max})</span></span>
                        <span className="relative block">
                          <input type="number" inputMode="decimal" min="0" max={max} step="any" required autoComplete="off" name={course} value={inputs[active][course] ?? ""} onChange={event => updateScore(active, course, event.target.value)} readOnly={!result.isOpen} disabled={loading || saving} placeholder="Not submitted" aria-invalid={!!formErrors[course]} aria-describedby={formErrors[course] ? `${active}-${course}-error` : undefined} className={cx(inputClass, "pr-14", formErrors[course] && "border-rose-500")} />
                          <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs text-mute">/ {max}</span>
                        </span>
                        {formErrors[course] && <span id={`${active}-${course}-error`} className="text-xs font-medium text-rose-700 dark:text-rose-300">{formErrors[course]}</span>}
                      </label>
                    ))}
                  </div>
                  {formErrors.form && <p className="rounded-lg border border-rose-500/30 bg-rose-500/[0.06] px-3 py-2 text-sm text-rose-700 dark:text-rose-300" role="alert">{formErrors.form}</p>}
                  <div className="flex flex-wrap items-center gap-3">
                    <button type="submit" disabled={!editable} className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 disabled:cursor-not-allowed disabled:opacity-45 dark:bg-blue-500 dark:text-slate-950 dark:hover:bg-blue-400">{saving ? "Saving marks…" : loading ? "Syncing…" : result.isOpen ? `Save ${active} marks` : `${active} is closed`}</button>
                    <p className="max-w-xl text-xs leading-relaxed text-mute">{result.isOpen ? "Saving replaces this stage’s complete subject object only. Blank or invalid scores are never sent." : "The CR has closed editing. Your previously saved marks remain visible above; blanks mean no saved mark, not zero."}</p>
                  </div>
                </form>
              </section>
            ) : (
              <p className="rounded-xl border border-line bg-card px-4 py-3 text-sm leading-relaxed text-mute">Cumulative view is read-only. Enter or correct scores on the CT1 and CT2 tabs while their individual submission windows are open; saving either stage refreshes only that same subject&apos;s cumulative score, class cohort, rank and grade.</p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
