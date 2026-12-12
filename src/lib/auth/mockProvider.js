/* DEMO AUTH PROVIDER: accounts are kept in this browser's localStorage. NOT a real login system:
   anyone with access to the browser can read/erase the data, and nothing is shared between devices.
   It exists so the whole login UI can be built and tested before a backend is chosen.

   It implements the provider contract described in docs/AUTH.md ("Provider contract").
   To go live, write another file with the same functions (e.g. supabaseProvider.js) and change ONE line in provider.js.

   How accounts appear here: the few FAKE students in demoSeed.js are created the first time someone logs in as them
   (username = roll number, first password from the seed, mustChangePassword = true). Real students will be created by
   the CR in the real database, not here. */
import { AUTH } from "./config";
import { DEMO_SEED } from "./demoSeed";
import { AuthError, CODES } from "./errors";
import { hashPassword, verifyPassword } from "./passwordHash";
import { readOfficialAttendance, writeOfficialAttendance } from "../officialAttendance";
import { normalizeCancellation, normalizeExtraClass, readDemoCancellations, readDemoExtraClasses, validateCancellation, validateExtraClass, writeDemoCancellations, writeDemoExtraClasses } from "../extraClasses";
import { assessmentCourses, isAssessmentResult, isAssessmentStage, isResultCourse, normalizeAllMarks, normalizeAssessmentConfig, normalizeAssessmentResult, normalizeResultPortal, RESULT_STAGES, RESULT_SUBJECTS, validateAssessmentCourseSelection, validateAssessmentMarks, validateSubjectMark } from "../assessment";
import { normEmail, normRoll, validateChangePassword, validateLogIn, validateReset, validateSignUp } from "./validate";

const USERS = "iceb-auth-users-v2";     // { [ROLLNO]: { id, name, rollNo, email, salt, hash, mustChange, createdAt } }
const SESSION = "iceb-auth-session-v2"; // { userId }
const ASSESSMENT_WINDOWS = "iceb-assessment-windows-v1"; // { CT1: boolean, CT2: boolean }
const ASSESSMENT_MARKS = "iceb-assessment-marks-v1";   // { [userId]: { CT1: marks, CT2: marks } }
const ASSESSMENT_CONFIG = "iceb-assessment-config-v1"; // { CT1: configRows, CT2: configRows }; inactive raw marks survive
const SUBJECT_WINDOWS = "iceb-subject-windows-v1";   // { "CT1\0Physics": boolean, ... } per subject/exam
const CLUB_PINS = "iceb-club-pins-v1:";               // per-account key; only that account's string IDs are read

const read = (key, fallback) => {
  try { return JSON.parse(localStorage.getItem(key) ?? "null") ?? fallback; } catch { return fallback; }
};
const write = (key, value) => {
  try { localStorage.setItem(key, JSON.stringify(value)); }
  catch { throw new AuthError(CODES.UNAVAILABLE, "Could not save: browser storage is blocked or full."); }
};
/* what the rest of the app is allowed to see (never the hash) */
const publicUser = u => ({ id: u.id, name: u.name, rollNo: u.rollNo, email: u.email || "", role: u.role || "student", createdAt: u.createdAt, mustChangePassword: !!u.mustChange });
const firstError = errs => { const [field, message] = Object.entries(errs)[0]; return new AuthError(CODES.INVALID, message, field); };
const badLogin = () => new AuthError(CODES.BAD_CREDENTIALS, "Roll number or password is incorrect.");  // same text for both: do not reveal which

/* create a fake demo student the first time they log in (only if demoSeed is on and the roll number is in the seed list) */
async function seedUser(roll) {
  const s = AUTH.demoSeed && DEMO_SEED.find(x => normRoll(x.rollNo) === roll);
  if (!s) return null;
  const user = { id: crypto.randomUUID(), name: s.name, rollNo: roll, email: s.email || "", role: s.role || "student", createdAt: new Date().toISOString(), mustChange: AUTH.forceChangeOnFirstLogin, ...(await hashPassword(s.initialPassword)) };
  write(USERS, { ...read(USERS, {}), [roll]: user });
  return user;
}

const findById = id => Object.values(read(USERS, {})).find(x => x.id === id);

/* the logged-in account (full record, includes hash) - used by admin methods to check the caller is a CR */
async function currentUser() {
  const s = read(SESSION, null);
  return s && findById(s.userId);
}

