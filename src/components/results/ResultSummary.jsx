import SubjectGrades from "./SubjectGrades";

/* Current providers return independent subject rows. Do not reconstruct a
   cross-subject total/rank for older responses: refresh to obtain subject grades
   instead of silently discarding their meaning. */
export default function ResultSummary({ result, stageResults = null }) {
  if (Array.isArray(result?.subjects)) return <SubjectGrades result={result} stageResults={stageResults} />;
  return (
    <section aria-label="Subject grades unavailable" className="rounded-2xl border border-amber-400/30 bg-amber-400/10 p-5 text-sm leading-relaxed text-mute">
      <b className="text-ink">Subject grades are unavailable in this older result response.</b> Refresh results after the subject-grades backend is connected; no combined total will be used as a substitute.
    </section>
  );
}
