#!/usr/bin/env node
/* Tests src/lib/auth/supabaseProvider.js against a FAKE Supabase client (no network, no project needed).
   It checks our own logic: the roll-number -> email rule, error translation, forced password change flow, privacy of the user object.
   It does NOT prove real Supabase behaves as the fake does: that is checked later against the real project.

     node scripts/test-provider.mjs      (run inside the backend folder) */
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const src = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "src", "lib", "auth");
const tmp = mkdtempSync(join(tmpdir(), "iceb-prov-"));
writeFileSync(join(tmp, "package.json"), '{"type":"module"}');
/* copy the files under test, adding ".js" to the relative imports so plain Node can load them */
for (const f of ["errors.js", "validate.js", "config.js", "demoSeed.js", "passwordHash.js", "supabaseProvider.js", "mockProvider.js"]) {
  let code = readFileSync(join(src, f), "utf8").replace(/from "(\.\/[a-zA-Z]+)"/g, 'from "$1.js"');
  if (f === "supabaseProvider.js" || f === "mockProvider.js") code = code.replace('from "../extraClasses"', 'from "./extraClasses.js"').replace('from "../assessment"', 'from "./assessment.js"');
  if (f === "mockProvider.js") code = code.replace('from "../officialAttendance"', 'from "./officialAttendance.js"');
  writeFileSync(join(tmp, f), code);
}
writeFileSync(join(tmp, "extraClasses.js"), readFileSync(join(src, "..", "extraClasses.js"), "utf8").replace('from "./auth/config"', 'from "./config.js"'));
writeFileSync(join(tmp, "officialAttendance.js"), readFileSync(join(src, "..", "officialAttendance.js"), "utf8"));
writeFileSync(join(tmp, "assessment.js"), readFileSync(join(src, "..", "assessment.js"), "utf8"));
writeFileSync(join(tmp, "clubs.js"), readFileSync(join(src, "..", "..", "data", "clubs.js"), "utf8"));
const { createSupabaseProvider, emailFor } = await import(pathToFileURL(join(tmp, "supabaseProvider.js")).href);
const { mockProvider } = await import(pathToFileURL(join(tmp, "mockProvider.js")).href);
const { AuthError, CODES } = await import(pathToFileURL(join(tmp, "errors.js")).href);
const { ASSESSMENTS, assessmentCourses, normalizeAssessmentResult, validateAssessmentCourseSelection, validateAssessmentMarks } = await import(pathToFileURL(join(tmp, "assessment.js")).href);
const { CLUBS, CLUB_CATEGORIES, CLUB_SOURCE, clubById } = await import(pathToFileURL(join(tmp, "clubs.js")).href);

let pass = 0, fail = 0;
const ok = (name, cond, extra = "") => { if (cond) { pass++; console.log("  PASS ", name); } else { fail++; console.log("  FAIL ", name, extra); } };
const rejects = async (fn) => { try { await fn(); return null; } catch (e) { return e; } };

const world = () => ({
  accounts: { "pilot0001@iceb.local": { id: "u1", password: "Temp-1234" }, "pilot0002@iceb.local": { id: "u2", password: "Temp-5678" } },
  profiles: {
    u1: { roll_no: "PILOT0001", display_name: null, must_change_password: true, created_at: "2026-10-12T00:00:00Z" },
    u2: { roll_no: "PILOT0002", display_name: "Ravi", must_change_password: false, created_at: "2026-10-12T00:00:00Z" },
  },
});