async function getSession() {
  const s = read(SESSION, null);
  const u = s && findById(s.userId);
  return u ? publicUser(u) : null;
}

async function signIn(input) {
  const errs = validateLogIn(input);
  if (Object.keys(errs).length) throw firstError(errs);
  const roll = normRoll(input.rollNo);
  let u = read(USERS, {})[roll];
  if (!u) {
    u = await seedUser(roll);
  } else {
    /* Backfill role for demo users created before roles existed (stale localStorage). */
    const s = AUTH.demoSeed && DEMO_SEED.find(x => normRoll(x.rollNo) === roll);
    if (s && s.role && u.role !== s.role) {
      u = { ...u, role: s.role };
      write(USERS, { ...read(USERS, {}), [roll]: u });
    }
  }
  if (!u || !(await verifyPassword(input.password, u))) throw badLogin();
  write(SESSION, { userId: u.id });
  return publicUser(u);
}

async function signOut() {
  try { localStorage.removeItem(SESSION); } catch { /* nothing to clear */ }
}

/* Logged-in user changes their own password. Clears the "must change" flag. */
async function changePassword(input) {
  const errs = validateChangePassword(input);
  if (Object.keys(errs).length) throw firstError(errs);
  const s = read(SESSION, null);
  const u = s && findById(s.userId);
  if (!u) throw new AuthError(CODES.UNAVAILABLE, "You are not logged in. Please log in again.");
  if (!(await verifyPassword(input.current, u))) throw new AuthError(CODES.BAD_CREDENTIALS, "Current password is incorrect.", "current");
  const updated = { ...u, ...(await hashPassword(input.next)), mustChange: false };
  write(USERS, { ...read(USERS, {}), [u.rollNo]: updated });
  return publicUser(updated);
}

async function updateDisplayName(name) {
  const u = await currentUser();
  if (!u) throw new AuthError(CODES.UNAVAILABLE, "You are not logged in. Please log in again.");
  const displayName = (name || "").trim();
  if (displayName.length > 40) throw new AuthError(CODES.INVALID, "Display name must be 40 characters or fewer.", "name");
  const updated = { ...u, name: displayName || u.rollNo };
  write(USERS, { ...read(USERS, {}), [u.rollNo]: updated });
  return publicUser(updated);
}

/* Only used when AUTH.resetMode is "email". A static site cannot send email; a real provider asks the backend to. */
async function requestPasswordReset(input) {
  const errs = validateReset(input);
  if (Object.keys(errs).length) throw firstError(errs);
  return { sent: false, demo: true };
}

/* Only used when AUTH.selfSignup is true (old self-service mode). */
async function signUp(input) {
  if (!AUTH.selfSignup) throw new AuthError(CODES.INVALID, "Sign-up is closed. Ask your CR for an account.");
  const errs = validateSignUp(input);
  if (Object.keys(errs).length) throw firstError(errs);
  const roll = normRoll(input.rollNo) || normEmail(input.email);
  const users = read(USERS, {});
  if (users[roll]) throw new AuthError(CODES.EMAIL_TAKEN, "An account with this roll number already exists. Try logging in.", "rollNo");
  const user = { id: crypto.randomUUID(), name: input.name.trim(), rollNo: normRoll(input.rollNo), email: normEmail(input.email), createdAt: new Date().toISOString(), mustChange: false, ...(await hashPassword(input.password)) };
  write(USERS, { ...users, [roll]: user });
  write(SESSION, { userId: user.id });
  return publicUser(user);
}

/* ---- CR / admin tools (demo mode; live mode needs a backend with the service_role key) ---- */

/* Generate a random temporary password like Abcd-1234 */
function makeTempPassword() {
  const L = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz";
  const D = "23456789";
  const buf = new Uint8Array(8);
  crypto.getRandomValues(buf);
  const c = [
    L[buf[0] % L.length], D[buf[1] % D.length],
    L[buf[2] % L.length], D[buf[3] % D.length],
    L[buf[4] % L.length], L[buf[5] % L.length],
    D[buf[6] % D.length], L[buf[7] % L.length],
  ];
  return c.slice(0, 4).join("") + "-" + c.slice(4).join("");
}

/* Require the caller to be logged in as a class rep. */
async function requireCR() {
  const u = await currentUser();
  if (!u) throw new AuthError(CODES.UNAVAILABLE, "You are not logged in. Please log in again.");
  if (u.role !== "cr" || u.isActive === false || u.rollNo === "107125028") throw new AuthError(CODES.INVALID, "Active class rep only.");
  return u;
}

