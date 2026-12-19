"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "@/lib/auth/AuthContext";
import { RESULT_STAGES, RESULT_SUBJECTS } from "@/lib/assessment";
import { cx } from "@/components/ui";

const keyFor = (assessment, course) => `${assessment}\u0000${course}`;
const button = "rounded-xl border border-line bg-solid px-3.5 py-2 text-sm font-semibold text-accent transition hover:bg-soft disabled:cursor-not-allowed disabled:opacity-50";
const EMPTY_CONFIG = { CT1: [], CT2: [] };
const numberText = value => String(Number(value.toFixed(2)));
const markText = value => value === null || value === undefined ? "—" : numberText(value);
const makeDraft = rows => rows.map(row => ({ course: row.course, active: row.is_active, max: String(row.max_score) }));

/* CR controls each subject+exam window, the per-exam maxima, and can inspect
   every student's saved marks by roll number (never names or emails). */
export default function AssessmentResultsAdmin() {
  const { getAssessmentConfig, updateAssessmentCourses, getSubjectWindows, setSubjectOpen, getAllMarks, setStudentMark } = useAuth();
  const [configs, setConfigs] = useState(EMPTY_CONFIG);
  const [configReady, setConfigReady] = useState(false);
  const [drafts, setDrafts] = useState({ CT1: [], CT2: [] });
  const [windows, setWindows] = useState({});
  const [marks, setMarks] = useState([]);
  const [edits, setEdits] = useState({});
  const [rowErrors, setRowErrors] = useState({});
  const [sort, setSort] = useState({ key: "roll", dir: "asc" });
  const [configStage, setConfigStage] = useState("CT1");
  const [marksSubject, setMarksSubject] = useState(RESULT_SUBJECTS[0]?.course || "");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const reload = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [ct1, ct2, windowRows, markRows] = await Promise.all([
        getAssessmentConfig("CT1"),
        getAssessmentConfig("CT2"),
        getSubjectWindows(),
        getAllMarks(),
      ]);
      const nextConfigs = { CT1: ct1, CT2: ct2 };
      setConfigs(nextConfigs);
      setDrafts({ CT1: makeDraft(ct1), CT2: makeDraft(ct2) });
      setWindows(Object.fromEntries(windowRows.map(row => [keyFor(row.assessment, row.course), row.isOpen])));
      setMarks(markRows);
      setConfigReady(true);
    } catch (reason) {
      setConfigReady(false);
      setError(reason.message || "Could not load the results admin data.");
    } finally {
      setLoading(false);
    }
  }, [getAssessmentConfig, getSubjectWindows, getAllMarks]);

  useEffect(() => { reload(); }, [reload]);

  /* Switching the inspected subject starts a fresh edit buffer. */
  useEffect(() => { setEdits({}); setRowErrors({}); }, [marksSubject]);

  const activeWindows = RESULT_STAGES.length * RESULT_SUBJECTS.length;
  const openWindows = Object.values(windows).filter(Boolean).length;

  const toggleWindow = async (assessment, course, isOpen) => {
    const nextOpen = !isOpen;
    if (!confirm(`${nextOpen ? "Open" : "Close"} ${course} ${assessment} submissions?`)) return;
    const key = keyFor(assessment, course);
    setBusy(`window:${key}`);
    setError("");
    setNotice("");
    try {
      await setSubjectOpen(assessment, course, nextOpen);
      setWindows(current => ({ ...current, [key]: nextOpen }));
      setNotice(`${course} ${assessment} submissions are now ${nextOpen ? "open" : "closed"}.`);
    } catch (reason) {
      setError(reason.message || `Could not ${nextOpen ? "open" : "close"} ${course} ${assessment}.`);
    } finally {
      setBusy("");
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
      setNotice(`${assessment} subjects saved (${courses.length} selected, ${numberText(maximum)} marks). All ${assessment} subject windows were closed; reopen the ones you need.`);
    } catch (reason) {
      setError(reason.message || `Could not save ${assessment} subjects. Nothing was changed.`);
    } finally {
      setBusy("");
    }
  };

  const configFor = (assessment, course) => configs[assessment].find(row => row.course === course);
  const editorRows = drafts[configStage];
  const selectedRows = editorRows.filter(row => row.active);
  const validSelectedMaxima = selectedRows.every(row => {
    const value = Number(row.max.trim());
    return row.max.trim() !== "" && Number.isFinite(value) && value > 0 && value <= 1000;
  });
  const selectedMaximum = selectedRows.reduce((sum, row) => sum + (Number(row.max) || 0), 0);
  const configBusy = busy === `config:${configStage}`;

  const sortHeader = (label, key, align = "left") => (
    <th
      scope="col"
      aria-sort={sort.key === key ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}
      className={cx("px-3 py-2 font-semibold", align === "right" ? "text-right" : "text-left")}
    >
      <button
        type="button"
        onClick={() => changeSort(key)}
        className={cx("inline-flex items-center gap-1 uppercase tracking-wide transition hover:text-ink", sort.key === key ? "text-ink" : "text-mute")}
      >
        {label}
        <span aria-hidden="true" className="text-[9px]">{sort.key === key ? (sort.dir === "asc" ? "▲" : "▼") : "↕"}</span>
      </button>
    </th>
  );

  const marksByRoll = useMemo(() => {
    const map = new Map();
    for (const student of marks) {
      const inner = new Map();
      for (const mark of student.marks) inner.set(keyFor(mark.assessment, mark.course), mark.score);
      map.set(student.rollNo, inner);
    }
    return map;
  }, [marks]);

  const subjectRow = RESULT_SUBJECTS.find(subject => subject.course === marksSubject) || RESULT_SUBJECTS[0];
  const countWith = assessment => marks.filter(student => marksByRoll.get(student.rollNo)?.get(keyFor(assessment, subjectRow.course)) !== undefined).length;

  const changeSort = key => {
    setSort(current => current.key === key
      ? { key, dir: current.dir === "asc" ? "desc" : "asc" }
      : { key, dir: key === "roll" ? "asc" : "desc" });
  };

  /* Sorting follows saved marks. Unsaved input does not move rows mid-edit;
     saving applies the new order. Rows without a mark always sit at the end. */
  const visibleMarks = useMemo(() => {
    const valueForSort = (student, assessment) => {
      const saved = marksByRoll.get(student.rollNo)?.get(keyFor(assessment, subjectRow?.course));
      if (saved === undefined) return null;
      const number = Number(saved);
      return Number.isFinite(number) ? number : null;
    };
    const totalForSort = student => {
      const ct1 = valueForSort(student, "CT1");
      const ct2 = valueForSort(student, "CT2");
      return ct1 === null || ct2 === null ? null : ct1 + ct2;
    };
    const sorted = [...marks];
    sorted.sort((a, b) => {
      if (sort.key === "roll") {
        return sort.dir === "asc" ? a.rollNo.localeCompare(b.rollNo) : b.rollNo.localeCompare(a.rollNo);
      }
      const direction = sort.dir === "asc" ? 1 : -1;
      const av = sort.key === "total" ? totalForSort(a) : valueForSort(a, sort.key);
      const bv = sort.key === "total" ? totalForSort(b) : valueForSort(b, sort.key);
      if (av === null && bv === null) return a.rollNo.localeCompare(b.rollNo);
      if (av === null) return 1;
      if (bv === null) return -1;
      return (av - bv) * direction || a.rollNo.localeCompare(b.rollNo);
    });
    return sorted;
  }, [marks, sort, marksByRoll, subjectRow]);

  /* CR-only class position for the inspected subject. Ranks use the saved
     CT1 + CT2 total only, so an unsaved edit never moves a student until it is
     saved. Tied totals share a rank (1, 2, 2, 4); rows missing either mark are
     unranked. Students never receive this number. */
  const rankByRoll = useMemo(() => {
    const ranks = new Map();
    const course = subjectRow?.course;
    if (!course) return ranks;
    const totals = [];
    for (const student of marks) {
      const inner = marksByRoll.get(student.rollNo);
      const ct1 = inner?.get(keyFor("CT1", course));
      const ct2 = inner?.get(keyFor("CT2", course));
      if (ct1 === undefined || ct2 === undefined) continue;
      const total = Number(ct1) + Number(ct2);
      if (!Number.isFinite(total)) continue;
      totals.push({ rollNo: student.rollNo, total });
    }
    totals.sort((a, b) => b.total - a.total || a.rollNo.localeCompare(b.rollNo));
    let previousTotal = null;
    let previousRank = 0;
    totals.forEach((entry, index) => {
      if (previousTotal === null || entry.total !== previousTotal) {
        previousTotal = entry.total;
        previousRank = index + 1;
      }
      ranks.set(entry.rollNo, previousRank);
    });
    return ranks;
  }, [marks, marksByRoll, subjectRow]);

  const editKey = (roll, assessment) => `${roll}\u0000${assessment}`;
  const savedTextFor = (roll, assessment) => {
    const value = marksByRoll.get(roll)?.get(keyFor(assessment, subjectRow?.course));
    return value === undefined ? "" : String(value);
  };
  const valueFor = (roll, assessment) => {
    const key = editKey(roll, assessment);
    return Object.hasOwn(edits, key) ? edits[key] : savedTextFor(roll, assessment);
  };
  const updateMark = (roll, assessment, value) => {
    setEdits(current => ({ ...current, [editKey(roll, assessment)]: value }));
    setRowErrors(current => ({ ...current, [roll]: "" }));
    setNotice("");
  };
  const changedFor = student => {
    if (!subjectRow) return [];
    return RESULT_STAGES.flatMap(assessment => {
      const value = valueFor(student.rollNo, assessment);
      if (value.trim() === savedTextFor(student.rollNo, assessment)) return [];
      return [{
        assessment,
        value: value.trim(),
        maximum: configFor(assessment, subjectRow.course)?.max_score,
      }];
    });
  };
  const saveRow = async student => {
    const changed = changedFor(student);
    if (!changed.length || busy) return;
    setBusy(`marks:${student.rollNo}`);
    setRowErrors(current => ({ ...current, [student.rollNo]: "" }));
    setNotice("");
    try {
      for (const cell of changed) {
        await setStudentMark(
          student.rollNo,
          cell.assessment,
          subjectRow.course,
          cell.value === "" ? null : cell.value,
          cell.maximum,
        );
      }
      setMarks(current => current.map(entry => {
        if (entry.rollNo !== student.rollNo) return entry;
        const next = entry.marks.filter(mark =>
          !(mark.course === subjectRow.course && changed.some(cell => cell.assessment === mark.assessment)));
        for (const cell of changed) {
          if (cell.value !== "") next.push({ assessment: cell.assessment, course: subjectRow.course, score: Number(cell.value) });
        }
        return { ...entry, marks: next };
      }));
      setEdits(current => {
        const next = { ...current };
        for (const cell of changed) delete next[editKey(student.rollNo, cell.assessment)];
        return next;
      });
      setNotice(`${student.rollNo} · ${subjectRow.short}: marks saved.`);
    } catch (reason) {
      setRowErrors(current => ({ ...current, [student.rollNo]: reason.message || "Could not save this student's marks. Refreshing the table." }));
      setEdits({});
      await reload();
    } finally {
      setBusy("");
    }
  };

  return (
    <div className="grid gap-4">
      <section className="rounded-2xl border border-line bg-card p-4 shadow-card sm:p-5">
        <div className="flex flex-wrap items-start gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-bold text-ink">Results &amp; subject windows</h2>
            <p className="mt-1 text-sm leading-relaxed text-mute">Open or close each subject exam independently. Students save one subject mark at a time, see their CT1/CT2/total, and get live average, median and submission counts. No rank or grade is shown.</p>
          </div>
          <button onClick={reload} disabled={loading || !!busy} className={button}>{loading ? "Refreshing…" : "Refresh"}</button>
        </div>
        <div className="mt-4 rounded-xl border border-indigo-400/25 bg-indigo-500/5 px-3.5 py-3 text-sm leading-relaxed text-mute dark:border-rose-400/25 dark:bg-rose-500/5">
          <b className="text-ink">{openWindows} of {activeWindows} subject windows open.</b> Opening a window lets students save or replace that one subject mark. Closing it keeps saved marks visible but read-only.
        </div>
      </section>

      {notice && <p className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-400" role="status">{notice}</p>}
      {error && <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-400" role="alert">{error}</p>}

      <section aria-labelledby="windows-heading" className="rounded-2xl border border-line bg-card p-4 shadow-card sm:p-5">
        <h2 id="windows-heading" className="text-lg font-bold text-ink">Submission windows</h2>
        <p className="mt-1 text-sm text-mute">One switch per subject and exam. Inactive subjects stay read-only until reactivated below.</p>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[620px] border-collapse text-sm">
            <thead>
              <tr className="text-left text-[11px] uppercase tracking-wide text-mute">
                <th className="px-2 py-2 font-semibold">Subject</th>
                {RESULT_STAGES.map(assessment => <th key={assessment} className="px-2 py-2 text-center font-semibold">{assessment}</th>)}
              </tr>
            </thead>
            <tbody>
              {RESULT_SUBJECTS.map(subject => (
                <tr key={subject.course} className="border-t border-line">
                  <th scope="row" className="px-2 py-2 text-left">
                    <span className="font-semibold text-ink">{subject.short}</span>
                    <span className="block text-[11px] font-normal text-mute">{subject.course}</span>
                  </th>
                  {RESULT_STAGES.map(assessment => {
                    const key = keyFor(assessment, subject.course);
                    const isOpen = windows[key] === true;
                    const active = configFor(assessment, subject.course)?.is_active === true;
                    const pending = busy === `window:${key}`;
                    return (
                      <td key={assessment} className="px-2 py-2 text-center">
                        <button
                          type="button"
                          onClick={() => toggleWindow(assessment, subject.course, isOpen)}
                          disabled={!active || loading || !!busy}
                          aria-pressed={isOpen}
                          className={cx("w-full rounded-lg border px-2.5 py-1.5 text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-45",
                            isOpen ? "border-rose-500/30 bg-rose-500/10 text-rose-400 hover:bg-rose-500/15" : "border-emerald-500/30 bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/15")}
                        >
                          {pending ? "…" : !active ? "Inactive" : isOpen ? "Close" : "Open"}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-labelledby="marks-heading" className="rounded-2xl border border-line bg-card p-4 shadow-card sm:p-5">
        <div className="flex flex-wrap items-start gap-3">
          <div className="min-w-0 flex-1">
            <h2 id="marks-heading" className="text-lg font-bold text-ink">Student marks</h2>
            <p className="mt-1 text-sm text-mute">CR-only. Edit any student&apos;s CT1/CT2 mark and save; blank + Save clears that mark. Corrections work even while the subject window is closed. Roll numbers only, no names or emails.</p>
          </div>
          <span className="rounded-full bg-soft px-2.5 py-1 text-xs font-bold text-mute">{marks.length} students</span>
        </div>

        <div className="mt-4 flex flex-wrap gap-1.5">
          {RESULT_SUBJECTS.map(subject => (
            <button
              key={subject.course}
              type="button"
              onClick={() => setMarksSubject(subject.course)}
              aria-pressed={marksSubject === subject.course}
              className={cx("rounded-lg border px-3 py-1.5 text-xs font-semibold transition",
                marksSubject === subject.course ? "border-indigo-400/40 bg-indigo-500/15 text-ink" : "border-line bg-solid text-mute hover:bg-soft hover:text-ink")}
            >
              {subject.short}
            </button>
          ))}
        </div>

        <p className="mt-2 text-xs text-mute">Click <b className="text-ink">Roll no.</b>, <b className="text-ink">CT1</b>, <b className="text-ink">CT2</b> or <b className="text-ink">Total</b> to sort; click again to reverse. Rows without that mark stay at the end. <b className="text-ink">Rank</b> is the class position for this subject by saved CT1 + CT2 total; ties share a rank, and students missing either mark are unranked.</p>

        {loading && marks.length === 0 ? (
          <p className="mt-4 rounded-xl border border-dashed border-line p-6 text-center text-sm text-mute">Loading student marks…</p>
        ) : (
          <>
            <p className="mt-3 text-xs text-mute">{subjectRow?.short}: CT1 submitted {countWith("CT1")} · CT2 submitted {countWith("CT2")} · maximum {numberText((configFor("CT1", subjectRow?.course)?.max_score || 0) + (configFor("CT2", subjectRow?.course)?.max_score || 0))} marks.</p>
            <div className="mt-3 max-h-[32rem] overflow-auto rounded-xl border border-line">
              <table className="w-full min-w-[700px] border-collapse text-sm">
                <thead className="sticky top-0 bg-solid">
                  <tr className="text-left text-[11px] uppercase tracking-wide text-mute">
                    {sortHeader("Roll no.", "roll")}
                    {sortHeader("CT1", "CT1", "right")}
                    {sortHeader("CT2", "CT2", "right")}
                    {sortHeader("Total", "total", "right")}
                    <th
                      scope="col"
                      title="Class position for this subject by saved CT1 + CT2 total. Ties share a rank."
                      className="px-3 py-2 text-right font-semibold"
                    >
                      Rank
                    </th>
                    <th className="px-3 py-2 text-right font-semibold">Save</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleMarks.map(student => {
                    const ct1Text = valueFor(student.rollNo, "CT1");
                    const ct2Text = valueFor(student.rollNo, "CT2");
                    const toNumber = text => text.trim() === "" ? null : Number(text);
                    const ct1 = toNumber(ct1Text);
                    const ct2 = toNumber(ct2Text);
                    const total = ct1 !== null && ct2 !== null && Number.isFinite(ct1) && Number.isFinite(ct2) ? ct1 + ct2 : null;
                    const changed = changedFor(student).length > 0;
                    const rowSaving = busy === `marks:${student.rollNo}`;
                    const rowError = rowErrors[student.rollNo];
                    const rank = rankByRoll.get(student.rollNo);
                    return (
                      <tr key={student.rollNo} className="border-t border-line">
                        <th scope="row" className="px-3 py-1.5 text-left font-mono text-xs font-semibold text-ink">
                          {student.rollNo}
                          {rowError && <span className="mt-1 block max-w-[14rem] whitespace-normal text-[11px] font-medium text-rose-400" role="alert">{rowError}</span>}
                        </th>
                        {RESULT_STAGES.map(assessment => {
                          const maximum = configFor(assessment, subjectRow?.course)?.max_score;
                          return (
                            <td key={assessment} className="px-2 py-1.5 text-right">
                              <input
                                type="number"
                                inputMode="decimal"
                                min="0"
                                max={maximum || undefined}
                                step="any"
                                autoComplete="off"
                                aria-label={`${student.rollNo} ${subjectRow?.short} ${assessment} mark`}
                                value={assessment === "CT1" ? ct1Text : ct2Text}
                                disabled={rowSaving}
                                onChange={event => updateMark(student.rollNo, assessment, event.target.value)}
                                placeholder="—"
                                className="w-20 rounded-lg border border-line bg-solid px-2 py-1.5 text-right text-sm text-ink outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 disabled:opacity-60 dark:focus:border-sky-400"
                              />
                            </td>
                          );
                        })}
                        <td className="px-3 py-1.5 text-right font-semibold text-ink">{markText(total)}</td>
                        <td className="px-3 py-1.5 text-right">
                          {rank === undefined ? (
                            <span className="text-mute" title="Needs both CT1 and CT2 saved">—</span>
                          ) : (
                            <span className="inline-flex min-w-6 justify-center rounded-md bg-soft px-1.5 py-0.5 font-mono text-xs font-bold text-ink" title={`Rank ${rank} in ${subjectRow?.short} by saved total`}>{rank}</span>
                          )}
                        </td>
                        <td className="px-3 py-1.5 text-right">
                          <button
                            type="button"
                            onClick={() => saveRow(student)}
                            disabled={!changed || !!busy}
                            className="rounded-lg bg-indigo-600 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-40 dark:bg-blue-700 dark:hover:bg-blue-600"
                          >
                            {rowSaving ? "Saving…" : "Save"}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      <section aria-labelledby="assessment-config-heading" className="rounded-2xl border border-line bg-card p-4 shadow-card sm:p-5">
        <div className="flex flex-wrap items-start gap-3">
          <div className="min-w-0 flex-1">
            <h2 id="assessment-config-heading" className="text-lg font-bold text-ink">Subject maxima</h2>
            <p className="mt-1 text-sm leading-relaxed text-mute">Choose the active subjects and set each exam&apos;s maximum. Saving closes that stage&apos;s subject windows; reopen them above when students should enter marks.</p>
          </div>
          <button onClick={() => selectAll(configStage)} disabled={!configReady || loading || !!busy} className={button}>Select all {configStage}</button>
        </div>

        <div className="mt-4 flex w-fit rounded-xl border border-line bg-solid p-1" role="tablist" aria-label="Assessment configuration stage">
          {RESULT_STAGES.map(assessment => (
            <button key={assessment} id={`config-tab-${assessment}`} role="tab" aria-selected={configStage === assessment} aria-controls="assessment-config-panel" onClick={() => { setConfigStage(assessment); setError(""); setNotice(""); }} disabled={!!busy} className={cx("rounded-lg px-5 py-2 text-sm font-semibold transition", configStage === assessment ? "bg-gradient-to-br from-indigo-600 to-violet-500 text-white dark:from-blue-800 dark:to-sky-600" : "text-mute hover:bg-soft hover:text-ink")}>{assessment}</button>
          ))}
        </div>

        <div id="assessment-config-panel" role="tabpanel" aria-labelledby={`config-tab-${configStage}`} className="mt-4">
          {loading && !configReady ? (
            <div className="rounded-xl border border-dashed border-line p-6 text-center text-sm text-mute" role="status">Loading {configStage} subjects…</div>
          ) : !configReady ? (
            <div className="rounded-xl border border-dashed border-line p-5 text-sm text-mute">Subject configuration is unavailable. Check the error above, ensure migration 0010 is applied, then refresh.</div>
          ) : (
            <>
              <div className="mb-4 rounded-xl border border-line bg-solid px-3.5 py-3 text-sm text-mute" aria-live="polite">
                <b className="text-ink">{selectedRows.length} selected · configured maxima total {validSelectedMaxima ? numberText(selectedMaximum) : "—"} marks.</b> At least one subject is required. Unselected rows keep their previous maximum and stay out of that exam.
              </div>
              <div className="grid gap-3">
                {editorRows.map((row, index) => {
                  const inputId = `config-${configStage}-${index}-max`;
                  return (
                    <div key={row.course} className={cx("grid gap-3 rounded-xl border p-3.5 sm:grid-cols-[minmax(0,1fr)_150px] sm:items-center", row.active ? "border-indigo-400/30 bg-indigo-500/5 dark:border-rose-400/25 dark:bg-rose-500/5" : "border-line bg-solid")}>
                      <label className="flex cursor-pointer items-start gap-3 text-sm font-semibold text-ink">
                        <input type="checkbox" checked={row.active} onChange={event => updateDraft(configStage, index, { active: event.target.checked })} disabled={loading || !!busy} className="mt-0.5 size-4 shrink-0 accent-indigo-600 dark:accent-rose-500" />
                        <span>{row.course}<span className="mt-0.5 block text-xs font-normal text-mute">{row.active ? "Active in this exam" : "Inactive · previous marks preserved"}</span></span>
                      </label>
                      <label htmlFor={inputId} className="grid gap-1 text-xs font-semibold text-mute">
                        Maximum marks
                        <input id={inputId} aria-label={`${row.course} ${configStage} maximum marks`} type="number" inputMode="decimal" min="0" max="1000" step="any" value={row.max} onChange={event => updateDraft(configStage, index, { max: event.target.value })} disabled={!row.active || loading || !!busy} className="w-full rounded-lg border border-line bg-solid px-3 py-2 text-sm font-normal text-ink outline-none transition focus:border-indigo-500 disabled:cursor-not-allowed disabled:opacity-55 dark:focus:border-sky-400" />
                      </label>
                    </div>
                  );
                })}
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <button onClick={() => saveConfig(configStage)} disabled={loading || !!busy} className="rounded-xl bg-gradient-to-br from-indigo-600 to-violet-500 px-5 py-2.5 text-sm font-bold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50 dark:from-blue-800 dark:to-sky-600">{configBusy ? "Saving subjects…" : `Save ${configStage} subjects`}</button>
                <p className="max-w-xl text-xs leading-relaxed text-mute">Only active subject names and numbers are sent. A successful save closes every {configStage} subject window.</p>
              </div>
            </>
          )}
        </div>
      </section>

      <p className="text-xs leading-relaxed text-mute">Students never see another student&apos;s mark, a rank or a grade. The Rank column is computed here for the CR only and is never sent to the student portal. This table is visible only to the active CR.</p>
    </div>
  );
}