console.log("online content publishing");
{
  const published = { initialized: true, announcements: [{ id: "abc123def45", title: "Notice" }], notes: [], links: [], archives: [], timetable: null };
  const c = fakeClient({ ...world(), rpcResults: {
    get_public_content: published,
    add_content_item: "newcontent1",
    delete_content_item: null,
    set_weekly_timetable: null,
    clear_weekly_timetable: null,
  } });
  const p = createSupabaseProvider(c);
  const content = await p.getContent();
  ok("content reader calls the public RPC and returns its payload",
    content === published && c.calls.rpc.some(call => call.name === "get_public_content" && Object.keys(call.args || {}).length === 0));

  const added = await p.addContentItem("note", { semester: "Semester 1", subject: "Physics", title: "Unit 1", type: "pyq", url: "https://example.com/a.pdf" });
  const addCall = c.calls.rpc.find(call => call.name === "add_content_item");
  ok("content add sends only kind and data and returns the new id",
    added === "newcontent1" && addCall?.args.p_kind === "note"
      && addCall.args.p_data.title === "Unit 1" && Object.keys(addCall.args).length === 2);
  const beforeInvalid = c.calls.rpc.filter(call => call.name === "add_content_item").length;
  const badKind = await rejects(() => p.addContentItem("essay", { title: "x" }));
  const badItem = await rejects(() => p.addContentItem("note", []));
  ok("invalid content kinds or shapes are refused before any RPC",
    badKind instanceof AuthError && badItem instanceof AuthError
      && c.calls.rpc.filter(call => call.name === "add_content_item").length === beforeInvalid);

  await p.deleteContentItem("note", "abc123def45");
  const deleteCall = c.calls.rpc.find(call => call.name === "delete_content_item");
  ok("content delete sends the kind and id only",
    deleteCall?.args.p_kind === "note" && deleteCall.args.p_id === "abc123def45" && Object.keys(deleteCall.args).length === 2);

  const timetable = { Monday: [{ course: "Physics", start: "09:20", end: "10:10" }], Tuesday: [], Wednesday: [], Thursday: [], Friday: [], Saturday: [], Sunday: [] };
  await p.setWeeklyTimetable(timetable);
  const setCall = c.calls.rpc.find(call => call.name === "set_weekly_timetable");
  ok("timetable save sends exactly the weekly object",
    setCall?.args.p_timetable.Monday[0].course === "Physics" && Object.keys(setCall.args).length === 1);
  await p.clearWeeklyTimetable();
  ok("timetable reset calls the clear RPC with no arguments",
    c.calls.rpc.some(call => call.name === "clear_weekly_timetable" && Object.keys(call.args || {}).length === 0));

  const file = { name: "Unit 1 notes.pdf", size: 1024, type: "application/pdf" };
  const url = await p.uploadContentFile(file, "notes");
  const upload = c.calls.uploads[0];
  ok("a valid PDF uploads to the notes folder and returns its public URL",
    upload?.bucket === "content" && upload.path.startsWith("notes/") && upload.path.endsWith("Unit_1_notes.pdf")
      && upload.options.contentType === "application/pdf" && /^https:\/\/example\.supabase\.co\/storage\/v1\/object\/public\/content\/notes\//.test(url));
  const beforeUpload = c.calls.uploads.length;
  const badType = await rejects(() => p.uploadContentFile({ name: "x.html", size: 10, type: "text/html" }, "notes"));
  const tooBig = await rejects(() => p.uploadContentFile({ name: "x.pdf", size: 51 * 1024 * 1024, type: "application/pdf" }, "notes"));
  const badFolder = await rejects(() => p.uploadContentFile(file, "secrets"));
  ok("unsafe file types, oversized files and unknown folders are refused before upload",
    badType instanceof AuthError && tooBig instanceof AuthError && badFolder instanceof AuthError
      && c.calls.uploads.length === beforeUpload);

  const forbidden = await rejects(() => createSupabaseProvider(fakeClient({ ...world(), rpcResults: {
    add_content_item: { data: null, error: { code: "42501", message: "only an active CR can add content" } },
  } })).addContentItem("link", { name: "x", group: "g", url: "https://example.com" }));
  ok("a non-CR content write gets a safe class-rep message",
    forbidden instanceof AuthError && /class rep/.test(forbidden.message) && !/only an active CR/.test(forbidden.message));
}

console.log("lazy provider forwarding");
{
  const code = readFileSync(join(src, "provider.js"), "utf8");
  ok("live lazy wrapper forwards every subject-portal method",
    ["getResults", "saveSubjectMark", "getSubjectWindows", "setSubjectOpen", "getAllMarks", "setStudentMark",
      "getContent", "addContentItem", "deleteContentItem", "setWeeklyTimetable", "clearWeeklyTimetable", "uploadContentFile",
      "setStudentRole", "setStudentActive", "createPasswordResetCode"]
      .every(name => code.includes(`call("${name}")`)));
}

/* ---- a fake Supabase client ---- */
function fakeClient({ accounts = {}, profiles = {}, failWith = null, rpcResults = {}, functionResult = { data: { ok: true, code: "ABCD2345", expiresAt: "2026-12-12T00:15:00Z", ttlMinutes: 15 }, error: null }, windows = [{ assessment: "CT1", is_open: false }, { assessment: "CT2", is_open: false }], subjectWindows = [{ assessment: "CT1", course: "Physics", is_open: true }, { assessment: "CT2", course: "Physics", is_open: false }] } = {}) {
  const calls = { signIn: [], update: [], signOut: 0, rpc: [], uploads: [], functions: [] };
  let session = null;
  const listeners = [];
  const client = {
    calls,
    storage: {
      from(bucket) {
        return {
          async upload(path, file, options) {
            calls.uploads.push({ bucket, path, file, options });
            return { data: { path }, error: null };
          },
          getPublicUrl(path) {
            return { data: { publicUrl: `https://example.supabase.co/storage/v1/object/public/${bucket}/${path}` } };
          },
        };
      },
    },
    functions: {
      async invoke(name, options) {
        calls.functions.push({ name, body: options?.body });
        return functionResult;
      },
    },
    auth: {
      async signInWithPassword({ email, password }) {
        calls.signIn.push(email);
        if (failWith) return { data: {}, error: failWith };
        const a = accounts[email];
        if (!a || a.password !== password) return { data: {}, error: { code: "invalid_credentials", message: "Invalid login credentials", status: 400 } };
        session = { user: { id: a.id, email } };
        return { data: { user: session.user, session }, error: null };
      },
      async getSession() { return { data: { session }, error: null }; },
      async signOut() { calls.signOut++; session = null; listeners.forEach(l => l("SIGNED_OUT", null)); return { error: null }; },
      async updateUser({ password }) {
        calls.update.push(password);
        const a = accounts[session.user.email];
        if (password === a.password) return { data: {}, error: { code: "same_password", message: "same", status: 422 } };
        if (password.length < 8) return { data: {}, error: { code: "weak_password", message: "weak", status: 422 } };
        a.password = password;
        profiles[a.id].must_change_password = false;      // what the database trigger does
        return { data: { user: session.user }, error: null };
      },
      onAuthStateChange(cb) { listeners.push(cb); return { data: { subscription: { unsubscribe() { listeners.splice(listeners.indexOf(cb), 1); } } } }; },
    },
    from(table) {
      return {
        select: columns => table === "assessment_windows"
          ? Promise.resolve({ data: windows, error: null, columns })
          : table === "assessment_subject_windows"
            ? Promise.resolve({ data: subjectWindows, error: null, columns })
            : ({ eq: (_c, id) => ({ maybeSingle: async () => ({ data: profiles[id] ?? null, error: null }) }) }),
        update: values => ({ eq: async (_c, id) => { profiles[id] = { ...profiles[id], ...values }; return { data: null, error: null }; } }),
      };
    },
    async rpc(name, args) {
      calls.rpc.push({ name, args });
      const result = rpcResults[name];
      if (result && typeof result === "object" && ("data" in result || "error" in result)) return result;
      return { data: result ?? null, error: null };
    },
    _listeners: listeners,
  };
  return client;
}
console.log("assessment configuration + form validation");
{
  const total = assessment => assessmentCourses(assessment).reduce((sum, course) => sum + course.max, 0);
  ok("frontend CT1, CT2 and cumulative maxima and required-course counts match migration 0010",
    total("CT1") === 160 && total("CT2") === 160 && total("ALL") === 320 && assessmentCourses("CT1").length === 6 && assessmentCourses("CT2").length === 6 && assessmentCourses("ALL").length === 12 && ASSESSMENTS.ALL.maximum === 320);
  const values = Object.fromEntries(ASSESSMENTS.CT2.courses.map(({ course }) => [course, "1"]));
  ok("complete numeric form strings normalize to an exact numeric submission", validateAssessmentMarks("CT2", values).valid && Object.values(validateAssessmentMarks("CT2", values).marks).every(score => score === 1));
  ok("extra subjects and non-finite scores are rejected by frontend validation",
    !validateAssessmentMarks("CT2", { ...values, Chemistry: 1 }).valid && !validateAssessmentMarks("CT2", { ...values, Physics: Infinity }).valid);
  const dynamicConfig = [
    { assessment: "CT1", course: "Physics", max: 40 },
    { assessment: "CT1", course: "Linear Algebra & Calculus", max: 30 },
  ];
  const dynamic = validateAssessmentMarks("CT1", { Physics: "35", "Linear Algebra & Calculus": "20" }, dynamicConfig);
  ok("active dynamic config controls exact required subjects and edited maxima",
    dynamic.valid && dynamic.marks.Physics === 35 && Object.keys(dynamic.marks).length === 2
      && !validateAssessmentMarks("CT1", { Physics: 35, "Linear Algebra & Calculus": 20, "Basics of Civil Engineering": 1 }, dynamicConfig).valid);
  const selected = validateAssessmentCourseSelection("CT1", [{ course: "Physics", max_score: 40 }, { course: "Linear Algebra & Calculus", max_score: 30 }]);
  ok("course selection emits exact ordered course/max_score objects and rejects injected state fields",
    selected.valid && Object.keys(selected.courses[0]).join(",") === "course,max_score"
      && !validateAssessmentCourseSelection("CT1", [{ course: "Physics", max_score: 40, is_active: true }]).valid
      && !validateAssessmentCourseSelection("CT1", []).valid
      && !validateAssessmentCourseSelection("CT1", [{ course: "Physics", max_score: 1001 }]).valid);
}

console.log("emailFor");
ok("roll number becomes lowercase iceb.local email", emailFor(" pilot0001 ") === "pilot0001@iceb.local");

console.log("official club directory dataset");
{
  const ids = CLUBS.map(club => club.id);
  const advisors = CLUBS.flatMap(club => club.advisors);
  ok("directory contains exactly 35 clubs with 36 advisor contacts",
    CLUBS.length === 35 && advisors.length === 36);
  ok("club IDs are unique nonblank strings and category buttons cover the source categories",
    new Set(ids).size === 35 && ids.every(id => typeof id === "string" && id.trim() === id && id.length > 0)
      && CLUB_CATEGORIES.join(",") === "all,technical,cultural,social"
      && CLUBS.every(club => CLUB_CATEGORIES.includes(club.category)));
  ok("every advisor contact contains only nonempty strings and source metadata is explicit",
    advisors.every(advisor => Object.keys(advisor).sort().join(",") === "department,email,name,phone"
      && Object.values(advisor).every(value => typeof value === "string" && value.length > 0))
      && ["title", "authority", "date"].every(key => typeof CLUB_SOURCE[key] === "string" && CLUB_SOURCE[key].length > 0));
  ok("clubById resolves exactly the canonical club and never an arbitrary tagged announcement target",
    clubById("enrich") === CLUBS.find(club => club.id === "enrich") && clubById("clubs") === undefined && clubById("missing") === undefined);
}

console.log("signIn");
{
  const c = fakeClient(world()); const p = createSupabaseProvider(c);
  const u = await p.signIn({ rollNo: "pilot0001", password: "Temp-1234" });
  ok("lowercase roll typed in the form still logs in", u.rollNo === "PILOT0001");
  ok("login used the lowercase iceb.local email", c.calls.signIn[0] === "pilot0001@iceb.local");
  ok("no nickname -> name falls back to roll number (no real names online)", u.name === "PILOT0001");
  ok("first login is flagged mustChangePassword", u.mustChangePassword === true);
  ok("user object has no email, password or token", u.email === "" && !("password" in u) && !("token" in u) && !("access_token" in u));
  const u2 = await createSupabaseProvider(fakeClient(world())).signIn({ rollNo: "PILOT0002", password: "Temp-5678" });
  ok("nickname is used as the display name", u2.name === "Ravi");
  ok("a student who already changed password is not forced again", u2.mustChangePassword === false);
}
{
  const c = fakeClient(world()); const p = createSupabaseProvider(c);
  let e = await rejects(() => p.signIn({ rollNo: "PILOT0001", password: "wrong" }));
  ok("wrong password -> BAD_CREDENTIALS", e instanceof AuthError && e.code === CODES.BAD_CREDENTIALS && /incorrect/.test(e.message));
  const msg1 = e.message;
  e = await rejects(() => p.signIn({ rollNo: "NOBODY999", password: "whatever1" }));
  ok("unknown roll -> SAME message (no hint which part was wrong)", e.code === CODES.BAD_CREDENTIALS && e.message === msg1);
  const before = c.calls.signIn.length;
  e = await rejects(() => p.signIn({ rollNo: "abc", password: "x" }));
  ok("malformed roll number is refused before contacting the server", e.code === CODES.INVALID && e.field === "rollNo" && c.calls.signIn.length === before);
  e = await rejects(() => p.signIn({ rollNo: "PILOT0001", password: "" }));
  ok("empty password refused locally", e.code === CODES.INVALID && e.field === "password");
}
{
  const w = world(); delete w.profiles.u1;
  const c = fakeClient(w); const p = createSupabaseProvider(c);
  const e = await rejects(() => p.signIn({ rollNo: "PILOT0001", password: "Temp-1234" }));
  ok("a login without a student profile is rejected and signed out", e.code === CODES.BAD_CREDENTIALS && c.calls.signOut === 1);
}
{
  let e = await rejects(() => createSupabaseProvider(fakeClient({ ...world(), failWith: { status: 429, code: "over_request_rate_limit", message: "rate" } })).signIn({ rollNo: "PILOT0001", password: "Temp-1234" }));
  ok("rate limit -> friendly 'too many attempts'", e.code === CODES.UNAVAILABLE && /Too many/.test(e.message));
  e = await rejects(() => createSupabaseProvider(fakeClient({ ...world(), failWith: { name: "AuthRetryableFetchError", message: "Failed to fetch" } })).signIn({ rollNo: "PILOT0001", password: "Temp-1234" }));
  ok("network failure -> 'cannot reach the server'", e.code === CODES.UNAVAILABLE && /Cannot reach/.test(e.message));
}

console.log("account access controls");
{
  const rows = [
    { rollNo: "110126001", name: null, role: "cr", isActive: true, mustChangePassword: false, email: "must-not-leak" },
    { rollNo: "110126002", name: "Ravi", role: "student", isActive: false, mustChangePassword: true, user_id: "must-not-leak" },
  ];
  const c = fakeClient({ ...world(), rpcResults: {
    list_students: rows,
    set_student_role: null,
    set_student_active: null,
    set_student_must_change: null,
  } });
  const p = createSupabaseProvider(c);
  const users = await p.listUsers();
  ok("account list maps public fields, keeps disabled rows and drops extras",
    users.length === 2 && users[0].rollNo === "110126001" && users[0].role === "cr"
      && users[1].isActive === false && users[1].name === "Ravi"
      && !JSON.stringify(users).includes("must-not-leak"));

  await p.setStudentRole(" 110126002 ", "cr");
  const roleCall = c.calls.rpc.find(call => call.name === "set_student_role");
  ok("role change sends the trimmed roll and exact role",
    roleCall?.args.p_roll_no === "110126002" && roleCall.args.p_role === "cr" && Object.keys(roleCall.args).length === 2);
  await p.setStudentActive("110126002", false);
  const activeCall = c.calls.rpc.find(call => call.name === "set_student_active");
  ok("access change sends the roll and boolean only",
    activeCall?.args.p_roll_no === "110126002" && activeCall.args.p_active === false && Object.keys(activeCall.args).length === 2);
  await p.setMustChange("110126002", true);
  const flagCall = c.calls.rpc.find(call => call.name === "set_student_must_change");
  ok("forced-change update sends the roll and boolean only",
    flagCall?.args.p_roll_no === "110126002" && flagCall.args.p_must_change === true && Object.keys(flagCall.args).length === 2);

  const before = c.calls.rpc.length;
  const badRole = await rejects(() => p.setStudentRole("110126002", "admin"));
  const badRoll = await rejects(() => p.setStudentActive("", false));
  ok("invalid roles and rolls are refused before any RPC",
    badRole instanceof AuthError && badRoll instanceof AuthError && c.calls.rpc.length === before);

  const resetCode = await p.createPasswordResetCode(" 110126002 ");
  const functionCall = c.calls.functions[0];
  ok("reset-code creation calls the edge function with only action and trimmed roll",
    functionCall?.name === "reset-password" && functionCall.body.action === "create"
      && functionCall.body.rollNo === "110126002" && Object.keys(functionCall.body).length === 2
      && resetCode.code === "ABCD2345" && resetCode.ttlMinutes === 15);
  const beforeFunction = c.calls.functions.length;
  const badFunctionRoll = await rejects(() => p.createPasswordResetCode(""));
  ok("an empty roll is refused before calling the reset function",
    badFunctionRoll instanceof AuthError && c.calls.functions.length === beforeFunction);
  const functionErrorProvider = createSupabaseProvider(fakeClient({ ...world(), functionResult: {
    data: null,
    error: { message: "Edge Function returned a non-2xx status code", context: { json: async () => ({ error: "No account with that roll number." }) } },
  } }));
  const functionError = await rejects(() => functionErrorProvider.createPasswordResetCode("110126002"));
  ok("an edge-function error message is shown without raw internals",
    functionError instanceof AuthError && /No account with that roll number/.test(functionError.message));

  const forbidden = await rejects(() => createSupabaseProvider(fakeClient({ ...world(), rpcResults: {
    set_student_role: { data: null, error: { code: "42501", message: "only an active CR can change a role" } },
  } })).setStudentRole("110126002", "cr"));
  ok("a non-CR role change gets a safe class-rep message",
    forbidden instanceof AuthError && /class rep/.test(forbidden.message) && !/only an active CR/.test(forbidden.message));

  const w = world();
  w.accounts["disabled1@iceb.local"] = { id: "u3", password: "Temp-9012" };
  w.profiles.u3 = { roll_no: "DISABLED1", display_name: null, must_change_password: false, created_at: "2026-10-12T00:00:00Z", is_active: false };
  const disabledClient = fakeClient(w);
  const disabled = await rejects(() => createSupabaseProvider(disabledClient).signIn({ rollNo: "DISABLED1", password: "Temp-9012" }));
  ok("a disabled account cannot log in and is signed out",
    disabled instanceof AuthError && /disabled/.test(disabled.message) && disabledClient.calls.signOut === 1);
}

console.log("changePassword (forced first change)");
{
  const c = fakeClient(world()); const p = createSupabaseProvider(c);
  await p.signIn({ rollNo: "PILOT0001", password: "Temp-1234" });
  let e = await rejects(() => p.changePassword({ current: "nottherightone", next: "MyOwnPass99", confirm: "MyOwnPass99" }));
  ok("wrong current password -> error on the 'current' field", e.code === CODES.BAD_CREDENTIALS && e.field === "current");
  ok("...and nothing was changed", c.calls.update.length === 0);
  e = await rejects(() => p.changePassword({ current: "Temp-1234", next: "short", confirm: "short" }));
  ok("weak new password refused locally", e.code === CODES.INVALID && e.field === "next" && c.calls.update.length === 0);
  e = await rejects(() => p.changePassword({ current: "Temp-1234", next: "Temp-1234", confirm: "Temp-1234" }));
  ok("reusing the CR password refused locally", e.code === CODES.INVALID && e.field === "next");
  const u = await p.changePassword({ current: "Temp-1234", next: "MyOwnPass99", confirm: "MyOwnPass99" });
  ok("good change succeeds and clears the forced flag", u.mustChangePassword === false && c.calls.update[0] === "MyOwnPass99");
  const again = await rejects(() => createSupabaseProvider(c).signIn({ rollNo: "PILOT0001", password: "Temp-1234" }));
  ok("old CR password no longer works", again?.code === CODES.BAD_CREDENTIALS);
  const ok2 = await createSupabaseProvider(c).signIn({ rollNo: "PILOT0001", password: "MyOwnPass99" });
  ok("new password works and is not forced again", ok2.mustChangePassword === false);
}
{
  const p = createSupabaseProvider(fakeClient(world()));
  const e = await rejects(() => p.changePassword({ current: "a", next: "MyOwnPass99", confirm: "MyOwnPass99" }));
  ok("changePassword while logged out is refused", e instanceof AuthError && e.code === CODES.UNAVAILABLE);
}

console.log("display name settings");
{
  const c = fakeClient(world()); const p = createSupabaseProvider(c);
  await p.signIn({ rollNo: "PILOT0001", password: "Temp-1234" });
  const named = await p.updateDisplayName("  Ada Lovelace  ");
  ok("display name is trimmed and returned in the app user shape", named.name === "Ada Lovelace" && named.rollNo === "PILOT0001");
  ok("updated name is fresh when the session is loaded again", (await p.getSession())?.name === "Ada Lovelace");
  const cleared = await p.updateDisplayName("");
  ok("clearing display name falls back to the roll number without touching identity", cleared.name === "PILOT0001" && cleared.id === named.id);
  const tooLong = await rejects(() => p.updateDisplayName("x".repeat(41)));
  ok("overlong display names are rejected against the profile field", tooLong instanceof AuthError && tooLong.field === "name");
  const loggedOut = createSupabaseProvider(fakeClient(world()));
  ok("a logged-out user cannot change a display name", (await rejects(() => loggedOut.updateDisplayName("Name"))) instanceof AuthError);
}

console.log("session + changes");
{
  const c = fakeClient(world()); const p = createSupabaseProvider(c);
  ok("no session -> getSession is null", (await p.getSession()) === null);
  await p.signIn({ rollNo: "PILOT0002", password: "Temp-5678" });
  const s = await p.getSession();
  ok("getSession returns the logged-in student", s?.rollNo === "PILOT0002");
  const got = [];
  const off = p.onChange(u => got.push(u));
  c._listeners.forEach(l => l("SIGNED_OUT", null));
  await new Promise(r => setTimeout(r, 20));
  ok("onChange reports a logout", got.length === 1 && got[0] === null);
  off();
  ok("unsubscribe removes the listener", c._listeners.length === 0);
  await p.signOut();
  ok("signOut clears the session", (await p.getSession()) === null);
}

console.log("official class attendance RPCs");
{
  const sid = "2026-10-09|08:30|Physics";
  const c = fakeClient({ ...world(), rpcResults: {
    get_session_attendance: [
      { user_id: "u1", roll_no: "PILOT0001", display_name: null, status: "A", is_official: true },
      { user_id: "u2", roll_no: "PILOT0002", display_name: "Ravi", status: "P", is_official: true },
    ],
    set_session_attendance: 2,
  } });
  const p = createSupabaseProvider(c);
  const rows = await p.getSessionAttendance(sid);
  ok("roster RPC maps database fields to the admin view model",
    rows.length === 2 && rows[0].id === "u1" && rows[0].name === "PILOT0001" && rows[0].status === "A" && rows[0].official && rows[1].name === "Ravi");
  ok("roster RPC does not expose raw database field names", !("user_id" in rows[0]) && !("display_name" in rows[0]));
  const affected = await p.saveSessionAttendance(sid, ["u1"]);
  const saved = c.calls.rpc.find(call => call.name === "set_session_attendance");
  ok("save RPC sends the untouched canonical session ID and absent UUIDs",
    affected === 2 && saved?.args.p_session_id === sid && saved.args.p_absent_user_ids.length === 1 && saved.args.p_absent_user_ids[0] === "u1");

  const failed = createSupabaseProvider(fakeClient({ ...world(), rpcResults: {
    get_session_attendance: { data: null, error: { message: "database unavailable" } },
  } }));
  const error = await rejects(() => failed.getSessionAttendance(sid));
  ok("official attendance database errors use a friendly admin message", error instanceof AuthError && /Could not load this class attendance/.test(error.message));
}

console.log("extra class admin RPCs");
{
  const c = fakeClient({ ...world(), rpcResults: { add_extra_class: "extra-123", delete_extra_class: null, declare_class_cancellation: "cancel-123", delete_class_cancellation: null } });
  const p = createSupabaseProvider(c);
  const id = await p.addExtraClass({ date: "2026-12-06", course: "  Physics  ", start: "13:30", end: "14:20", note: "  LH212  ", trackerOnly: true });
  const added = c.calls.rpc.find(call => call.name === "add_extra_class");
  ok("extra class RPC returns its new ID and trims schedule fields",
    id === "extra-123" && added?.args.p_course === "Physics" && added.args.p_note === "LH212" && added.args.p_date === "2026-12-06" && added.args.p_tracker_only === true);
  ok("extra class RPC uses the canonical date and HH:MM session values",
    added?.args.p_start_time === "13:30" && added.args.p_end_time === "14:20");

  await p.deleteExtraClass("extra-123");
  const deleted = c.calls.rpc.find(call => call.name === "delete_extra_class");
  ok("delete RPC receives only the selected extra class ID", deleted?.args.p_id === "extra-123");

  const cancellationId = await p.cancelClass({ date: "2026-12-07", course: "", note: "  Institute holiday  " });
  const declared = c.calls.rpc.find(call => call.name === "declare_class_cancellation");
  ok("blank cancellation course becomes a whole-day holiday with a trimmed note",
    cancellationId === "cancel-123" && declared?.args.p_course === "*" && declared.args.p_note === "Institute holiday" && declared.args.p_date === "2026-12-07");
  await p.deleteCancellation("cancel-123");
  const restored = c.calls.rpc.find(call => call.name === "delete_class_cancellation");
  ok("restore RPC receives only the selected cancellation ID", restored?.args.p_id === "cancel-123");

  const before = c.calls.rpc.filter(call => call.name === "add_extra_class").length;
  const invalid = await rejects(() => p.addExtraClass({ date: "2026-02-30", course: "Physics", start: "15:00", end: "14:00" }));
  const reversed = await rejects(() => p.addExtraClass({ date: "2026-12-06", course: "Physics", start: "15:00", end: "14:00" }));
  ok("invalid dates and reversed times are rejected before contacting Supabase",
    invalid instanceof AuthError && reversed instanceof AuthError && c.calls.rpc.filter(call => call.name === "add_extra_class").length === before);

  const duplicateProvider = createSupabaseProvider(fakeClient({ ...world(), rpcResults: {
    add_extra_class: { data: null, error: { code: "23505", message: "duplicate key" } },
  } }));
  const duplicate = await rejects(() => duplicateProvider.addExtraClass({ date: "2026-12-06", course: "Physics", start: "13:30", end: "14:20" }));
  ok("duplicate slots receive a friendly explanation", duplicate instanceof AuthError && /already exists/.test(duplicate.message));
}

console.log("personal club pin RPCs");
{
  const c = fakeClient({ ...world(), rpcResults: {
    get_my_club_pins: [{ club_id: "180dc", user_id: "must-not-leak" }, { club_id: "enrich" }],
    toggle_club_pin: { club_id: "enrich", pinned: true, user_id: "must-not-leak" },
  } });
  const p = createSupabaseProvider(c);
  const pins = await p.getClubPins();
  const read = c.calls.rpc.find(call => call.name === "get_my_club_pins");
  ok("pin reader calls get_my_club_pins without an account argument and maps only club_id strings",
    read && Object.keys(read.args || {}).length === 0 && JSON.stringify(pins) === JSON.stringify(["180dc", "enrich"])
      && !JSON.stringify(pins).includes("must-not-leak"));
  const toggled = await p.toggleClubPin("  enrich  ");
  const toggle = c.calls.rpc.find(call => call.name === "toggle_club_pin");
  ok("pin toggle calls toggle_club_pin with only the trimmed p_club_id and maps a safe camel-case result",
    toggle && Object.keys(toggle.args).join(",") === "p_club_id" && toggle.args.p_club_id === "enrich"
      && Object.keys(toggled).join(",") === "clubId,pinned" && toggled.clubId === "enrich" && toggled.pinned === true
      && !("user_id" in toggled));
  const beforeInvalid = c.calls.rpc.filter(call => call.name === "toggle_club_pin").length;
  const invalid = await rejects(() => p.toggleClubPin("bad\u0000club"));
  ok("malformed club IDs are refused before a toggle RPC",
    invalid instanceof AuthError && invalid.code === CODES.INVALID && c.calls.rpc.filter(call => call.name === "toggle_club_pin").length === beforeInvalid);
  const forbidden = await rejects(() => createSupabaseProvider(fakeClient({ ...world(), rpcResults: {
    get_my_club_pins: { data: null, error: { code: "42501", message: "an active signed-in profile is required" } },
  } })).getClubPins());
  ok("inactive pin readers receive the existing safe active-profile explanation",
    forbidden instanceof AuthError && /active student profile/.test(forbidden.message) && !/signed-in profile is required/.test(forbidden.message));
}

console.log("private subject-wise assessment result RPCs");
{
  const resultData = {
    assessment: "CT1",
    isOpen: true,
    subjects: [
      { assessment: "CT1", course: "Physics", score: 19.5, maximum: 20, percentage: 97.5, studentCount: 4, classAverage: 17.25, rank: 1, tiedWithYou: 2, othersWithScore: 1, grade: "S", user_id: "must-not-leak" },
      { assessment: "CT1", course: "Linear Algebra & Calculus", score: null, maximum: 30, percentage: 99, studentCount: 3, classAverage: 15, rank: 1, tiedWithYou: 1, othersWithScore: 0, grade: "S", privateRow: "must-not-leak" },
    ],
    privateAuditField: "must-not-leak",
  };
  const c = fakeClient({ ...world(), windows: [{ assessment: "CT2", is_open: true }, { assessment: "CT1", is_open: false }], rpcResults: { get_my_subject_grades: resultData } });
  const p = createSupabaseProvider(c);
  const result = await p.getAssessmentResult("CT1");
  const read = c.calls.rpc.find(call => call.name === "get_my_subject_grades");
  ok("subject-grade RPC receives only p_assessment=CT1 and returns independent subject statistics",
    read?.args.p_assessment === "CT1" && Object.keys(read.args).length === 1 && result.isOpen
      && result.subjects[0].rank === 1 && result.subjects[0].classAverage === 17.25
      && result.subjects[0].grade === "S" && result.subjects[0].othersWithScore === 1);
  ok("subject rows expose exactly safe finite fields and never leak identity/private extras",
    result.subjects.every(item => Object.keys(item).sort().join(",") === "assessment,classAverage,course,grade,maximum,othersWithScore,percentage,rank,score,studentCount,tiedWithYou"
      && !("user_id" in item) && !("privateRow" in item))
      && !("privateAuditField" in result) && !JSON.stringify(result).includes("must-not-leak"));
  const missing = result.subjects.find(item => item.course === "Linear Algebra & Calculus");
  ok("unsubmitted own subject keeps class stats but clears score0 percentage rank ties and grade",
    missing.score === null && missing.percentage === null && missing.rank === null
      && missing.tiedWithYou === null && missing.othersWithScore === null && missing.grade === null
      && missing.studentCount === 3 && missing.classAverage === 15 && result.marks.length === 1);
  ok("own stage marks and active form courses are derived from returned subject rows only",
    Object.keys(result.marks[0]).join(",") === "course,score" && result.marks[0].score === 19.5
      && result.courses.length === 2 && result.courses[0].max === 20 && result.courses[1].max === 30
      && result.courses.every(item => Object.keys(item).join(",") === "assessment,course,max"));
  ok("new response has no fake overall total/rank and aggregate config wrappers stay optional",
    result.total === null && result.rank === null && result.percentage === null && result.studentCount === null
      && result.requiredCourses === 2 && result.maximum === 50);

  const ct2Data = { assessment: "CT2", isOpen: false, subjects: [{ ...resultData.subjects[0], assessment: "CT2" }] };
  const ct2Client = fakeClient({ ...world(), rpcResults: { get_my_subject_grades: ct2Data } });
  const ct2 = await createSupabaseProvider(ct2Client).getAssessmentResult("CT2");
  const ct2Read = ct2Client.calls.rpc.find(call => call.name === "get_my_subject_grades");
  ok("CT2 requests use the exact new RPC and stage argument without fallback to old totals RPC",
    ct2Read?.args.p_assessment === "CT2" && Object.keys(ct2Read.args).length === 1
      && ct2.subjects[0].assessment === "CT2" && !ct2Client.calls.rpc.some(call => call.name === "get_my_assessment_result"));
  const beforeInvalidResult = c.calls.rpc.length;
  const invalidAssessment = await rejects(() => p.getAssessmentResult("MIDSEM"));
  ok("invalid assessment values are refused before any result RPC",
    invalidAssessment instanceof AuthError && invalidAssessment.code === CODES.INVALID && c.calls.rpc.length === beforeInvalidResult);

  const all = normalizeAssessmentResult({ assessment: "ALL", isOpen: false, subjects: [
    { assessment: "ALL", course: "Physics", score: 38, maximum: 40, percentage: 95, studentCount: 10, classAverage: 28, rank: 2, tiedWithYou: 1, othersWithScore: 0, grade: "A" },
    { assessment: "ALL", course: "Basics of Mechanical Engineering", score: 29, maximum: 40, percentage: 72.5, studentCount: 2, classAverage: 17.5, rank: 2, tiedWithYou: 1, othersWithScore: 0, grade: "D" },
    { assessment: "ALL", course: "Energy and Environmental Engineering", score: null, maximum: 50, percentage: null, studentCount: 3, classAverage: 40, rank: null, tiedWithYou: null, othersWithScore: null, grade: null },
  ] }, "ALL");
  ok("ALL preserves cumulative per-course values, CT2-only subjects, assessment labels and future D grades",
    all.subjects.length === 3 && all.subjects[0].assessment === "ALL" && all.subjects[0].score === 38
      && all.subjects[0].maximum === 40 && all.subjects[1].grade === "D"
      && all.subjects[2].score === null && all.subjects[2].classAverage === 40 && all.maximum === 130);
  ok("ALL does not fabricate stage prefill marks, active stage config or an overall rank",
    all.marks.length === 0 && all.courses.length === 0 && all.total === null && all.rank === null);

  const malformed = normalizeAssessmentResult({ assessment: "CT1", subjects: [{
    ...resultData.subjects[0], score: "19.5", maximum: Infinity, percentage: NaN, classAverage: "17.25",
    studentCount: 4.5, rank: "1", tiedWithYou: 0, othersWithScore: -1, grade: "INVALID",
  }] }, "CT1").subjects[0];
  ok("malformed subject numbers and grades normalize to null rather than NaN fake scores or ranks",
    malformed.score === null && malformed.maximum === null && malformed.percentage === null
      && malformed.classAverage === null && malformed.studentCount === null && malformed.rank === null
      && malformed.tiedWithYou === null && malformed.othersWithScore === null && malformed.grade === null);

  const legacySource = {
    assessment: "CT1", isOpen: true, complete: true, submittedCourses: 5, requiredCourses: 5,
    total: 95, maximum: 110, percentage: 86.36, classAverage: 83.75, studentCount: 4,
    rank: 1, tiedWithYou: 1, othersWithScore: 0,
    marks: [{ course: "Physics", score: 19.5, user_id: "must-not-leak" }],
  };
  const legacy = normalizeAssessmentResult(legacySource, "CT1");
  ok("static normalizer retains legacy totals wrapper and static courses when old callers need them",
    legacy.total === 95 && legacy.maximum === 110 && legacy.rank === 1 && legacy.subjects === null
      && legacy.courses.length === 6 && legacy.marks.length === 1 && Object.keys(legacy.marks[0]).join(",") === "course,score");
  ok("legacy incomplete data still cannot acquire a percentage or rank",
    normalizeAssessmentResult({ ...legacySource, complete: false }, "CT1").rank === null
      && normalizeAssessmentResult({ ...legacySource, complete: false }, "CT1").percentage === null);
  const dynamicLegacy = normalizeAssessmentResult({
    ...legacySource, requiredCourses: 2, maximum: 70,
    courses: [
      { assessment: "CT1", course: "Physics", max: 40, user_id: "must-not-leak" },
      { assessment: "CT1", course: "Linear Algebra & Calculus", max: 30, score: 99 },
      { assessment: "CT1", course: "Chemistry", max: 1000 },
      { assessment: "CT2", course: "Physics", max: 80 },
    ],
    marks: [
      { course: "Physics", score: 35, user_id: "must-not-leak" },
      { course: "Introduction to Computer Programming", score: 15 },
    ],
  }, "CT1");
  ok("legacy hierarchical result config remains filtered to exact canonical active pairs and own marks",
    dynamicLegacy.requiredCourses === 2 && dynamicLegacy.maximum === 70 && dynamicLegacy.courses.length === 2
      && dynamicLegacy.courses.every(item => Object.keys(item).join(",") === "assessment,course,max")
      && dynamicLegacy.marks.length === 1 && dynamicLegacy.marks[0].score === 35);

  const marks = {
    "Linear Algebra & Calculus": 20,
    Physics: 19.5,
    "Basics of Civil Engineering": 18,
    "Basics of Mechanical Engineering": 17,
    "Introduction to Computer Programming": 20.5,
    "Energy and Environmental Engineering": 40,
  };
  await p.submitAssessmentMarks("CT1", marks);
  const submitted = c.calls.rpc.find(call => call.name === "submit_assessment_marks");
  ok("submission RPC receives the exact complete numeric subject object without identity fields",
    submitted?.args.p_assessment === "CT1" && JSON.stringify(submitted.args.p_marks) === JSON.stringify(marks) && Object.keys(submitted.args).length === 2);
  await p.submitAssessmentMarks("CT1", { Physics: 35, "Linear Algebra & Calculus": 20 }, [
    { assessment: "CT1", course: "Physics", max: 40, privateExtra: "not-forwarded" },
    { assessment: "CT1", course: "Linear Algebra & Calculus", max: 30 },
  ]);
  const dynamicSubmitted = c.calls.rpc.filter(call => call.name === "submit_assessment_marks").at(-1);
  ok("dynamic submission uses active maxima/subjects but sends only assessment and exact marks",
    dynamicSubmitted?.args.p_marks.Physics === 35 && Object.keys(dynamicSubmitted.args.p_marks).length === 2
      && Object.keys(dynamicSubmitted.args).join(",") === "p_assessment,p_marks");
  const beforeInvalid = c.calls.rpc.filter(call => call.name === "submit_assessment_marks").length;
  const invalid = await rejects(() => p.submitAssessmentMarks("CT1", { ...marks, Physics: "" }));
  ok("blank assessment scores are rejected before any network RPC",
    invalid instanceof AuthError && invalid.code === CODES.INVALID && c.calls.rpc.filter(call => call.name === "submit_assessment_marks").length === beforeInvalid);

  const windows = await p.getAssessmentWindows();
  ok("window table columns become ordered camel-case assessment/isOpen objects",
    windows.length === 2 && windows[0].assessment === "CT1" && windows[0].isOpen === false && windows[1].assessment === "CT2" && windows[1].isOpen === true && !("is_open" in windows[0]));
  await p.setAssessmentOpen("CT1", true);
  const activated = c.calls.rpc.find(call => call.name === "set_assessment_open");
  ok("window activation RPC receives untouched assessment and boolean arguments",
    activated?.args.p_assessment === "CT1" && activated.args.p_open === true && Object.keys(activated.args).length === 2);

  const closedProvider = createSupabaseProvider(fakeClient({ ...world(), rpcResults: { submit_assessment_marks: { data: null, error: { code: "42501", message: "assessment submissions are closed" } } } }));
  const closed = await rejects(() => closedProvider.submitAssessmentMarks("CT1", marks));
  ok("closed submission errors use friendly text without raw database wording",
    closed instanceof AuthError && /CT1 submissions are closed/.test(closed.message) && closed.message !== "assessment submissions are closed");
  const forbiddenProvider = createSupabaseProvider(fakeClient({ ...world(), rpcResults: { set_assessment_open: { data: null, error: { code: "42501", message: "only an active CR can change an assessment window" } } } }));
  const forbidden = await rejects(() => forbiddenProvider.setAssessmentOpen("CT1", true));
  ok("forbidden window activation receives a safe class-rep explanation",
    forbidden instanceof AuthError && /class rep/.test(forbidden.message) && !/only an active CR can change/.test(forbidden.message));
}

console.log("CR assessment subject configuration RPCs");
{
  const rows = [
    { assessment: "CT1", course: "Physics", max_score: 40, is_active: true, display_order: 2, user_id: "must-not-leak" },
    { assessment: "CT1", course: "Linear Algebra & Calculus", max_score: 30, is_active: true, display_order: 1 },
    { assessment: "CT1", course: "Introduction to Computer Programming", max_score: 30, is_active: false, display_order: 3, score: 99 },
  ];
  const c = fakeClient({ ...world(), rpcResults: { get_assessment_config: rows } });
  const p = createSupabaseProvider(c);
  const config = await p.getAssessmentConfig("CT1");
  const read = c.calls.rpc.find(call => call.name === "get_assessment_config");
  ok("config reader calls get_assessment_config with only p_assessment and orders browser-safe rows",
    read?.args.p_assessment === "CT1" && Object.keys(read.args).length === 1 && config.length === 3
      && config[0].course === "Linear Algebra & Calculus" && config[1].max_score === 40 && config[2].is_active === false
      && typeof config[0].max_score === "number" && typeof config[0].is_active === "boolean");
  ok("config rows expose exactly public editor fields and no marks or identity extras",
    config.every(row => Object.keys(row).join(",") === "assessment,course,max_score,is_active,display_order"
      && !("user_id" in row) && !("score" in row)));

  const selected = [{ course: "Physics", max_score: 40 }, { course: "Linear Algebra & Calculus", max_score: 30 }];
  await p.updateAssessmentCourses("CT1", selected);
  const update = c.calls.rpc.find(call => call.name === "update_assessment_courses");
  ok("config update calls update_assessment_courses with exact ordered selected payloads",
    update?.args.p_assessment === "CT1" && JSON.stringify(update.args.p_courses) === JSON.stringify(selected)
      && Object.keys(update.args).length === 2 && update.args.p_courses.every(row => Object.keys(row).join(",") === "course,max_score"));

  const beforeInvalid = c.calls.rpc.filter(call => call.name === "update_assessment_courses").length;
  const invalid = await rejects(() => p.updateAssessmentCourses("CT1", [{ course: "Physics", max_score: 40, is_active: true }]));
  const empty = await rejects(() => p.updateAssessmentCourses("CT1", []));
  ok("invalid or empty config saves are rejected before the RPC",
    invalid instanceof AuthError && empty instanceof AuthError
      && c.calls.rpc.filter(call => call.name === "update_assessment_courses").length === beforeInvalid);

  const forbidden = await rejects(() => createSupabaseProvider(fakeClient({ ...world(), rpcResults: {
    get_assessment_config: { data: null, error: { code: "42501", message: "only an active CR can read" } },
  } })).getAssessmentConfig("CT1"));
  ok("forbidden config reads use safe active-class-rep wording",
    forbidden instanceof AuthError && /active class rep/.test(forbidden.message) && !/only an active CR/.test(forbidden.message));
}

console.log("subject-wise result portal RPCs");
{
  const portal = {
    subjects: [
      {
        course: "Physics",
        stages: {
          CT1: { maximum: 20, isOpen: true, score: 18.5, average: 15.88, median: 16.75, studentCount: 4, user_id: "must-not-leak" },
          CT2: { maximum: 20, isOpen: false, score: null, average: 15, median: 15, studentCount: 2 },
        },
        total: { maximum: 40, score: 18.5, complete: false, average: 29.25, median: 29.25, studentCount: 2 },
        privateRow: "must-not-leak",
      },
      { course: "Chemistry", stages: { CT1: { maximum: 20, isOpen: true, score: 10, average: 10, median: 10, studentCount: 1 } } },
    ],
    privateAudit: "must-not-leak",
  };
  const c = fakeClient({ ...world(), rpcResults: { get_my_result_portal: portal } });
  const p = createSupabaseProvider(c);
  const result = await p.getResults();
  const read = c.calls.rpc.find(call => call.name === "get_my_result_portal");
  ok("portal RPC takes no arguments and keeps only known subjects and stages",
    read && Object.keys(read.args || {}).length === 0 && result.subjects.length === 1
      && result.subjects[0].course === "Physics" && result.subjects[0].stages.length === 2
      && result.subjects[0].stages[0].score === 18.5 && result.subjects[0].stages[0].median === 16.75
      && result.subjects[0].total.maximum === 40 && result.subjects[0].total.complete === false);
  ok("portal rows never leak identity or private extras",
    !JSON.stringify(result).includes("must-not-leak") && !("privateAudit" in result)
      && !("user_id" in result.subjects[0].stages[0]));

  await p.saveSubjectMark("CT1", "Physics", "18.5", 20);
  const saved = c.calls.rpc.find(call => call.name === "submit_subject_mark");
  ok("subject save sends exactly assessment, course and numeric score",
    saved?.args.p_assessment === "CT1" && saved.args.p_course === "Physics" && saved.args.p_score === 18.5
      && Object.keys(saved.args).length === 3);
  const beforeInvalid = c.calls.rpc.filter(call => call.name === "submit_subject_mark").length;
  const invalid = await rejects(() => p.saveSubjectMark("CT1", "Physics", "21", 20));
  const wrongSubject = await rejects(() => p.saveSubjectMark("CT1", "Chemistry", 10, 20));
  ok("out-of-range marks and unknown subjects are refused before any RPC",
    invalid instanceof AuthError && wrongSubject instanceof AuthError
      && c.calls.rpc.filter(call => call.name === "submit_subject_mark").length === beforeInvalid);

  const windows = await p.getSubjectWindows();
  ok("subject window rows map to known subjects and camel-case flags",
    windows.length === 2 && windows[0].assessment === "CT1" && windows[0].course === "Physics"
      && windows[0].isOpen === true && windows[1].isOpen === false && !("is_open" in windows[0]));
  await p.setSubjectOpen("CT1", "Physics", true);
  const toggled = c.calls.rpc.find(call => call.name === "set_subject_window");
  ok("subject window toggle sends untouched stage, course and boolean",
    toggled?.args.p_assessment === "CT1" && toggled.args.p_course === "Physics"
      && toggled.args.p_open === true && Object.keys(toggled.args).length === 3);

  const allClient = fakeClient({ ...world(), rpcResults: {
    get_all_assessment_marks: [
      { rollNo: "107126101", name: "must-not-leak", marks: [{ assessment: "CT1", course: "Physics", score: 18.5, user_id: "must-not-leak" }] },
      { rollNo: "107126102", marks: [{ assessment: "CT9", course: "Physics", score: 99 }] },
    ],
  } });
  const all = await createSupabaseProvider(allClient).getAllMarks();
  ok("CR marks table keeps roll numbers and known marks only",
    all.length === 2 && all[0].rollNo === "107126101" && all[0].marks.length === 1
      && all[0].marks[0].score === 18.5 && all[1].marks.length === 0
      && !JSON.stringify(all).includes("must-not-leak") && !("name" in all[0]));

  const closedProvider = createSupabaseProvider(fakeClient({ ...world(), rpcResults: {
    submit_subject_mark: { data: null, error: { code: "42501", message: "subject submissions are closed" } },
  } }));
  const closed = await rejects(() => closedProvider.saveSubjectMark("CT1", "Physics", 10, 20));
  ok("a closed subject save gets friendly wording",
    closed instanceof AuthError && /Physics CT1 submissions are closed/.test(closed.message));
  const forbidden = await rejects(() => createSupabaseProvider(fakeClient({ ...world(), rpcResults: {
    get_all_assessment_marks: { data: null, error: { code: "42501", message: "only an active CR" } },
  } })).getAllMarks());
  ok("a student asking for all marks gets a safe class-rep message",
    forbidden instanceof AuthError && /class rep/.test(forbidden.message) && !/only an active CR/.test(forbidden.message));

  const editClient = fakeClient({ ...world(), rpcResults: { set_student_mark: null } });
  const editor = createSupabaseProvider(editClient);
  await editor.setStudentMark(" 107126101 ", "CT1", "Physics", "18.5", 20);
  const edited = editClient.calls.rpc.find(call => call.name === "set_student_mark");
  ok("CR edit sends only trimmed roll, exam, subject and numeric score",
    edited?.args.p_roll_no === "107126101" && edited.args.p_assessment === "CT1"
      && edited.args.p_course === "Physics" && edited.args.p_score === 18.5
      && Object.keys(edited.args).length === 4);
  await editor.setStudentMark("107126101", "CT1", "Physics", "", 20);
  const cleared = editClient.calls.rpc.filter(call => call.name === "set_student_mark").at(-1);
  ok("a blank score becomes a null clear request", cleared?.args.p_score === null);
  const beforeEdit = editClient.calls.rpc.filter(call => call.name === "set_student_mark").length;
  const badRoll = await rejects(() => editor.setStudentMark("", "CT1", "Physics", 10, 20));
  const badScore = await rejects(() => editor.setStudentMark("107126101", "CT1", "Physics", "21", 20));
  const badSubject = await rejects(() => editor.setStudentMark("107126101", "CT1", "Chemistry", 10, 20));
  ok("invalid roll, score and subject are refused before any edit RPC",
    badRoll instanceof AuthError && badScore instanceof AuthError && badSubject instanceof AuthError
      && editClient.calls.rpc.filter(call => call.name === "set_student_mark").length === beforeEdit);
  const forbiddenEdit = await rejects(() => createSupabaseProvider(fakeClient({ ...world(), rpcResults: {
    set_student_mark: { data: null, error: { code: "42501", message: "only an active CR can edit a student mark" } },
  } })).setStudentMark("107126101", "CT1", "Physics", 10, 20));
  ok("a non-CR edit attempt receives a safe class-rep message",
    forbiddenEdit instanceof AuthError && /class rep/.test(forbiddenEdit.message) && !/only an active CR/.test(forbiddenEdit.message));
}

console.log("browser-only editable demo config and independent subject results");
{
  const storage = new Map();
  const previousStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
    getItem: key => storage.has(key) ? storage.get(key) : null,
    setItem: (key, value) => storage.set(key, String(value)),
    removeItem: key => storage.delete(key),
  } });
  const users = {
    CR0001: { id: "demo-cr", name: "Demo CR", rollNo: "CR0001", role: "cr" },
    DEMO0001: { id: "demo-a", name: "Demo A", rollNo: "DEMO0001", role: "student" },
    DEMO0002: { id: "demo-b", name: "Demo B", rollNo: "DEMO0002", role: "student" },
  };
  storage.set("iceb-auth-users-v2", JSON.stringify(users));
  const as = id => storage.set("iceb-auth-session-v2", JSON.stringify({ userId: id }));
  as("demo-cr");
  const initialWindows = await mockProvider.getAssessmentWindows();
  const initialConfig = await mockProvider.getAssessmentConfig("CT1");
  ok("demo starts CT1 open / CT2 closed and returns all canonical editor rows",
    initialWindows[0].isOpen === true && initialWindows[1].isOpen === false
      && initialConfig.length === 6 && initialConfig.every(row => row.is_active));
  as("demo-a");
  ok("demo students cannot read or mutate CR subject config",
    (await rejects(() => mockProvider.getAssessmentConfig("CT1"))) instanceof AuthError
      && (await rejects(() => mockProvider.updateAssessmentCourses("CT1", [{ course: "Physics", max_score: 20 }]))) instanceof AuthError);

  const originalMarks = Object.fromEntries(ASSESSMENTS.CT1.courses.map(({ course }) => [course, 10]));
  await mockProvider.submitAssessmentMarks("CT1", originalMarks);
  as("demo-b");
  await mockProvider.submitAssessmentMarks("CT1", originalMarks);
  as("demo-cr");
  await mockProvider.updateAssessmentCourses("CT1", [
    { course: "Physics", max_score: 40 },
    { course: "Linear Algebra & Calculus", max_score: 30 },
  ]);
  const deactivated = await mockProvider.getAssessmentConfig("CT1");
  const closedWindows = await mockProvider.getAssessmentWindows();
  ok("demo valid config soft-deactivates unselected rows, preserves old maxima and closes only CT1",
    deactivated.filter(row => row.is_active).length === 2
      && deactivated.find(row => row.course === "Introduction to Computer Programming").max_score === 30
      && deactivated.find(row => row.course === "Introduction to Computer Programming").is_active === false
      && closedWindows[0].isOpen === false && closedWindows[1].isOpen === false);

  as("demo-a");
  const reduced = await mockProvider.getAssessmentResult("CT1");
  const reducedAll = await mockProvider.getAssessmentResult("ALL");
  ok("demo own result and cumulative subjects use active dynamic sets and per-course maxima",
    reduced.requiredCourses === 2 && reduced.maximum === 70 && reduced.submittedCourses === 2 && reduced.total === null && reduced.complete
      && reduced.subjects.length === 2 && reduced.courses.every(row => Object.keys(row).join(",") === "assessment,course,max")
      && reducedAll.requiredCourses === 6 && reducedAll.maximum === 230 && !reducedAll.complete
      && reducedAll.subjects.every(row => row.assessment === "ALL"));
  const rawAfterDeactivation = JSON.parse(storage.get("iceb-assessment-marks-v1"));
  ok("demo retains every raw previous subject across soft deactivation and independent cohorts",
    Object.keys(rawAfterDeactivation["demo-a"].CT1).length === 6
      && reduced.subjects.find(row => row.course === "Physics").studentCount === 2);

  as("demo-cr");
  await mockProvider.setAssessmentOpen("CT1", true);
  as("demo-a");
  await mockProvider.submitAssessmentMarks("CT1", { Physics: 35, "Linear Algebra & Calculus": 20 });
  const rawAfterReplacement = JSON.parse(storage.get("iceb-assessment-marks-v1"));
  ok("demo active-only replacement upserts marks without deleting inactive raw subjects",
    rawAfterReplacement["demo-a"].CT1.Physics === 35
      && rawAfterReplacement["demo-a"].CT1["Introduction to Computer Programming"] === 10
      && Object.keys(rawAfterReplacement["demo-a"].CT1).length === 6);

  as("demo-cr");
  const reactivatePayload = deactivated.map(row => ({ course: row.course, max_score: row.max_score }));
  await mockProvider.updateAssessmentCourses("CT1", reactivatePayload);
  as("demo-a");
  const restored = await mockProvider.getAssessmentResult("CT1");
  as("demo-b");
  const other = await mockProvider.getAssessmentResult("CT1");
  const restoredPhysics = restored.subjects.find(row => row.course === "Physics");
  const otherPhysics = other.subjects.find(row => row.course === "Physics");
  ok("demo reactivation restores raw rows under current maxima with independent subject ranks",
    restored.requiredCourses === 6 && restored.maximum === 190 && restored.total === null && restored.complete
      && restored.marks.length === 6 && other.subjects.length === 6
      && restoredPhysics.score === 35 && restoredPhysics.rank === 1 && otherPhysics.score === 10 && otherPhysics.rank === 2
      && restoredPhysics.studentCount === 2 && restoredPhysics.maximum === 40);
  ok("demo reactivation preserves private per-subject ties without an overall rank",
    restored.subjects.filter(row => ["Basics of Civil Engineering", "Basics of Mechanical Engineering", "Introduction to Computer Programming"].includes(row.course))
      .every(row => row.rank === 1 && row.tiedWithYou === 2 && row.othersWithScore === 1)
      && restored.rank === null && other.rank === null);

  if (previousStorage) Object.defineProperty(globalThis, "localStorage", previousStorage);
  else delete globalThis.localStorage;
}