/* List every account (public info only - never the hash). CR only. */
async function listUsers() {
  await requireCR();
  return Object.values(read(USERS, {})).map(user => ({ ...publicUser(user), isActive: user.isActive !== false }));
}

/* CR resets a student's password: random temp password, forced change on next login. CR only. */
async function resetPassword(rollNo) {
  await requireCR();
  const roll = normRoll(rollNo);
  const users = read(USERS, {});
  const u = users[roll];
  if (!u) throw new AuthError(CODES.BAD_CREDENTIALS, "No account for that roll number.", "rollNo");
  const temp = makeTempPassword();
  const updated = { ...u, ...(await hashPassword(temp)), mustChange: true };
  write(USERS, { ...users, [roll]: updated });
  return { rollNo: roll, tempPassword: temp };
}

/* CR creates a new student account. CR only. */
async function createUser(rollNo, password, name) {
  await requireCR();
  const roll = normRoll(rollNo);
  const errs = validateLogIn({ rollNo: roll, password });
  if (Object.keys(errs).length) throw firstError(errs);
  const users = read(USERS, {});
  if (users[roll]) throw new AuthError(CODES.EMAIL_TAKEN, "An account with this roll number already exists.", "rollNo");
  const user = { id: crypto.randomUUID(), name: (name || roll).trim(), rollNo: roll, email: "", role: "student", createdAt: new Date().toISOString(), mustChange: true, ...(await hashPassword(password)) };
  write(USERS, { ...users, [roll]: user });
  return publicUser(user);
}

/* CR sets whether a student must change their password on next login. CR only. */
async function setMustChange(rollNo, flag) {
  await requireCR();
  const roll = normRoll(rollNo);
  const users = read(USERS, {});
  const u = users[roll];
  if (!u) throw new AuthError(CODES.BAD_CREDENTIALS, "No account for that roll number.", "rollNo");
  const updated = { ...u, mustChange: !!flag };
  write(USERS, { ...users, [roll]: updated });
  return publicUser(updated);
}

/* Browser-only stand-in for the reset-password Edge Function. It shows a code,
   but demo mode has no server that could redeem it. */
async function createPasswordResetCode(rollNo) {
  await requireCR();
  const roll = normRoll(rollNo);
  const users = read(USERS, {});
  if (!users[roll]) throw new AuthError(CODES.INVALID, "No account for that roll number.");
  return { code: "DEMO1234", expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(), ttlMinutes: 15 };
}

/* CR promotes/demotes another account. CR only; self changes are refused. */
async function setStudentRole(rollNo, role) {
  const me = await requireCR();
  if (role !== "student" && role !== "cr") throw new AuthError(CODES.INVALID, "Choose a valid role.");
  const roll = normRoll(rollNo);
  if (roll === me.rollNo) throw new AuthError(CODES.INVALID, "You cannot change your own role.");
  const users = read(USERS, {});
  const u = users[roll];
  if (!u) throw new AuthError(CODES.INVALID, "No account for that roll number.");
  write(USERS, { ...users, [roll]: { ...u, role } });
}

/* CR disables/re-enables another account. CR only; self changes are refused. */
async function setStudentActive(rollNo, isActive) {
  const me = await requireCR();
  if (typeof isActive !== "boolean") throw new AuthError(CODES.INVALID, "Choose a valid access state.");
  const roll = normRoll(rollNo);
  if (roll === me.rollNo) throw new AuthError(CODES.INVALID, "You cannot change your own access.");
  const users = read(USERS, {});
  const u = users[roll];
  if (!u) throw new AuthError(CODES.INVALID, "No account for that roll number.");
  write(USERS, { ...users, [roll]: { ...u, isActive } });
}

/* Demo equivalent of the two official-attendance RPCs. The central record stores
   a status only for accounts that existed when the CR saved the class. */
async function getSessionAttendance(sessionId) {
  const users = await listUsers();
  const record = readOfficialAttendance()[sessionId];
  return users.map(user => ({
    ...user,
    status: record?.marks?.[user.id] || null,
    official: record?.marks?.[user.id] === "P" || record?.marks?.[user.id] === "A",
  }));
}

