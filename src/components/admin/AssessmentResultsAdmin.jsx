"use client";
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/lib/auth/AuthContext";
import { ASSESSMENTS } from "@/lib/assessment";
import { cx } from "@/components/ui";

const button = "rounded-xl border border-line bg-solid px-3.5 py-2 text-sm font-semibold text-accent transition hover:bg-soft disabled:cursor-not-allowed disabled:opacity-50";
const EMPTY_CONFIG = { CT1: [], CT2: [] };
const numberText = value => String(Number(value.toFixed(2)));
const makeDraft = rows => rows.map(row => ({ course: row.course, active: row.is_active, max: String(row.max_score) }));

/* CR controls submission windows and canonical subject configuration. This
   panel deliberately has no student list, score fields or leaderboard. */
export default function AssessmentResultsAdmin() {
  const { getAssessmentWindows, setAssessmentOpen, getAssessmentConfig, updateAssessmentCourses } = useAuth();
  const [windows, setWindows] = useState([]);
  const [configs, setConfigs] = useState(EMPTY_CONFIG);
  const [configReady, setConfigReady] = useState(false);
  const [drafts, setDrafts] = useState({ CT1: [], CT2: [] });
  const [configStage, setConfigStage] = useState("CT1");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const reload = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [nextWindows, ct1, ct2] = await Promise.all([
        getAssessmentWindows(),
        getAssessmentConfig("CT1"),
        getAssessmentConfig("CT2"),
      ]);
      const nextConfigs = { CT1: ct1, CT2: ct2 };
      setWindows(nextWindows);
      setConfigs(nextConfigs);
      setDrafts({ CT1: makeDraft(ct1), CT2: makeDraft(ct2) });
      setConfigReady(true);
    } catch (reason) {
      setConfigReady(false);
      setError(reason.message || "Could not load assessment windows and subject configuration.");
    } finally {
      setLoading(false);
    }
  }, [getAssessmentWindows, getAssessmentConfig]);

  useEffect(() => { reload(); }, [reload]);

  const toggle = async (assessment, isOpen) => {
    const nextOpen = !isOpen;
    const action = nextOpen ? "open" : "close";
    if (!confirm(`${nextOpen ? "Open" : "Close"} ${assessment} submissions? ${nextOpen ? "Students will be able to save or replace their complete subject marks." : "Students will no longer be able to edit marks; their saved results become read-only."}`)) return;
    setBusy(`window:${assessment}`);
    setError("");
    setNotice("");
    try {
      await setAssessmentOpen(assessment, nextOpen);
      setWindows(current => current.map(window => window.assessment === assessment ? { ...window, isOpen: nextOpen } : window));
      setNotice(`${assessment} submissions are now ${nextOpen ? "open" : "closed"}.`);
      await reload();
    } catch (reason) {
      setError(reason.message || `Could not ${action} ${assessment} submissions.`);
    } finally {
      setBusy(null);
    }
  };

  const updateDraft = (assessment, index, patch) => {
    setDrafts(current => ({
      ...current,
      [assessment]: current[assessment].map((row, rowIndex) => rowIndex === index ? { ...row, ...patch } : row),
    }));
    setError("");
    setNotice("");
  };

  const selectAll = assessment => {
    setDrafts(current => ({ ...current, [assessment]: current[assessment].map(row => ({ ...row, active: true })) }));
    setError("");
    setNotice("");
  };

  const saveConfig = async assessment => {
    if (loading || busy) return;
    setError("");
    setNotice("");
    const selected = drafts[assessment].filter(row => row.active);
    if (!selected.length) {
      setError(`Select at least one ${assessment} subject. No configuration was changed.`);
      return;
    }
    const courses = [];
    for (const row of selected) {
      const text = row.max.trim();
      const maxScore = Number(text);
      if (!text || !Number.isFinite(maxScore) || maxScore <= 0 || maxScore > 1000) {
        setError(`${row.course}: enter a finite maximum greater than 0 and at most 1000. No configuration was changed.`);
        return;
      }
      courses.push({ course: row.course, max_score: maxScore });
    }

    setBusy(`config:${assessment}`);
    try {
      await updateAssessmentCourses(assessment, courses);
      await reload();
      const maximum = courses.reduce((sum, item) => sum + item.max_score, 0);
      setNotice(`${assessment} subjects saved (${courses.length} selected, ${numberText(maximum)} marks total). ${assessment} submissions were closed and must be reopened before students can submit under the new requirements.`);
    } catch (reason) {
      setError(reason.message || `Could not save ${assessment} subjects. Nothing was changed.`);
    } finally {
      setBusy(null);
    }
  };

  const stageSummary = assessment => {
    if (!configReady) return { count: ASSESSMENTS[assessment].courses.length, maximum: ASSESSMENTS[assessment].maximum };
    const active = configs[assessment].filter(row => row.is_active);
    return { count: active.length, maximum: active.reduce((sum, row) => sum + row.max_score, 0) };
  };
  const ct1 = stageSummary("CT1");
  const ct2 = stageSummary("CT2");
  const editorRows = drafts[configStage];
  const selectedRows = editorRows.filter(row => row.active);
  const validSelectedMaxima = selectedRows.every(row => {
    const value = Number(row.max.trim());
    return row.max.trim() !== "" && Number.isFinite(value) && value > 0 && value <= 1000;
  });
  const selectedMaximum = selectedRows.reduce((sum, row) => sum + (Number(row.max) || 0), 0);
  const configBusy = busy === `config:${configStage}`;

  return (
    <div className="grid gap-4">
      <section className="rounded-2xl border border-line bg-card p-4 shadow-card sm:p-5">
        <div className="flex flex-wrap items-start gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-bold text-ink">Results &amp; subject grades</h2>
            <p className="mt-1 text-sm leading-relaxed text-mute">Open a stage only while students should enter or correct their self-reported marks. Closing it makes every student&apos;s saved marks read-only; it does not delete results or change the independent per-subject grading rules.</p>
          </div>
          <button onClick={reload} disabled={loading || !!busy} className={button}>{loading ? "Refreshing…" : "Refresh"}</button>
        </div>
        <div className="mt-4 rounded-xl border border-indigo-400/25 bg-indigo-500/5 px-3.5 py-3 text-sm leading-relaxed text-mute dark:border-rose-400/25 dark:bg-rose-500/5">
          <b className="text-ink">CT1: {numberText(ct1.maximum)} marks · CT2: {numberText(ct2.maximum)} marks · configured maxima across both: {numberText(ct1.maximum + ct2.maximum)} marks.</b> These totals describe configuration only; no combined total is ranked. Every active subject has its own completed-course cohort and average. Cumulative subjects sum only their own active stages. Grades are S for the top 10%, A for the next 20%, B for the next 30%, and C for the remaining 40%, with boundaries rounded up and boundary ties assigned the higher grade.
        </div>
      </section>

      {notice && <p className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-400" role="status">{notice}</p>}
      {error && <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-400" role="alert">{error}</p>}

      {loading && windows.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line p-6 text-center text-sm text-mute">Loading submission windows…</div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {windows.map(window => {
            const summary = stageSummary(window.assessment);
            const pending = busy === `window:${window.assessment}`;
            return (
              <section key={window.assessment} className="rounded-2xl border border-line bg-card p-4 shadow-card sm:p-5">
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <h3 className="text-lg font-bold text-ink">{window.assessment} submissions</h3>
                    <p className="mt-1 text-sm text-mute">{summary.count} active subjects · maximum {numberText(summary.maximum)}</p>
                  </div>
                  <span className={cx("rounded-full px-2.5 py-1 text-xs font-bold", window.isOpen ? "bg-emerald-500/10 text-emerald-400" : "bg-soft text-mute")}>{window.isOpen ? "Open" : "Closed"}</span>
                </div>
                <p className="mt-4 text-sm leading-relaxed text-mute">{window.isOpen ? "Students can currently save a complete set of marks or replace their previous submission under the active subject configuration." : "Student editing is blocked. Students can still view their own previously saved marks and aggregate results, but cannot save changes."}</p>
                <button onClick={() => toggle(window.assessment, window.isOpen)} disabled={loading || !!busy} aria-pressed={window.isOpen} className={cx("mt-4 w-full rounded-xl px-4 py-2.5 text-sm font-bold transition disabled:cursor-not-allowed disabled:opacity-50", window.isOpen ? "border border-rose-500/30 bg-rose-500/5 text-rose-400 hover:bg-rose-500/10" : "bg-gradient-to-br from-indigo-600 to-violet-500 text-white hover:brightness-110 dark:from-rose-800 dark:to-red-600")}>
                  {pending ? "Updating…" : `${window.isOpen ? "Close" : "Open"} ${window.assessment} submissions`}
                </button>
              </section>
            );
          })}
        </div>
      )}

      <section aria-labelledby="assessment-config-heading" className="rounded-2xl border border-line bg-card p-4 shadow-card sm:p-5">
        <div className="flex flex-wrap items-start gap-3">
          <div className="min-w-0 flex-1">
            <h2 id="assessment-config-heading" className="text-lg font-bold text-ink">Assessment subject configuration</h2>
            <p className="mt-1 text-sm leading-relaxed text-mute">Choose canonical subjects and set each selected maximum (greater than 0, at most 1000). Saving is atomic, preserves raw marks for unselected subjects, and closes that stage so it must be reopened under the new requirements.</p>
          </div>
          <button onClick={() => selectAll(configStage)} disabled={!configReady || loading || !!busy} className={button}>Select all {configStage}</button>
        </div>

        <div className="mt-4 flex w-fit rounded-xl border border-line bg-solid p-1" role="tablist" aria-label="Assessment configuration stage">
          {["CT1", "CT2"].map(assessment => (
            <button key={assessment} id={`config-tab-${assessment}`} role="tab" aria-selected={configStage === assessment} aria-controls="assessment-config-panel" onClick={() => { setConfigStage(assessment); setError(""); setNotice(""); }} disabled={!!busy} className={cx("rounded-lg px-5 py-2 text-sm font-semibold transition", configStage === assessment ? "bg-gradient-to-br from-indigo-600 to-violet-500 text-white dark:from-rose-800 dark:to-red-600" : "text-mute hover:bg-soft hover:text-ink")}>{assessment}</button>
          ))}
        </div>

        <div id="assessment-config-panel" role="tabpanel" aria-labelledby={`config-tab-${configStage}`} className="mt-4">
          {loading && !configReady ? (
            <div className="rounded-xl border border-dashed border-line p-6 text-center text-sm text-mute" role="status">Loading canonical {configStage} subjects…</div>
          ) : !configReady ? (
            <div className="rounded-xl border border-dashed border-line p-5 text-sm text-mute">
              Subject configuration is unavailable. Check the error above, ensure migration 0007 is applied, then use Refresh. No student marks are read by this editor.
            </div>
          ) : (
            <>
              <div className="mb-4 rounded-xl border border-line bg-solid px-3.5 py-3 text-sm text-mute" aria-live="polite">
                <b className="text-ink">{selectedRows.length} selected · dynamic configured maxima total {validSelectedMaxima ? numberText(selectedMaximum) : "—"} marks.</b> At least one subject is required. Unselected rows remain stored with their previous saved maximum and are not included in that subject&apos;s results, ranks or grades; this total never ranks students.
              </div>
              <div className="grid gap-3">
                {editorRows.map((row, index) => {
                  const inputId = `config-${configStage}-${index}-max`;
                  return (
                    <div key={row.course} className={cx("grid gap-3 rounded-xl border p-3.5 sm:grid-cols-[minmax(0,1fr)_150px] sm:items-center", row.active ? "border-indigo-400/30 bg-indigo-500/5 dark:border-rose-400/25 dark:bg-rose-500/5" : "border-line bg-solid")}>
                      <label className="flex cursor-pointer items-start gap-3 text-sm font-semibold text-ink">
                        <input type="checkbox" checked={row.active} onChange={event => updateDraft(configStage, index, { active: event.target.checked })} disabled={loading || !!busy} className="mt-0.5 size-4 shrink-0 accent-indigo-600 dark:accent-rose-500" />
                        <span>{row.course}<span className="mt-0.5 block text-xs font-normal text-mute">{row.active ? "Required in stage submissions and this subject’s independent cohort" : "Inactive · raw previous marks preserved"}</span></span>
                      </label>
                      <label htmlFor={inputId} className="grid gap-1 text-xs font-semibold text-mute">
                        Maximum marks
                        <input id={inputId} aria-label={`${row.course} maximum marks`} type="number" inputMode="decimal" min="0" max="1000" step="any" value={row.max} onChange={event => updateDraft(configStage, index, { max: event.target.value })} disabled={!row.active || loading || !!busy} className="w-full rounded-lg border border-line bg-solid px-3 py-2 text-sm font-normal text-ink outline-none transition focus:border-indigo-500 disabled:cursor-not-allowed disabled:opacity-55 dark:focus:border-rose-400" />
                      </label>
                    </div>
                  );
                })}
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <button onClick={() => saveConfig(configStage)} disabled={loading || !!busy} className="rounded-xl bg-gradient-to-br from-indigo-600 to-violet-500 px-5 py-2.5 text-sm font-bold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50 dark:from-rose-800 dark:to-red-600">{configBusy ? "Saving subjects…" : `Save ${configStage} subjects`}</button>
                <p className="max-w-xl text-xs leading-relaxed text-mute">Only selected {configStage} subject names and numeric maxima are sent. A successful save closes {configStage}; use its Open button above before students enter new marks.</p>
              </div>
            </>
          )}
        </div>
      </section>

      {!loading && !error && windows.length === 0 && <div className="rounded-xl border border-dashed border-line p-6 text-center text-sm text-mute">No assessment windows were returned. Check that migrations 0006 and 0007 are applied, then refresh.</div>}
      <p className="text-xs leading-relaxed text-mute">This tool never displays individual student names or marks. Students see only their own subject scores plus privacy-safe aggregates; no leaderboard is available here or on the student results page.</p>
    </div>
  );
}