console.log("browser-only subject-wise result portal");
{
  const storage = new Map();
  const previousStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
    getItem: key => storage.has(key) ? storage.get(key) : null,
    setItem: (key, value) => storage.set(key, String(value)),
    removeItem: key => storage.delete(key),
  } });
  const users = {
    CR0001: { id: "portal-cr", name: "Demo CR", rollNo: "CR0001", role: "cr" },
    PDEMO1: { id: "portal-a", name: "Portal A", rollNo: "PDEMO1", role: "student" },
    PDEMO2: { id: "portal-b", name: "Portal B", rollNo: "PDEMO2", role: "student" },
    PDEMO3: { id: "portal-c", name: "Portal C", rollNo: "PDEMO3", role: "student" },
  };
  storage.set("iceb-auth-users-v2", JSON.stringify(users));
  const as = id => storage.set("iceb-auth-session-v2", JSON.stringify({ userId: id }));

  as("portal-a");
  await mockProvider.saveSubjectMark("CT1", "Physics", 10, 20);
  as("portal-b");
  await mockProvider.saveSubjectMark("CT1", "Physics", "20", 20);
  as("portal-c");
  await mockProvider.saveSubjectMark("CT1", "Physics", 15, 20);

  as("portal-a");
  const portal = await mockProvider.getResults();
  const physics = portal.subjects.find(subject => subject.course === "Physics");
  ok("demo portal computes live subject average, median and submission count",
    portal.subjects.length === 6 && physics.stages.length === 2
      && physics.stages[0].score === 10 && physics.stages[0].average === 15
      && physics.stages[0].median === 15 && physics.stages[0].studentCount === 3
      && physics.stages[1].isOpen === false && physics.stages[1].studentCount === 0);
  ok("demo portal keeps the subject total incomplete until both stages exist",
    physics.total.score === 10 && physics.total.maximum === 40 && physics.total.complete === false
      && physics.total.studentCount === 0 && physics.total.median === null);

  as("portal-cr");
  const allMarks = await mockProvider.getAllMarks();
  const firstStudent = allMarks.find(student => student.rollNo === "PDEMO1");
  ok("demo CR marks table lists active students by roll number and their saved marks",
    allMarks.length === 4 && firstStudent.marks.length === 1
      && firstStudent.marks[0].course === "Physics" && firstStudent.marks[0].score === 10);

  as("portal-a");
  const studentAll = await rejects(() => mockProvider.getAllMarks());
  const studentToggle = await rejects(() => mockProvider.setSubjectOpen("CT1", "Physics", false));
  ok("demo students cannot read every mark or change a subject window",
    studentAll instanceof AuthError && studentToggle instanceof AuthError);

  as("portal-cr");
  const windows = await mockProvider.getSubjectWindows();
  await mockProvider.setSubjectOpen("CT1", "Physics", false);
  const afterClose = await mockProvider.getSubjectWindows();
  as("portal-b");
  const closedSave = await rejects(() => mockProvider.saveSubjectMark("CT1", "Physics", 11, 20));
  ok("demo CR can close one subject window and students then cannot save it",
    windows.length === 12 && windows.find(row => row.assessment === "CT1" && row.course === "Physics").isOpen === true
      && afterClose.find(row => row.assessment === "CT1" && row.course === "Physics").isOpen === false
      && closedSave instanceof AuthError && /submissions are closed/.test(closedSave.message));

  as("portal-a");
  const studentEdit = await rejects(() => mockProvider.setStudentMark("PDEMO2", "CT1", "Physics", 10, 20));
  as("portal-cr");
  await mockProvider.setStudentMark("PDEMO2", "CT1", "Physics", 12, 20);
  as("portal-b");
  const afterEdit = await mockProvider.getResults();
  const editedPhysics = afterEdit.subjects.find(subject => subject.course === "Physics");
  ok("demo CR can edit a student mark even after that subject window closed",
    studentEdit instanceof AuthError && editedPhysics.stages[0].score === 12
      && editedPhysics.stages[0].studentCount === 3 && editedPhysics.stages[0].average === 12.33
      && editedPhysics.stages[0].median === 12);

  as("portal-cr");
  const badDemoEdit = await rejects(() => mockProvider.setStudentMark("PDEMO2", "CT1", "Physics", 21, 20));
  const unknownDemoEdit = await rejects(() => mockProvider.setStudentMark("NOBODY999", "CT1", "Physics", 10, 20));
  await mockProvider.setStudentMark("PDEMO2", "CT1", "Physics", "", 20);
  as("portal-b");
  const afterClear = await mockProvider.getResults();
  const clearedPhysics = afterClear.subjects.find(subject => subject.course === "Physics");
  ok("demo invalid edits are refused and a blank clears only that student mark",
    badDemoEdit instanceof AuthError && unknownDemoEdit instanceof AuthError
      && clearedPhysics.stages[0].score === null && clearedPhysics.stages[0].studentCount === 2
      && clearedPhysics.stages[0].median === 12.5);

  if (previousStorage) Object.defineProperty(globalThis, "localStorage", previousStorage);
  else delete globalThis.localStorage;
}