async function saveSessionAttendance(sessionId, absentUserIds) {
  const admin = await requireCR();
  if (!/^\d{4}-\d{2}-\d{2}\|\d{2}:\d{2}\|.{1,80}$/.test(sessionId || "")) {
    throw new AuthError(CODES.INVALID, "Choose a valid class session.");
  }
  const absent = new Set(absentUserIds || []);
  const users = Object.values(read(USERS, {}));
  if ([...absent].some(id => !users.some(user => user.id === id))) {
    throw new AuthError(CODES.INVALID, "The absentee list contains an unknown account. Reload and try again.");
  }
  const marks = Object.fromEntries(users.map(user => [user.id, absent.has(user.id) ? "A" : "P"]));
  writeOfficialAttendance({
    ...readOfficialAttendance(),
    [sessionId]: { marks, recordedBy: admin.id, updatedAt: new Date().toISOString() },
  });
  return users.length;
}

/* Demo equivalent of the CR-only extra-class RPCs. */
async function addExtraClass(input) {
  await requireCR();
  const value = normalizeExtraClass(input);
  const invalid = validateExtraClass(value);
  if (invalid) throw new AuthError(CODES.INVALID, invalid);
  const rows = readDemoExtraClasses();
  if (rows.some(row => row.date === value.date && row.course === value.course && row.start === value.start)) {
    throw new AuthError(CODES.INVALID, "That class already exists at this date and start time.");
  }
  const row = { id: crypto.randomUUID(), ...value, action: "extra" };
  writeDemoExtraClasses([...rows, row].sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start)));
  return row.id;
}

async function deleteExtraClass(id) {
  await requireCR();
  writeDemoExtraClasses(readDemoExtraClasses().filter(row => row.id !== id));
}

async function cancelClass(input) {
  await requireCR();
  const value = normalizeCancellation(input);
  const invalid = validateCancellation(value);
  if (invalid) throw new AuthError(CODES.INVALID, invalid);
  const rows = readDemoCancellations();
  if (rows.some(row => row.date === value.date && row.course === value.course)) {
    throw new AuthError(CODES.INVALID, "This class or day already has a no-class declaration.");
  }
  const row = { id: crypto.randomUUID(), ...value };
  writeDemoCancellations([...rows, row].sort((a, b) => a.date.localeCompare(b.date) || a.course.localeCompare(b.course)));
  return row.id;
}

async function deleteCancellation(id) {
  await requireCR();
  writeDemoCancellations(readDemoCancellations().filter(row => row.id !== id));
}

/* Browser-only equivalent of the private assessment RPCs. Aggregates are
   calculated locally for the fake accounts, but only the caller's own raw marks
   are returned. Live authorization remains in Postgres. */
const demoWindows = () => {
  const saved = read(ASSESSMENT_WINDOWS, {});
  return { CT1: typeof saved.CT1 === "boolean" ? saved.CT1 : true, CT2: typeof saved.CT2 === "boolean" ? saved.CT2 : false };
};

async function activeParticipant() {
  const user = await currentUser();
  if (!user) throw new AuthError(CODES.UNAVAILABLE, "You are not logged in. Please log in again.");
  if (user.isActive === false || user.rollNo === "107125028") throw new AuthError(CODES.INVALID, "Your student account is not active. Please contact your CR.");
  return user;
}

function defaultDemoConfig(assessment) {
  return assessmentCourses(assessment).map((item, index) => ({
    assessment,
    course: item.course,
    max_score: item.max,
    is_active: true,
    display_order: index + 1,
  }));
}

function demoConfig(assessment) {
  const saved = read(ASSESSMENT_CONFIG, {});
  const fallback = defaultDemoConfig(assessment);
  if (!Array.isArray(saved[assessment])) return fallback;
  const normalized = normalizeAssessmentConfig(saved[assessment], assessment);
  return normalized.length === fallback.length ? normalized : fallback;
}

function demoRequiredCourses(assessment) {
  const stages = assessment === "ALL" ? ["CT1", "CT2"] : [assessment];
  return stages.flatMap(stage => demoConfig(stage).flatMap(item => item.is_active
    ? [{ assessment: stage, course: item.course, max: item.max_score }]
    : []));
}

function demoRawScore(userId, required, store) {
  const stage = store[userId]?.[required.assessment];
  const score = stage && Object.hasOwn(stage, required.course) ? stage[required.course] : null;
  /* Older raw marks remain valid after a maximum reduction, matching Postgres. */
  return typeof score === "number" && Number.isFinite(score) && score >= 0 ? score : null;
}

