const keyFor = (assessment, course) => `${assessment}\u0000${course}`;
const format = value => typeof value === "number" && Number.isFinite(value)
  ? String(Number(value.toFixed(2)))
  : "—";
const cell = "px-2 py-2 align-top text-sm";

function OpenBadge({ assessment, isOpen }) {
  return (
    <span className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${isOpen ? "border-emerald-500/30 bg-emerald-500/[0.07] text-emerald-700 dark:text-emerald-300" : "border-line bg-soft text-mute"}`}>
      {assessment} {isOpen ? "open" : "closed"}
    </span>
  );
}

function StageRow({ subject, stage, value, error, saving, onInput, onSave }) {
  const key = keyFor(stage.assessment, subject.course);
  const savedText = stage.score === null ? "" : String(stage.score);
  const changed = value !== savedText;
  return (
    <tr className="border-t border-line">
      <th scope="row" className={`${cell} text-left font-semibold text-ink`}>{stage.assessment}</th>
      <td className={cell}>
        {stage.isOpen ? (
          <div className="grid gap-1">
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                inputMode="decimal"
                min="0"
                max={stage.maximum}
                step="any"
                autoComplete="off"
                aria-label={`${subject.course} ${stage.assessment} mark`}
                value={value}
                disabled={saving}
                onChange={event => onInput(stage.assessment, subject.course, event.target.value)}
                onKeyDown={event => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    if (changed && !saving) onSave(stage.assessment, subject.course, stage.maximum);
                  }
                }}
                placeholder="—"
                className="w-20 rounded-lg border border-line bg-solid px-2 py-1.5 text-sm text-ink outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 disabled:opacity-60"
              />
              <button
                type="button"
                onClick={() => onSave(stage.assessment, subject.course, stage.maximum)}
                disabled={!changed || saving}
                className="rounded-lg bg-blue-600 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-45 dark:bg-blue-500 dark:text-slate-950 dark:hover:bg-blue-400"
              >
                {saving ? "Saving…" : "Save"}
              </button>
            </div>
            {error && <p className="max-w-[16rem] text-xs font-medium text-rose-700 dark:text-rose-300" role="alert">{error}</p>}
          </div>
        ) : (
          <span className={stage.score === null ? "text-mute" : "font-semibold text-ink"}>{stage.score === null ? "—" : format(stage.score)}</span>
        )}
      </td>
      <td className={`${cell} text-mute`}>{format(stage.maximum)}</td>
      <td className={cell}>{stage.studentCount ? format(stage.average) : <span className="text-mute">—</span>}</td>
      <td className={cell}>{stage.studentCount ? format(stage.median) : <span className="text-mute">—</span>}</td>
      <td className={`${cell} text-mute`}>{stage.studentCount}</td>
    </tr>
  );
}

function SubjectCard({ subject, inputs, errors, savingKey, onInput, onSave }) {
  return (
    <article aria-label={`${subject.course} result`} className="rounded-xl border border-line bg-card p-4 sm:p-5">
      <div className="flex flex-wrap items-start gap-2">
        <div className="min-w-0 flex-1">
          <h3 className="text-base font-semibold leading-snug text-ink">{subject.short}</h3>
          <p className="mt-0.5 text-xs text-mute">{subject.course}</p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {subject.stages.map(stage => <OpenBadge key={stage.assessment} assessment={stage.assessment} isOpen={stage.isOpen} />)}
        </div>
      </div>

      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[540px] border-collapse text-sm">
          <thead>
            <tr className="text-left text-[11px] uppercase tracking-wide text-mute">
              <th className="px-2 py-1 text-left font-semibold">Exam</th>
              <th className="px-2 py-1 text-left font-semibold">Your mark</th>
              <th className="px-2 py-1 text-left font-semibold">Max</th>
              <th className="px-2 py-1 text-left font-semibold">Average</th>
              <th className="px-2 py-1 text-left font-semibold">Median</th>
              <th className="px-2 py-1 text-left font-semibold">Submitted</th>
            </tr>
          </thead>
          <tbody>
            {subject.stages.map(stage => {
              const key = keyFor(stage.assessment, subject.course);
              return (
                <StageRow
                  key={stage.assessment}
                  subject={subject}
                  stage={stage}
                  value={inputs[key] ?? ""}
                  error={errors[key] || ""}
                  saving={savingKey === key}
                  onInput={onInput}
                  onSave={onSave}
                />
              );
            })}
            <tr className="border-t-2 border-line bg-soft/50">
              <th scope="row" className={`${cell} text-left font-semibold text-ink`}>Total</th>
              <td className={`${cell} font-semibold text-ink`}>
                {subject.total.score === null ? <span className="text-mute">—</span> : format(subject.total.score)}
                {!subject.total.complete && subject.total.score !== null && <span className="ml-1 text-[11px] font-normal text-mute">pending</span>}
              </td>
              <td className={`${cell} text-mute`}>{format(subject.total.maximum)}</td>
              <td className={cell}>{subject.total.studentCount ? format(subject.total.average) : <span className="text-mute">—</span>}</td>
              <td className={cell}>{subject.total.studentCount ? format(subject.total.median) : <span className="text-mute">—</span>}</td>
              <td className={`${cell} text-mute`}>{subject.total.studentCount}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <p className="mt-3 text-[11px] leading-relaxed text-mute">
        Total = this subject&apos;s CT1 + CT2. Total average/median/submitted count include only students who saved both stages.
      </p>
    </article>
  );
}

export default function SubjectGrades({ result, inputs = {}, errors = {}, savingKey = "", onInput, onSave }) {
  const subjects = Array.isArray(result?.subjects) ? result.subjects : [];
  return (
    <section aria-label="Subject-wise results" className="grid gap-4">
      {subjects.length ? (
        <div className="grid items-start gap-4 md:grid-cols-2">
          {subjects.map(subject => (
            <SubjectCard
              key={subject.course}
              subject={subject}
              inputs={inputs}
              errors={errors}
              savingKey={savingKey}
              onInput={onInput}
              onSave={onSave}
            />
          ))}
        </div>
      ) : (
        <p className="rounded-2xl border border-dashed border-line p-6 text-center text-sm text-mute">No active subjects were returned. Ask your CR to configure the assessment subjects.</p>
      )}
    </section>
  );
}
