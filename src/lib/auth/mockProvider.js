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
import { normEmail, normRoll, validateChangePassword, validateLogIn, validateReset, validateSignUp } from "./validate";

const USERS = "iceb-auth-users-v2";     // { [ROLLNO]: { id, name, rollNo, email, salt, hash, mustChange, createdAt } }
const SESSION = "iceb-auth-session-v2"; // { userId }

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
  if (u.role !== "cr") throw new AuthError(CODES.INVALID, "Class rep only.");
  return u;
}

/* List every account (public info only - never the hash). CR only. */
async function listUsers() {
  await requireCR();
  return Object.values(read(USERS, {})).map(publicUser);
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

/* Called when the session changes in ANOTHER tab (log in/out there updates this tab too). Returns an unsubscribe function. */
function onChange(callback) {
  const handler = e => { if (e.key === SESSION || e.key === null) getSession().then(callback); };
  addEventListener("storage", handler);
  return () => removeEventListener("storage", handler);
}

export const mockProvider = { name: "mock (this browser only)", getSession, signIn, signOut, changePassword, updateDisplayName, requestPasswordReset, signUp, listUsers, resetPassword, createUser, setMustChange, getSessionAttendance, saveSessionAttendance, addExtraClass, deleteExtraClass, cancelClass, deleteCancellation, onChange };