/* Avoid binary floating-point artefacts splitting mathematically equal
   two-stage scores into different competition ranks. One-stage raw scores are
   returned untouched; cumulative additions are cleaned to numeric precision. */
const sumScores = values => values.length === 1 ? values[0] : Number(values.reduce((sum, value) => sum + value, 0).toFixed(12));
const round2 = value => Math.round((value + Number.EPSILON) * 100) / 100;

function relativeGrade(rank, studentCount) {
  if (rank <= Math.ceil(studentCount * 0.10)) return "S";
  if (rank <= Math.ceil(studentCount * 0.30)) return "A";
  if (rank <= Math.ceil(studentCount * 0.60)) return "B";
  return rank <= studentCount ? "C" : "D";
}

function demoResult(user, assessment) {
  const store = read(ASSESSMENT_MARKS, {});
  const groups = new Map();
  for (const required of demoRequiredCourses(assessment)) {
    const group = groups.get(required.course) || [];
    group.push(required);
    groups.set(required.course, group);
  }
  const activeAccounts = Object.values(read(USERS, {}))
    .filter(account => account.isActive !== false && account.rollNo !== "107125028");
  const subjects = [...groups.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([course, required]) => {
    const maximum = sumScores(required.map(item => item.max));
    /* Every course owns a separate cohort and denominator. For ALL, only this
       course's active stages must be complete; unrelated subjects are ignored. */
    const completed = activeAccounts.flatMap(account => {
      const stageScores = required.map(item => demoRawScore(account.id, item, store));
      return stageScores.some(score => score === null)
        ? []
        : [{ id: account.id, score: sumScores(stageScores) }];
    });
    const own = completed.find(result => result.id === user.id) || null;
    const studentCount = completed.length;
    const rank = own ? 1 + completed.filter(result => result.score > own.score).length : null;
    const tiedWithYou = own ? completed.filter(result => result.score === own.score).length : null;
    return {
      assessment,
      course,
      score: own?.score ?? null,
      maximum,
      percentage: own ? round2(own.score / maximum * 100) : null,
      studentCount,
      classAverage: studentCount ? round2(sumScores(completed.map(result => result.score)) / studentCount) : null,
      rank,
      tiedWithYou,
      othersWithScore: own ? tiedWithYou - 1 : null,
      grade: own ? relativeGrade(rank, studentCount) : null,
    };
  });
  return normalizeAssessmentResult({
    assessment,
    isOpen: assessment === "ALL" ? Object.values(demoWindows()).every(Boolean) : demoWindows()[assessment],
    subjects,
  }, assessment);
}

/* Browser-only equivalent of the personal pin RPCs. Each account owns a
   separate localStorage key, so reads and writes can never select another user. */
async function getClubPins() {
  const user = await activeParticipant();
  const saved = read(CLUB_PINS + user.id, []);
  return Array.isArray(saved) ? [...new Set(saved.filter(id => typeof id === "string"))].sort() : [];
}

async function toggleClubPin(clubId) {
  const user = await activeParticipant();
  const id = String(clubId ?? "").trim();
  if (!id || id.length > 80 || /[\u0000-\u001f\u007f]/.test(id)) {
    throw new AuthError(CODES.INVALID, "Choose a valid club before pinning it.");
  }
  const pins = await getClubPins();
  const pinned = !pins.includes(id);
  const next = pinned ? [...pins, id].sort() : pins.filter(pin => pin !== id);
  write(CLUB_PINS + user.id, next);
  return { clubId: id, pinned };
}

async function getAssessmentResult(assessment) {
  const user = await activeParticipant();
  if (!isAssessmentResult(assessment)) throw new AuthError(CODES.INVALID, "Choose CT1, CT2, or cumulative results.");
  return demoResult(user, assessment);
}

async function submitAssessmentMarks(assessment, marksObject) {
  const user = await activeParticipant();
  if (!isAssessmentStage(assessment)) throw new AuthError(CODES.INVALID, "Choose CT1 or CT2 before submitting marks.");
  const required = demoRequiredCourses(assessment);
  const { valid, marks, errors } = validateAssessmentMarks(assessment, marksObject, required);
  if (!valid) throw new AuthError(CODES.INVALID, errors.form || Object.values(errors)[0]);
  if (!demoWindows()[assessment]) throw new AuthError(CODES.INVALID, `${assessment} submissions are closed. Reload your results; no marks were changed.`);
  const store = read(ASSESSMENT_MARKS, {});
  /* Upsert only current active subjects. Soft-deactivated rows remain in the
     browser record and become available again if the CR reactivates them. */
  const previous = store[user.id]?.[assessment] || {};
  write(ASSESSMENT_MARKS, { ...store, [user.id]: { ...store[user.id], [assessment]: { ...previous, ...marks } } });
}