console.log("browser-only content publishing");
{
  const storage = new Map();
  const previousStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
    getItem: key => storage.has(key) ? storage.get(key) : null,
    setItem: (key, value) => storage.set(key, String(value)),
    removeItem: key => storage.delete(key),
  } });
  storage.set("iceb-auth-users-v2", JSON.stringify({
    CR0001: { id: "content-cr", name: "CR", rollNo: "CR0001", role: "cr" },
    CDEMO1: { id: "content-s", name: "Student", rollNo: "CDEMO1", role: "student" },
  }));
  const as = id => storage.set("iceb-auth-session-v2", JSON.stringify({ userId: id }));

  as("content-cr");
  await mockProvider.addContentItem("announcement", { title: "Hello", body: "Body", date: "2026-12-12", tag: "academic", pinned: false });
  const noteId = await mockProvider.addContentItem("note", { semester: "Semester 1", subject: "Physics", title: "Unit 1", type: "pyq", url: "https://example.com/a.pdf" });
  await mockProvider.addContentItem("link", { name: "MIS", group: "Academics", url: "https://misreg.nitt.edu/" });
  await mockProvider.setWeeklyTimetable({ Monday: [{ course: "Physics", start: "09:20", end: "10:10" }], Tuesday: [], Wednesday: [], Thursday: [], Friday: [], Saturday: [], Sunday: [] });
  const published = await mockProvider.getContent();
  ok("demo CR publishes announcements, notes, links and a timetable",
    published.initialized === true && published.announcements.length === 1 && published.notes.length === 1
      && published.links.length === 1 && published.timetable.Monday[0].course === "Physics");

  as("content-s");
  const studentAdd = await rejects(() => mockProvider.addContentItem("link", { name: "x", group: "g", url: "https://example.com" }));
  const studentDelete = await rejects(() => mockProvider.deleteContentItem("note", noteId));
  const studentTimetable = await rejects(() => mockProvider.setWeeklyTimetable({ Monday: [], Tuesday: [], Wednesday: [], Thursday: [], Friday: [], Saturday: [], Sunday: [] }));
  const studentRead = await mockProvider.getContent();
  ok("demo students can read content but cannot publish, delete or change the timetable",
    studentAdd instanceof AuthError && studentDelete instanceof AuthError && studentTimetable instanceof AuthError
      && studentRead.notes.length === 1);

  as("content-cr");
  await mockProvider.deleteContentItem("note", noteId);
  const afterDelete = await mockProvider.getContent();
  const upload = await rejects(() => mockProvider.uploadContentFile({ name: "a.pdf", size: 10, type: "application/pdf" }, "notes"));
  ok("demo delete removes only the selected item and file uploads ask for the live backend",
    afterDelete.notes.length === 0 && afterDelete.announcements.length === 1
      && upload instanceof AuthError && /live Supabase backend/.test(upload.message));

  if (previousStorage) Object.defineProperty(globalThis, "localStorage", previousStorage);
  else delete globalThis.localStorage;
}

