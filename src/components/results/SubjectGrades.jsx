const format = value => typeof value === "number" && Number.isFinite(value)
  ? String(Number(value.toFixed(2)))
  : "—";

const gradeStyles = {
  S: "border-amber-400/40 bg-amber-400/10 text-amber-500",
  A: "border-emerald-500/35 bg-emerald-500/10 text-emerald-500",
  B: "border-sky-500/35 bg-sky-500/10 text-sky-500",
  C: "border-violet-500/35 bg-violet-500/10 text-violet-500",
  D: "border-rose-500/35 bg-rose-500/10 text-rose-500",
};

function Metric({ label, children }) {
  return (
    <div className="rounded-xl bg-solid px-3 py-2.5">
      <dt className="text-[11px] font-bold uppercase tracking-wide text-mute">{label}</dt>
      <dd className="mt-1 text-sm font-bold leading-snug text-ink">{children}</dd>
    </div>
  );
}

function cumulativeMissingNote(course, stageResults) {
  if (!stageResults) return "Complete every active stage for this subject to record its cumulative result.";
  const stages = ["CT1", "CT2"].map(assessment => {
    const result = stageResults[assessment];
    const active = result?.courses?.some(item => item.course === course) === true;
    const recorded = result?.marks?.some(mark => mark.course === course) === true;
    return { assessment, active, recorded };
  }).filter(stage => stage.active);
  if (!stages.length) return "Complete every active stage for this subject to record its cumulative result.";
  const missing = stages.filter(stage => !stage.recorded).map(stage => stage.assessment);
  if (!missing.length) return "A complete result for this subject is unavailable. Refresh both stages to sync their marks.";
  return `${missing.join(" and ")} ${missing.length === 1 ? "is" : "are"} not recorded for this subject; its cumulative score, rank and grade stay unavailable.`;
}

function SubjectCard({ subject, cumulative, stageResults }) {
  const recorded = subject.score !== null;
  const ranked = recorded && subject.rank !== null;
  const completedLabel = `${subject.studentCount ?? "—"} completed course student${subject.studentCount === 1 ? "" : "s"}`;
  const tieText = subject.othersWithScore === 0
    ? "No other student has your score in this subject."
    : subject.othersWithScore === 1
      ? "1 other student shares your score in this subject."
      : `${subject.othersWithScore} other students share your score in this subject.`;

  return (
    <article aria-label={`${subject.course} subject result`} className="rounded-2xl border border-line bg-card p-4 shadow-card sm:p-5">
      <div className="flex items-start gap-3">
        <h4 className="min-w-0 flex-1 text-base font-extrabold leading-snug text-ink">{subject.course}</h4>
        {recorded && subject.grade ? (
          <span aria-label={`Grade ${subject.grade}`} className={`grid size-10 shrink-0 place-items-center rounded-xl border text-xl font-black ${gradeStyles[subject.grade]}`}>{subject.grade}</span>
        ) : (
          <span className="shrink-0 rounded-full bg-soft px-2.5 py-1 text-[11px] font-bold text-mute">{recorded ? "Grade unavailable" : "Not recorded"}</span>
        )}
      </div>

      {recorded ? (
        <div className="mt-4">
          <div className="text-[11px] font-bold uppercase tracking-wide text-mute">Your subject score</div>
          <div className="mt-1 text-2xl font-black text-ink">{format(subject.score)} <span className="text-base font-semibold text-mute">/ {format(subject.maximum)}</span></div>
        </div>
      ) : (
        <div className="mt-4 rounded-xl border border-dashed border-line bg-solid px-3.5 py-3">
          <p className="font-bold text-ink">Not recorded</p>
          <p className="mt-1 text-xs leading-relaxed text-mute">{cumulative ? cumulativeMissingNote(subject.course, stageResults) : "No saved mark exists for you in this subject. Blank does not mean zero; percentage, rank and grade remain unavailable."}</p>
        </div>
      )}

      <dl className="mt-4 grid grid-cols-2 gap-2">
        {recorded && <Metric label="Percentage">{subject.percentage === null ? "Unavailable" : `${format(subject.percentage)}%`}</Metric>}
        {recorded && <Metric label="Subject rank">{ranked ? `${format(subject.rank)} out of ${format(subject.studentCount)} completed course students` : "Unavailable"}</Metric>}
        <Metric label="Subject class average">{subject.classAverage === null ? (subject.studentCount ? "Unavailable" : "No completed results") : `${format(subject.classAverage)} / ${format(subject.maximum)}`}</Metric>
        <Metric label="Subject cohort">{completedLabel}</Metric>
      </dl>

      {recorded && (
        <p className="mt-4 border-t border-line pt-3 text-xs leading-relaxed text-mute">
          {ranked ? (subject.othersWithScore === null ? "Tie information is unavailable." : tieText) : "Rank and tie information are unavailable."}
          {ranked && subject.tiedWithYou > 1 && <span> ({format(subject.tiedWithYou)} including you)</span>}
        </p>
      )}
    </article>
  );
}

export default function SubjectGrades({ result, stageResults = null }) {
  const cumulative = result.assessment === "ALL";
  const subjects = Array.isArray(result.subjects) ? result.subjects : [];
  return (
    <section aria-label={`${cumulative ? "Cumulative" : result.assessment} subject grades`} className="grid gap-4">
      <div className="rounded-2xl border border-indigo-400/25 bg-indigo-500/5 p-4 dark:border-rose-400/25 dark:bg-rose-500/5 sm:p-5">
        <h3 className="text-lg font-extrabold text-ink">{cumulative ? "Cumulative subject grades" : `${result.assessment} subject grades`}</h3>
        <p className="mt-1.5 text-sm leading-relaxed text-mute">Every subject is ranked independently among students who completed that course{cumulative ? " in its active CT1/CT2 stages" : ` in ${result.assessment}`}. Cumulative scores add CT1 + CT2 only within the same subject; the combined total across subjects does not determine any rank or grade.</p>
        <p className="mt-2 text-xs leading-relaxed text-mute"><b className="text-ink">Relative grades:</b> S = top 10%, A = next 20%, B = next 30%, C = remaining 40%. Cohort boundaries round up, and a tie on a boundary receives the higher grade.</p>
      </div>
      {subjects.length ? (
        <div className="grid items-start gap-4 md:grid-cols-2">
          {subjects.map(subject => <SubjectCard key={subject.course} subject={subject} cumulative={cumulative} stageResults={stageResults} />)}
        </div>
      ) : (
        <p className="rounded-2xl border border-dashed border-line p-6 text-center text-sm text-mute">No active subjects were returned for this assessment.</p>
      )}
    </section>
  );
}