async function getAssessmentConfig(assessment) {
  await requireCR();
  if (!isAssessmentStage(assessment)) throw new AuthError(CODES.INVALID, "Choose CT1 or CT2.");
  return demoConfig(assessment);
}

async function updateAssessmentCourses(assessment, courseObjects) {
  await requireCR();
  const { valid, courses, error } = validateAssessmentCourseSelection(assessment, courseObjects);
  if (!valid) throw new AuthError(CODES.INVALID, error);
  const selectedCourses = new Set(courses.map(item => item.course));
  const inactive = demoConfig(assessment).filter(item => !selectedCourses.has(item.course));
  const next = [
    ...courses.map((item, index) => ({ assessment, course: item.course, max_score: item.max_score, is_active: true, display_order: index + 1 })),
    ...inactive.map((item, index) => ({ ...item, is_active: false, display_order: courses.length + index + 1 })),
  ];
  write(ASSESSMENT_CONFIG, { ...read(ASSESSMENT_CONFIG, {}), [assessment]: next });
  write(ASSESSMENT_WINDOWS, { ...demoWindows(), [assessment]: false });
  const windows = demoSubjectWindows();
  for (const key of Object.keys(windows)) {
    if (key.startsWith(`${assessment}\u0000`)) windows[key] = false;
  }
  write(SUBJECT_WINDOWS, windows);
}

async function getAssessmentWindows() {
  if (!(await currentUser())) throw new AuthError(CODES.UNAVAILABLE, "You are not logged in. Please log in again.");
  const windows = demoWindows();
  return ["CT1", "CT2"].map(assessment => ({ assessment, isOpen: windows[assessment] }));
}

async function setAssessmentOpen(assessment, isOpen) {
  await requireCR();
  if (!isAssessmentStage(assessment) || typeof isOpen !== "boolean") throw new AuthError(CODES.INVALID, "Choose a valid assessment and open/closed state.");
  write(ASSESSMENT_WINDOWS, { ...demoWindows(), [assessment]: isOpen });
  const windows = demoSubjectWindows();
  for (const key of Object.keys(windows)) {
    if (key.startsWith(`${assessment}\u0000`)) windows[key] = isOpen;
  }
  write(SUBJECT_WINDOWS, windows);
}

/* ---- subject-wise result portal (migration 0010) ---- */
const subjectWindowKey = (assessment, course) => `${assessment}\u0000${course}`;

function demoSubjectWindows() {
  const saved = read(SUBJECT_WINDOWS, {});
  const windows = {};
  for (const assessment of RESULT_STAGES) {
    for (const subject of RESULT_SUBJECTS) {
      const key = subjectWindowKey(assessment, subject.course);
      windows[key] = typeof saved[key] === "boolean" ? saved[key] : demoWindows()[assessment] === true;
    }
  }
  return windows;
}

function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return round2(sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2);
}

function demoResultPortal(user) {
  const store = read(ASSESSMENT_MARKS, {});
  const windows = demoSubjectWindows();
  const accounts = Object.values(read(USERS, {}))
    .filter(account => account.isActive !== false && account.rollNo !== "107125028");
  const subjects = RESULT_SUBJECTS.flatMap(subject => {
    const stages = {};
    const required = [];
    let ownScore = 0;
    let ownSubmitted = 0;
    let maximum = 0;
    for (const assessment of RESULT_STAGES) {
      const config = demoConfig(assessment).find(row => row.course === subject.course && row.is_active);
      if (!config) continue;
      required.push(assessment);
      maximum += config.max_score;
      const values = accounts.flatMap(account => {
        const score = demoRawScore(account.id, { assessment, course: subject.course }, store);
        return score === null ? [] : [score];
      });
      const own = demoRawScore(user.id, { assessment, course: subject.course }, store);
      stages[assessment] = {
        maximum: config.max_score,
        isOpen: windows[subjectWindowKey(assessment, subject.course)] === true,
        score: own,
        studentCount: values.length,
        average: values.length ? round2(values.reduce((sum, value) => sum + value, 0) / values.length) : null,
        median: median(values),
      };
      if (own !== null) {
        ownScore += own;
        ownSubmitted += 1;
      }
    }
    if (!required.length) return [];
    const completeTotals = accounts.flatMap(account => {
      const values = required.map(assessment => demoRawScore(account.id, { assessment, course: subject.course }, store));
      return values.some(score => score === null) ? [] : [sumScores(values)];
    });
    return [{
      course: subject.course,
      stages,
      total: {
        maximum,
        score: ownSubmitted ? Number(ownScore.toFixed(12)) : null,
        complete: ownSubmitted === required.length,
        studentCount: completeTotals.length,
        average: completeTotals.length ? round2(sumScores(completeTotals) / completeTotals.length) : null,
        median: median(completeTotals),
      },
    }];
  });
  return normalizeResultPortal({ subjects });
}