console.log("demo subject cohorts, ceil grades, ties and cumulative independence");
{
  const storage = new Map();
  const previousStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
    getItem: key => storage.has(key) ? storage.get(key) : null,
    setItem: (key, value) => storage.set(key, String(value)),
    removeItem: key => storage.delete(key),
  } });
  const users = {};
  const ids = Array.from({ length: 11 }, (_, index) => `demo-${String(index + 1).padStart(2, "0")}`);
  ids.forEach((id, index) => { users[`DEMO${String(index + 1).padStart(4, "0")}`] = { id, name: `Demo ${index + 1}`, rollNo: `DEMO${String(index + 1).padStart(4, "0")}`, role: "student" }; });
  users["107125028"] = { id: "excluded-roll", name: "Excluded", rollNo: "107125028", role: "student" };
  users.DEMO0012 = { id: "inactive", name: "Inactive", rollNo: "DEMO0012", role: "student", isActive: false };
  const marks = Object.fromEntries(Object.values(users).map(user => [user.id, { CT1: {}, CT2: {} }]));
  const ct2Physics = [18, 16, 20, 12, 14, 10, 8, 6, 4, 2];
  ids.forEach((id, index) => {
    marks[id].CT1["Linear Algebra & Calculus"] = 20 - index;
    marks[id].CT2["Linear Algebra & Calculus"] = 17 - index;
    if (index < 10) marks[id].CT1.Physics = [20, 20, 19, 18, 18, 17, 16, 15, 14, 13][index];
    marks[id].CT2.Physics = index < 10 ? ct2Physics[index] : 20;
    if (index < 3) {
      marks[id].CT2["Energy and Environmental Engineering"] = [40, 50, 30][index];
      marks[id].CT1["Energy and Environmental Engineering"] = [40, 50, 30][index];
    }
  });
  for (const id of ["excluded-roll", "inactive"]) {
    for (const assessment of ["CT1", "CT2"]) {
      for (const { course } of ASSESSMENTS[assessment].courses) marks[id][assessment][course] = 1000;
    }
  }
  storage.set("iceb-auth-users-v2", JSON.stringify(users));
  storage.set("iceb-assessment-marks-v1", JSON.stringify(marks));
  const as = id => storage.set("iceb-auth-session-v2", JSON.stringify({ userId: id }));
  const ownSubject = (result, course) => result.subjects.find(item => item.course === course);

  const ct1 = [];
  for (const id of ids) {
    as(id);
    const result = await mockProvider.getAssessmentResult("CT1");
    ct1.push({
      linear: ownSubject(result, "Linear Algebra & Calculus"),
      physics: ownSubject(result, "Physics"),
      result,
    });
  }
  ok("demo ceil S/A/B/C boundaries are subject-local ranks 2, 4 and 7 for eleven students",
    ct1.map(row => `${row.linear.rank}:${row.linear.grade}`).join(",") === "1:S,2:S,3:A,4:A,5:B,6:B,7:B,8:C,9:C,10:C,11:C");
  ok("demo competition ranks retain gaps and boundary ties receive the higher Physics grade",
    ct1.map(row => `${row.physics.rank}:${row.physics.grade}`).join(",") === "1:S,1:S,3:A,4:B,4:B,6:B,7:C,8:C,9:C,10:C,null:null");
  ok("demo subject tie counts include self, exclude self from others and compute exact class averages",
    ct1[0].physics.tiedWithYou === 2 && ct1[0].physics.othersWithScore === 1
      && ct1[2].physics.tiedWithYou === 1 && ct1[2].physics.othersWithScore === 0
      && ct1[0].physics.studentCount === 10 && ct1[0].physics.classAverage === 17
      && ct1[0].linear.studentCount === 11 && ct1[0].linear.classAverage === 15);
  ok("demo failure to submit Physics does not block Linear and does not create fake zero/rank/grade",
    ct1[10].physics.score === null && ct1[10].physics.percentage === null && ct1[10].physics.rank === null
      && ct1[10].physics.tiedWithYou === null && ct1[10].physics.othersWithScore === null && ct1[10].physics.grade === null
      && ct1[10].linear.score === 10 && ct1[10].linear.rank === 11 && ct1[10].linear.grade === "C");
  ok("demo excludes inactive and discontinued-roll rows even when their scores would lead every course",
    ct1[0].linear.studentCount === 11 && ct1[0].linear.classAverage === 15
      && ct1[0].physics.studentCount === 10 && !JSON.stringify(ct1[0].result).includes("excluded-roll")
      && !JSON.stringify(ct1[0].result).includes("107125028"));

  as(ids[10]);
  const lastCT2 = await mockProvider.getAssessmentResult("CT2");
  const lastCT2Physics = ownSubject(lastCT2, "Physics");
  const lastAll = await mockProvider.getAssessmentResult("ALL");
  const lastAllPhysics = ownSubject(lastAll, "Physics");
  const lastAllLinear = ownSubject(lastAll, "Linear Algebra & Calculus");
  ok("CT2 can rank a caller with no CT1 mark while ALL leaves only that incomplete subject unrecorded",
    lastCT2Physics.score === 20 && lastCT2Physics.rank === 1 && lastCT2Physics.tiedWithYou === 2
      && lastCT2Physics.othersWithScore === 1 && lastCT2Physics.studentCount === 11 && lastCT2Physics.classAverage === 11.82
      && lastAllPhysics.score === null && lastAllPhysics.rank === null && lastAllPhysics.grade === null
      && lastAllPhysics.studentCount === 10 && lastAllPhysics.classAverage === 28
      && lastAllLinear.score === 17 && lastAllLinear.maximum === 40 && lastAllLinear.percentage === 42.5
      && lastAllLinear.rank === 11 && lastAllLinear.classAverage === 27 && lastAllLinear.grade === "C");

  as(ids[0]);
  const firstCT2 = await mockProvider.getAssessmentResult("CT2");
  const firstAll = await mockProvider.getAssessmentResult("ALL");
  const cumulativePhysics = ownSubject(firstAll, "Physics");
  ok("ALL sums CT1+CT2 within Physics only and ranks the ten complete same-course pairs",
    cumulativePhysics.assessment === "ALL" && cumulativePhysics.score === 38 && cumulativePhysics.maximum === 40
      && cumulativePhysics.percentage === 95 && cumulativePhysics.studentCount === 10
      && cumulativePhysics.classAverage === 28 && cumulativePhysics.rank === 2 && cumulativePhysics.grade === "A"
      && cumulativePhysics.tiedWithYou === 1 && cumulativePhysics.othersWithScore === 0);
  const allEnergy = ownSubject(firstAll, "Energy and Environmental Engineering");
  const ct2Energy = ownSubject(firstCT2, "Energy and Environmental Engineering");
  ok("Energy cumulative total adds only its own CT1+CT2 marks",
    allEnergy.score === 80 && allEnergy.maximum === 100 && allEnergy.percentage === 80
      && ct2Energy.score === 40 && ct2Energy.maximum === 50);
  ok("Energy cumulative class uses three complete same-subject pairs",
    allEnergy.studentCount === 3 && allEnergy.classAverage === 80
      && allEnergy.rank === 2 && allEnergy.grade === "B");
  ok("demo responses derive only own stage prefill marks and expose no other-user marks or identity rows",
    firstCT2.marks.length === 3 && firstCT2.marks.every(mark => Object.keys(mark).join(",") === "course,score")
      && firstAll.marks.length === 0 && firstAll.total === null && firstAll.rank === null
      && firstAll.subjects.every(subject => Object.keys(subject).length === 11));

  marks[ids[0]].CT1["Linear Algebra & Calculus"] = 0.1;
  marks[ids[0]].CT2["Linear Algebra & Calculus"] = 0.2;
  marks[ids[1]].CT1["Linear Algebra & Calculus"] = 0.3;
  marks[ids[1]].CT2["Linear Algebra & Calculus"] = 0;
  storage.set("iceb-assessment-marks-v1", JSON.stringify(marks));
  as(ids[0]);
  const decimalFirst = ownSubject(await mockProvider.getAssessmentResult("ALL"), "Linear Algebra & Calculus");
  as(ids[1]);
  const decimalSecond = ownSubject(await mockProvider.getAssessmentResult("ALL"), "Linear Algebra & Calculus");
  ok("binary floating point artefacts cannot split exact cumulative decimal ties",
    decimalFirst.score === 0.3 && decimalSecond.score === 0.3 && decimalFirst.rank === decimalSecond.rank
      && decimalFirst.tiedWithYou === 2 && decimalFirst.othersWithScore === 1
      && decimalSecond.tiedWithYou === 2 && decimalSecond.othersWithScore === 1);

  if (previousStorage) Object.defineProperty(globalThis, "localStorage", previousStorage);
  else delete globalThis.localStorage;
}

