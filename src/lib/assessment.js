/* Public assessment configuration. The database repeats these checks; this file
   keeps the form ordered and prevents an invalid submission from reaching it. */
const CORE_COURSES = [
  { course: "Linear Algebra & Calculus", max: 20 },
  { course: "Physics", max: 20 },
  { course: "Basics of Civil Engineering", max: 20 },
  { course: "Basics of Mechanical Engineering", max: 20 },
  { course: "Introduction to Computer Programming", max: 30 },
];

export const ASSESSMENTS = Object.freeze({
  CT1: Object.freeze({ label: "CT1", maximum: 110, courses: Object.freeze(CORE_COURSES.map(Object.freeze)) }),
  CT2: Object.freeze({
    label: "CT2",
    maximum: 160,
    courses: Object.freeze([...CORE_COURSES, { course: "Energy and Environmental Engineering", max: 50 }].map(Object.freeze)),
  }),
  ALL: Object.freeze({ label: "Cumulative", maximum: 270 }),
});

export const ASSESSMENT_TABS = Object.freeze([
  Object.freeze({ id: "CT1", label: "CT1" }),
  Object.freeze({ id: "CT2", label: "CT2" }),
  Object.freeze({ id: "ALL", label: "Cumulative" }),
]);

export const isAssessmentStage = assessment => assessment === "CT1" || assessment === "CT2";
export const isAssessmentResult = assessment => isAssessmentStage(assessment) || assessment === "ALL";

/* The static definitions are a backwards-compatible fallback for older result
   RPC data. New responses carry their own active course configuration. */
export function assessmentCourses(assessment) {
  if (!isAssessmentResult(assessment)) return [];
  const stages = assessment === "ALL" ? ["CT1", "CT2"] : [assessment];
  return stages.flatMap(stage => ASSESSMENTS[stage].courses.map(item => ({ assessment: stage, ...item })));
}

const finite = (value, fallback = null) => typeof value === "number" && Number.isFinite(value) ? value : fallback;
const courseKey = (assessment, course) => `${assessment}\u0000${course}`;

/* Keep only known canonical course/stage pairs and exact public fields. Unknown
   objects, duplicate entries and private extras never cross the provider boundary. */
function normalizeActiveCourses(assessment, value) {
  if (!isAssessmentResult(assessment) || !Array.isArray(value)) return [];
  const canonical = new Map(assessmentCourses(assessment).map(item => [courseKey(item.assessment, item.course), item]));
  const seen = new Set();
  return value.flatMap(item => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return [];
    const key = courseKey(item.assessment, item.course);
    const max = finite(item.max);
    if (!canonical.has(key) || seen.has(key) || max === null || max <= 0 || max > 1000) return [];
    seen.add(key);
    return [{ assessment: item.assessment, course: item.course, max }];
  });
}

/* CR editor rows retain inactive canonical subjects and their previous maxima.
   The return shape intentionally matches the two public database config fields. */
export function normalizeAssessmentConfig(data, assessment) {
  if (!isAssessmentStage(assessment) || !Array.isArray(data)) return [];
  const canonical = new Set(ASSESSMENTS[assessment].courses.map(item => item.course));
  const seen = new Set();
  return data.flatMap(row => {
    if (!row || typeof row !== "object" || Array.isArray(row)) return [];
    const maxScore = finite(row.max_score);
    const displayOrder = finite(row.display_order);
    if (row.assessment !== assessment || !canonical.has(row.course) || seen.has(row.course)
      || maxScore === null || maxScore <= 0 || maxScore > 1000
      || typeof row.is_active !== "boolean" || !Number.isInteger(displayOrder) || displayOrder <= 0) return [];
    seen.add(row.course);
    return [{
      assessment,
      course: row.course,
      max_score: maxScore,
      is_active: row.is_active,
      display_order: displayOrder,
    }];
  }).sort((a, b) => a.display_order - b.display_order || a.course.localeCompare(b.course));
}

/* Validate and rebuild the exact ordered RPC payload. Rebuilding also ensures
   is_active, assessment, identity fields and other caller extras cannot leak. */