async function getResults() {
  const user = await activeParticipant();
  return demoResultPortal(user);
}

async function saveSubjectMark(assessment, course, score, maximum) {
  const user = await activeParticipant();
  if (!isAssessmentStage(assessment) || !isResultCourse(course)) {
    throw new AuthError(CODES.INVALID, "Choose a valid subject and exam before saving.");
  }
  const config = demoConfig(assessment).find(row => row.course === course && row.is_active);
  if (!config) throw new AuthError(CODES.INVALID, "This subject is not active in the selected assessment.");
  const windows = demoSubjectWindows();
  if (windows[subjectWindowKey(assessment, course)] !== true) {
    throw new AuthError(CODES.INVALID, `${course} ${assessment} submissions are closed. Reload your results; no marks were changed.`);
  }
  const limit = Number(maximum);
  const { valid, score: parsed, error } = validateSubjectMark(course, score, Number.isFinite(limit) && limit > 0 ? Math.min(limit, config.max_score) : config.max_score);
  if (!valid) throw new AuthError(CODES.INVALID, error);
  const store = read(ASSESSMENT_MARKS, {});
  const previous = store[user.id]?.[assessment] || {};
  write(ASSESSMENT_MARKS, { ...store, [user.id]: { ...store[user.id], [assessment]: { ...previous, [course]: parsed } } });
}

async function getSubjectWindows() {
  if (!(await currentUser())) throw new AuthError(CODES.UNAVAILABLE, "You are not logged in. Please log in again.");
  const windows = demoSubjectWindows();
  return RESULT_STAGES.flatMap(assessment => RESULT_SUBJECTS.map(subject => ({
    assessment,
    course: subject.course,
    isOpen: windows[subjectWindowKey(assessment, subject.course)] === true,
  })));
}

async function setSubjectOpen(assessment, course, isOpen) {
  await requireCR();
  if (!isAssessmentStage(assessment) || !isResultCourse(course) || typeof isOpen !== "boolean") {
    throw new AuthError(CODES.INVALID, "Choose a valid subject window and open/closed state.");
  }
  write(SUBJECT_WINDOWS, { ...demoSubjectWindows(), [subjectWindowKey(assessment, course)]: isOpen });
}

async function getAllMarks() {
  await requireCR();
  const store = read(ASSESSMENT_MARKS, {});
  const rows = Object.values(read(USERS, {}))
    .filter(account => account.rollNo && account.isActive !== false && account.rollNo !== "107125028")
    .map(account => {
      const marks = [];
      for (const assessment of RESULT_STAGES) {
        for (const config of demoConfig(assessment)) {
          if (!config.is_active) continue;
          const score = demoRawScore(account.id, { assessment, course: config.course }, store);
          if (score !== null) marks.push({ assessment, course: config.course, score });
        }
      }
      return { rollNo: account.rollNo, marks };
    });
  return normalizeAllMarks(rows);
}