console.log("browser-only personal club pins");
{
  const storage = new Map();
  const previousStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
    getItem: key => storage.has(key) ? storage.get(key) : null,
    setItem: (key, value) => storage.set(key, String(value)),
    removeItem: key => storage.delete(key),
  } });
  storage.set("iceb-auth-users-v2", JSON.stringify({
    DEMOA: { id: "pin-a", name: "Demo A", rollNo: "DEMOA", role: "student" },
    DEMOB: { id: "pin-b", name: "Demo B", rollNo: "DEMOB", role: "student" },
    INACTIVE: { id: "pin-off", name: "Inactive", rollNo: "INACTIVE", role: "student", isActive: false },
  }));
  const as = id => storage.set("iceb-auth-session-v2", JSON.stringify({ userId: id }));
  as("pin-a");
  const empty = await mockProvider.getClubPins();
  const first = await mockProvider.toggleClubPin("  enrich  ");
  ok("demo pins start empty and use the same trimmed toggle response as the live provider",
    empty.length === 0 && first.clubId === "enrich" && first.pinned === true);
  const storedA = JSON.parse(storage.get("iceb-club-pins-v1:pin-a"));
  ok("demo storage contains only the current account's sorted string pin set",
    JSON.stringify(storedA) === JSON.stringify(["enrich"]) && !JSON.stringify(storedA).includes("pin-a") && !storage.has("iceb-club-pins-v1:pin-b"));
  as("pin-b");
  const otherInitially = await mockProvider.getClubPins();
  const other = await mockProvider.toggleClubPin("enrich");
  ok("another demo account cannot read the first set and can independently pin the same club",
    otherInitially.length === 0 && other.pinned === true && JSON.stringify(await mockProvider.getClubPins()) === JSON.stringify(["enrich"]));
  as("pin-a");
  const repeated = await mockProvider.toggleClubPin("enrich");
  ok("repeated demo toggle unpins only the caller without changing another account",
    repeated.pinned === false && (await mockProvider.getClubPins()).length === 0
      && JSON.parse(storage.get("iceb-club-pins-v1:pin-b"))[0] === "enrich");
  as("pin-off");
  const forbidden = await rejects(() => mockProvider.getClubPins());
  ok("inactive demo accounts cannot read or mutate pins under activeParticipant",
    forbidden instanceof AuthError && forbidden.code === CODES.INVALID
      && (await rejects(() => mockProvider.toggleClubPin("enrich"))) instanceof AuthError);

  if (previousStorage) Object.defineProperty(globalThis, "localStorage", previousStorage);
  else delete globalThis.localStorage;
}