export function validateAssessmentCourseSelection(assessment, courseObjects) {
  if (!isAssessmentStage(assessment)) return { valid: false, courses: null, error: "Choose CT1 or CT2." };
  if (!Array.isArray(courseObjects) || courseObjects.length === 0) {
    return { valid: false, courses: null, error: "Select at least one subject." };
  }
  const canonical = new Set(ASSESSMENTS[assessment].courses.map(item => item.course));
  const seen = new Set();
  const courses = [];
  for (const item of courseObjects) {
    if (!item || typeof item !== "object" || Array.isArray(item)
      || Object.keys(item).length !== 2 || !Object.hasOwn(item, "course") || !Object.hasOwn(item, "max_score")) {
      return { valid: false, courses: null, error: "Each selected subject must contain exactly course and max_score." };
    }
    if (typeof item.course !== "string" || !canonical.has(item.course) || seen.has(item.course)) {
      return { valid: false, courses: null, error: "Selected subjects must be unique canonical subjects for this assessment." };
    }
    if (typeof item.max_score !== "number" || !Number.isFinite(item.max_score) || item.max_score <= 0 || item.max_score > 1000) {
      return { valid: false, courses: null, error: `${item.course}: enter a finite maximum greater than 0 and at most 1000.` };
    }
    seen.add(item.course);
    courses.push({ course: item.course, max_score: item.max_score });
  }
  return { valid: true, courses, error: "" };
}

/* Accept form strings or provider numbers, but return numbers only when every
   required key is present, no extra keys exist, and every score is in range.
   Pass the active result.courses as the third argument after editable config;
   omitting it preserves the static legacy validation used by older tests. */
export function validateAssessmentMarks(assessment, values, optionalCourseConfig) {
  const errors = {};
  if (!isAssessmentStage(assessment)) return { valid: false, marks: null, errors: { form: "Choose CT1 or CT2." } };
  if (!values || typeof values !== "object" || Array.isArray(values)) {
    return { valid: false, marks: null, errors: { form: "Enter a score for every subject." } };
  }

  const dynamic = optionalCourseConfig !== undefined && optionalCourseConfig !== null;
  const courses = dynamic
    ? normalizeActiveCourses(assessment, optionalCourseConfig)
    : assessmentCourses(assessment);
  if (!courses.length) {
    return { valid: false, marks: null, errors: { form: "The current subject configuration is unavailable. Reload and try again." } };
  }
  const expected = new Set(courses.map(item => item.course));
  if (Object.keys(values).some(course => !expected.has(course))) {
    errors.form = "The submission contains a subject that does not belong to this assessment. Reload and try again.";
  }

  const marks = {};
  for (const { course, max } of courses) {
    const value = Object.hasOwn(values, course) ? values[course] : "";
    const text = typeof value === "string" ? value.trim() : value;
    if (text === "" || text === null || text === undefined) {
      errors[course] = "Enter a score.";
      continue;
    }
    if (typeof text !== "number" && (typeof text !== "string" || !/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(text))) {
      errors[course] = "Enter a valid number.";
      continue;
    }
    const score = typeof text === "number" ? text : Number(text);
    if (!Number.isFinite(score)) {
      errors[course] = "Enter a finite number.";
    } else if (score < 0 || score > max) {
      errors[course] = `Enter a score from 0 to ${max}.`;
    } else {
      marks[course] = score;
    }
  }

  return { valid: Object.keys(errors).length === 0, marks: Object.keys(errors).length ? null : marks, errors };
}

const wholeNumber = (value, minimum = 0) => Number.isInteger(value) && value >= minimum ? value : null;
const nonNegativeNumber = value => {
  const number = finite(value);
  return number !== null && number >= 0 ? number : null;
};
const SUBJECT_GRADES = new Set(["S", "A", "B", "C", "D"]);

/* The subject RPC contains no course-config or raw-marks array. Rebuild both
   legacy wrappers from each caller's own safe subject rows so the existing form
   and prefill stack stays unchanged. A null score always clears rank-like data;
   class aggregates remain available because other students may have completed
   this subject even when the caller has not. */