async function setStudentMark(rollNo, assessment, course, score, maximum) {
  await requireCR();
  if (!isAssessmentStage(assessment) || !isResultCourse(course)) {
    throw new AuthError(CODES.INVALID, "Choose a valid subject and exam before editing.");
  }
  const roll = String(rollNo ?? "").trim();
  const target = Object.values(read(USERS, {})).find(account =>
    account.rollNo === roll && account.isActive !== false && account.rollNo !== "107125028");
  if (!roll || !target) throw new AuthError(CODES.INVALID, "Choose an active student roll number.");
  const config = demoConfig(assessment).find(row => row.course === course && row.is_active);
  if (!config) throw new AuthError(CODES.INVALID, "This subject is not active in the selected assessment.");
  const store = read(ASSESSMENT_MARKS, {});
  const current = store[target.id]?.[assessment] || {};
  if (score === "" || score === null || score === undefined) {
    const rest = { ...current };
    delete rest[course];
    write(ASSESSMENT_MARKS, { ...store, [target.id]: { ...store[target.id], [assessment]: rest } });
    return;
  }
  const limit = Number(maximum);
  const { valid, score: parsed, error } = validateSubjectMark(course, score, Number.isFinite(limit) && limit > 0 ? Math.min(limit, config.max_score) : config.max_score);
  if (!valid) throw new AuthError(CODES.INVALID, error);
  write(ASSESSMENT_MARKS, { ...store, [target.id]: { ...store[target.id], [assessment]: { ...current, [course]: parsed } } });
}

/* ---- browser-only content publishing ---- */
const CONTENT_STATE = "iceb-content-v1"; // { items: [{ id, kind, data }], timetable: object|null, initialized: bool }
const contentState = () => {
  const saved = read(CONTENT_STATE, null);
  return {
    items: Array.isArray(saved?.items) ? saved.items.filter(item => item && typeof item.id === "string" && ["note", "announcement", "link", "archive"].includes(item.kind) && item.data && typeof item.data === "object") : [],
    timetable: saved?.timetable && typeof saved.timetable === "object" ? saved.timetable : null,
    initialized: saved?.initialized === true,
  };
};

async function getContent() {
  const state = contentState();
  const of = kind => state.items.filter(item => item.kind === kind).map(item => ({ ...item.data, id: item.id }));
  return {
    initialized: state.initialized,
    announcements: of("announcement"),
    notes: of("note"),
    links: of("link"),
    archives: of("archive"),
    timetable: state.timetable,
  };
}

async function addContentItem(kind, item) {
  await requireCR();
  if (!["note", "announcement", "link", "archive"].includes(kind) || !item || typeof item !== "object" || Array.isArray(item)) {
    throw new AuthError(CODES.INVALID, "Choose valid content before saving.");
  }
  const state = contentState();
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  const data = { ...item };
  delete data.id;
  state.items.push({ id, kind, data });
  write(CONTENT_STATE, { ...state, initialized: true });
  return id;
}

async function deleteContentItem(kind, itemId) {
  await requireCR();
  const state = contentState();
  write(CONTENT_STATE, { ...state, items: state.items.filter(item => !(item.kind === kind && item.id === itemId)) });
}

async function setWeeklyTimetable(timetable) {
  await requireCR();
  const days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
  if (!timetable || typeof timetable !== "object" || Array.isArray(timetable)
    || days.some(day => !Array.isArray(timetable[day]))) {
    throw new AuthError(CODES.INVALID, "The timetable needs all seven days.");
  }
  const state = contentState();
  write(CONTENT_STATE, { ...state, timetable, initialized: true });
}

async function clearWeeklyTimetable() {
  await requireCR();
  const state = contentState();
  write(CONTENT_STATE, { ...state, timetable: null });
}

async function uploadContentFile() {
  await requireCR();
  throw new AuthError(CODES.UNAVAILABLE, "File uploads need the live Supabase backend. Use a link in demo mode.");
}

/* Called when the session changes in ANOTHER tab (log in/out there updates this tab too). Returns an unsubscribe function. */
function onChange(callback) {
  const handler = e => { if (e.key === SESSION || e.key === null) getSession().then(callback); };
  addEventListener("storage", handler);
  return () => removeEventListener("storage", handler);
}

export const mockProvider = { name: "mock (this browser only)", getSession, signIn, signOut, changePassword, updateDisplayName, requestPasswordReset, signUp, listUsers, resetPassword, createUser, createPasswordResetCode, setMustChange, setStudentRole, setStudentActive, getSessionAttendance, saveSessionAttendance, addExtraClass, deleteExtraClass, cancelClass, deleteCancellation, getAssessmentResult, submitAssessmentMarks, getAssessmentWindows, setAssessmentOpen, getAssessmentConfig, updateAssessmentCourses, getResults, saveSubjectMark, getSubjectWindows, setSubjectOpen, getAllMarks, setStudentMark, getContent, addContentItem, deleteContentItem, setWeeklyTimetable, clearWeeklyTimetable, uploadContentFile, getClubPins, toggleClubPin, onChange };