console.log("closed doors");
{
  const p = createSupabaseProvider(fakeClient(world()));
  ok("self sign-up is refused", (await rejects(() => p.signUp({}))).code === CODES.INVALID);
  ok("email password reset is refused (CR does resets)", (await rejects(() => p.requestPasswordReset({}))).code === CODES.INVALID);
}

console.log("official club profile enrichment");
{
  const dataDir = join(src, "..", "..", "data");
  const profileCode = readFileSync(join(dataDir, "club-profiles.js"), "utf8");
  writeFileSync(join(tmp, "club-profiles.js"), profileCode);
  const { CLUB_PROFILE_REVIEW_DATE, CLUB_PROFILES } = await import(pathToFileURL(join(tmp, "club-profiles.js")).href);
  const ids = CLUBS.map(club => club.id);
  const profileIds = Object.keys(CLUB_PROFILES);
  const declaredProfileIds = Array.from(
    profileCode.matchAll(/^ {2}(?:"([^"]+)"|([a-z][a-z0-9-]*)): \{$/gm),
    match => match[1] ?? match[2],
  );
  const entries = Object.entries(CLUB_PROFILES);
  const withStatus = status => entries.filter(([, profile]) => profile.sourceStatus === status).map(([id]) => id);
  const nullDescriptionIds = entries.filter(([, profile]) => profile.description === null).map(([id]) => id).sort();
  const advisorPdf = "https://www.nitt.edu/home/students/clubsnassocs/Faculty_Advisors_Clubs_2025-27.pdf";
  const hasLink = (id, url) => CLUB_PROFILES[id].links.some(link => link.url === url);
  const serialized = JSON.stringify(CLUB_PROFILES);
  const advisorText = readFileSync(join(src, "..", "..", "..", "media", "club-research", "sources", "Faculty_Advisors_Clubs_2025-27.txt"), "utf8");
  const deltaSourceLine = advisorText.split(/\r?\n/).find(line => line.includes("Delta force"));
  const apekshaaSourceLine = advisorText.split(/\r?\n/).find(line => line.includes("Apekshaa"));

  ok("all 35 profile entries are unique actual JS keys for exactly the canonical club ids",
    declaredProfileIds.length === 35 && new Set(declaredProfileIds).size === 35
      && profileIds.length === 35 && ids.every(id => Object.hasOwn(CLUB_PROFILES, id))
      && profileIds.every(id => ids.includes(id)));
  ok("every profile has the public content shape, a nonempty summary and grounded string tags",
    entries.every(([, profile]) => Object.keys(profile).sort().join(",") === "description,links,sourceStatus,summary,tags"
      && typeof profile.summary === "string" && profile.summary.trim().length > 0
      && (profile.description === null || (typeof profile.description === "string" && profile.description.trim().length > 0))
      && Array.isArray(profile.tags) && profile.tags.every(tag => typeof tag === "string" && tag.trim() === tag && tag.length > 0)
      && new Set(profile.tags).size === profile.tags.length
      && (profile.sourceStatus === "listing" ? profile.tags.length === 0 : profile.tags.length >= 3 && profile.tags.length <= 5)));
  ok("source statuses are allowed with one EVER history profile, 31 current profiles and three listings",
    entries.every(([, profile]) => ["profile", "history", "listing"].includes(profile.sourceStatus))
      && JSON.stringify(withStatus("history")) === JSON.stringify(["ever"])
      && withStatus("profile").length === 31
      && JSON.stringify(withStatus("listing").sort()) === JSON.stringify(["enrich", "leap", "surge-nitt"]));
  ok("descriptions are null for exactly Enrich, Leap and Surge NITT and nowhere else",
    JSON.stringify(nullDescriptionIds) === JSON.stringify(["enrich", "leap", "surge-nitt"])
      && ["enrich", "leap", "surge-nitt"].every(id => CLUB_PROFILES[id].summary === "An officially listed social club at NITT."));
  ok("every club has nonempty, labelled HTTPS links and listing-only clubs link only the advisor PDF",
    entries.every(([, profile]) => Array.isArray(profile.links) && profile.links.length > 0
      && profile.links.every(link => Object.keys(link).sort().join(",") === "label,url"
        && typeof link.label === "string" && link.label.trim() === link.label && link.label.length > 0
        && typeof link.url === "string" && link.url.startsWith("https://")))
      && ["enrich", "leap", "surge-nitt"].every(id => CLUB_PROFILES[id].links.length === 1
        && CLUB_PROFILES[id].links[0].url === advisorPdf));
  ok("representative clubs retain their exact primary NITT source identities",
    hasLink("delta-force", "https://www.nitt.edu/home/students/clubsnassocs/techclubs/delta/")
      && hasLink("research-scholars-forum", "https://www.nitt.edu/home/students/clubsnassocs/techclubs/rsc/")
      && hasLink("pixel-bug", "https://www.nitt.edu/home/students/clubsnassocs/culturalsocieties/cultclub/media/")
      && hasLink("feeds", "https://www.nitt.edu/home/students/clubsnassocs/publications/feeds/"));
  ok("EVER links both dated council reports and Omega explicitly labels its secondary club source",
    hasLink("ever", "https://www.nitt.edu/home/students/clubsnassocs/techclubs/Technical%20Term%20Report%202022-2023.pdf")
      && hasLink("ever", "https://www.nitt.edu/home/students/clubsnassocs/techclubs/Term%20Report%202023-2024_compressed.pdf")
      && hasLink("omega-science-and-spirituality", "https://www.nitt.edu/home/students/clubsnassocs/social/lifestyle/")
      && CLUB_PROFILES["omega-science-and-spirituality"].links.some(link => link.url === "https://ossweb.wordpress.com/about/"
        && /secondary/i.test(link.label)));
  ok("profile links exclude the banned Feeds domain and insecure HTTP URLs",
    !serialized.toLowerCase().includes("feedsnitt.com") && !/\bhttp:\/\//i.test(serialized));
  ok("profile data contains no private account fields, email addresses or phone numbers",
    !/\"?(?:email|password|access_token|refresh_token|user_id|roll_no|rollNo|userId)\"?\s*:/i.test(serialized)
      && !/@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.test(serialized) && !/\b\d{10}\b/.test(serialized));
  ok("advisor source metadata names the canonical PDF and official review date",
    CLUB_SOURCE.url === advisorPdf && CLUB_SOURCE.checkedOn === "5 December 2026"
      && CLUB_PROFILE_REVIEW_DATE === "5 December 2026");
  ok("Delta Force phone matches the extracted authoritative advisor PDF",
    deltaSourceLine?.includes("9940839665") && clubById("delta-force").advisors[0].phone === "9940839665");
  ok("Apekshaa advisor punctuation matches the extracted authoritative advisor PDF",
    apekshaaSourceLine?.includes("Dr. Josephine.R.L") && clubById("apekshaa").advisors[0].name === "Dr. Josephine.R.L");
}

console.log("campus-life categories and achievements");
{
  const dataDir = join(src, "..", "..", "data");
  writeFileSync(join(tmp, "announcements.js"), readFileSync(join(dataDir, "announcements.js"), "utf8"));
  const { ANNOUNCEMENT_TAGS, CAMPUS_GROUPS } = await import(pathToFileURL(join(tmp, "announcements.js")).href);
  const groupIds = CAMPUS_GROUPS.map(group => group.tag);
  const editorIds = ANNOUNCEMENT_TAGS.map(type => type.value);
  const componentPath = join(src, "..", "..", "components");
  const boardCode = readFileSync(join(componentPath, "ClubSportsPanel.jsx"), "utf8");
  const cardCode = readFileSync(join(componentPath, "Announcements.jsx"), "utf8");
  const sheetCode = readFileSync(join(src, "..", "content.js"), "utf8");
  const formCode = readFileSync(join(src, "..", "..", "..", "..", "ice-b-admin-next", "src", "components", "admin", "AnnouncementForm.jsx"), "utf8");
  const routeCode = readFileSync(join(src, "..", "..", "..", "..", "ice-b-admin-next", "src", "app", "api", "announcement", "route.js"), "utf8");
  const stateCode = readFileSync(join(src, "..", "..", "..", "..", "ice-b-admin-next", "src", "app", "api", "state", "route.js"), "utf8");
  ok("admin state imports SITE for its Git availability check and exposes all shared categories",
    stateCode.includes("SITE, fs, path") && stateCode.includes('path.join(SITE, ".git")')
      && stateCode.includes("announcementTags: d.ANNOUNCEMENT_TAGS"));
  ok("campus-life has exactly the five independent requested categories",
    JSON.stringify(groupIds) === JSON.stringify(["clubs", "sports", "fests", "cultural-events", "hackathon"])
      && CAMPUS_GROUPS.every(group => group.title && group.empty && group.color));
  ok("old and new announcement types are unique and every campus category is assignable",
    new Set(editorIds).size === editorIds.length && new Set(groupIds).size === 5
      && groupIds.every(tag => editorIds.includes(tag))
      && ["academic", "class", "events", "scholarships"].every(tag => editorIds.includes(tag)));
  ok("each campus post gets a visible Achievements section with an honest blank fallback",
    boardCode.includes("CAMPUS_GROUPS.map") && boardCode.includes("a.achievements")
      && cardCode.includes("CAMPUS_TAGS.has(a.tag)") && cardCode.includes("No achievements posted yet."));
  ok("the editor offers shared types, stores achievements and imports the canonical categories",
    formCode.includes("st?.announcementTags") && formCode.includes('name="achievements"')
      && routeCode.includes("base.ANNOUNCEMENT_TAGS.some") && routeCode.includes("achievements: clean(j.achievements)"));
  ok("optional spreadsheet achievements remain public text alongside associated clubs and event metadata",
    sheetCode.includes("r.achievements ? { achievements: r.achievements }")
      && sheetCode.includes("r.clubid || r.club_id") && sheetCode.includes("eventDate: isoDate(r.eventdate)"));
}

rmSync(tmp, { recursive: true, force: true });
console.log(`\n${fail ? "PROVIDER TESTS FAILED" : "PROVIDER TESTS PASSED"}  (${pass} passed, ${fail} failed)`);
process.exit(fail ? 1 : 0);