function normalizeSubjectResults(value, assessment) {
  if (!Array.isArray(value)) return null;
  const allowedCourses = new Set(assessmentCourses(assessment).map(item => item.course));
  const seen = new Set();
  return value.flatMap(item => {
    if (!item || typeof item !== "object" || Array.isArray(item)
      || item.assessment !== assessment || !allowedCourses.has(item.course) || seen.has(item.course)) return [];
    seen.add(item.course);
    const score = nonNegativeNumber(item.score);
    const suppliedMaximum = finite(item.maximum);
    const maximum = suppliedMaximum !== null && suppliedMaximum > 0 ? suppliedMaximum : null;
    const suppliedRank = wholeNumber(item.rank, 1);
    const ranked = score !== null && suppliedRank !== null;
    const percentage = ranked && maximum !== null ? nonNegativeNumber(item.percentage) : null;
    return [{
      assessment,
      course: item.course,
      score,
      maximum,
      percentage,
      studentCount: wholeNumber(item.studentCount),
      classAverage: nonNegativeNumber(item.classAverage),
      rank: ranked ? suppliedRank : null,
      tiedWithYou: ranked ? wholeNumber(item.tiedWithYou, 1) : null,
      othersWithScore: ranked ? wholeNumber(item.othersWithScore) : null,
      grade: ranked && SUBJECT_GRADES.has(item.grade) ? item.grade : null,
    }];
  });
}

/* Select only privacy-safe public fields. The old aggregate fields remain a
   static wrapper for legacy callers, but subject rows never derive grades or
   ranks from an all-subject total. New responses leave those aggregate values
   null instead of inventing a total/rank that the RPC deliberately omits. */
export function normalizeAssessmentResult(data, requestedAssessment) {
  const source = data && typeof data === "object" && !Array.isArray(data) ? data : {};
  const assessment = isAssessmentResult(requestedAssessment) ? requestedAssessment : source.assessment;
  const safeAssessment = isAssessmentResult(assessment) ? assessment : "CT1";
  const hasSubjects = Array.isArray(source.subjects);
  const subjects = normalizeSubjectResults(source.subjects, safeAssessment);
  const dynamicCourses = normalizeActiveCourses(safeAssessment, source.courses);
  const legacyCourses = dynamicCourses.length ? dynamicCourses : assessmentCourses(safeAssessment);
  const subjectCourses = hasSubjects && isAssessmentStage(safeAssessment)
    ? (subjects || []).flatMap(item => item.maximum === null ? [] : [{ assessment: safeAssessment, course: item.course, max: item.maximum }])
    : [];
  const courses = hasSubjects ? subjectCourses : legacyCourses;
  const allowedLegacyCourses = new Set(legacyCourses.map(item => item.course));
  const numeric = (value, fallback = null) => finite(value, fallback);
  const legacyComplete = source.complete === true;
  const complete = hasSubjects
    ? (subjects || []).length > 0 && (subjects || []).every(item => item.score !== null)
    : legacyComplete;
  const legacyMaximum = finite(source.maximum);
  const subjectMaximum = hasSubjects && (subjects || []).every(item => item.maximum !== null)
    ? (subjects || []).reduce((sum, item) => sum + item.maximum, 0)
    : null;
  const marks = hasSubjects
    ? (isAssessmentStage(safeAssessment) ? (subjects || []).flatMap(item => item.score === null ? [] : [{ course: item.course, score: item.score }]) : [])
    : Array.isArray(source.marks) ? source.marks.flatMap(mark => {
      if (!mark || typeof mark !== "object" || !allowedLegacyCourses.has(mark.course)) return [];
      const score = finite(mark.score);
      return score === null ? [] : [{ course: mark.course, score }];
    }) : [];
  return {
    assessment: safeAssessment,
    isOpen: source.isOpen === true,
    complete,
    submittedCourses: hasSubjects ? (subjects || []).filter(item => item.score !== null).length : numeric(source.submittedCourses, 0),
    requiredCourses: hasSubjects
      ? (subjects || []).length
      : Number.isInteger(source.requiredCourses) && source.requiredCourses > 0 ? source.requiredCourses : courses.length,
    total: hasSubjects ? null : numeric(source.total),
    maximum: hasSubjects
      ? subjectMaximum
      : legacyMaximum !== null && legacyMaximum > 0 ? legacyMaximum : courses.reduce((sum, item) => sum + item.max, 0),
    percentage: hasSubjects ? null : legacyComplete ? numeric(source.percentage) : null,
    classAverage: hasSubjects ? null : numeric(source.classAverage),
    studentCount: hasSubjects ? null : numeric(source.studentCount, 0),
    rank: hasSubjects ? null : legacyComplete ? numeric(source.rank) : null,
    tiedWithYou: hasSubjects ? null : legacyComplete ? numeric(source.tiedWithYou) : null,
    othersWithScore: hasSubjects ? null : legacyComplete ? numeric(source.othersWithScore) : null,
    marks,
    courses,
    subjects,
  };
}
