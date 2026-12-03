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
for (const f of ["errors.js", "validate.js", "config.js", "supabaseProvider.js"]) {
  let code = readFileSync(join(src, f), "utf8").replace(/from "(\.\/[a-zA-Z]+)"/g, 'from "$1.js"');
  if (f === "supabaseProvider.js") code = code.replace('from "../extraClasses"', 'from "./extraClasses.js"');
  writeFileSync(join(tmp, f), code);
}
writeFileSync(join(tmp, "extraClasses.js"), readFileSync(join(src, "..", "extraClasses.js"), "utf8").replace('from "./auth/config"', 'from "./config.js"'));
const { createSupabaseProvider, emailFor } = await import(pathToFileURL(join(tmp, "supabaseProvider.js")).href);
const { AuthError, CODES } = await import(pathToFileURL(join(tmp, "errors.js")).href);

let pass = 0, fail = 0;
const ok = (name, cond, extra = "") => { if (cond) { pass++; console.log("  PASS ", name); } else { fail++; console.log("  FAIL ", name, extra); } };
const rejects = async (fn) => { try { await fn(); return null; } catch (e) { return e; } };

/* ---- a fake Supabase client ---- */
function fakeClient({ accounts = {}, profiles = {}, failWith = null, rpcResults = {} } = {}) {
  const calls = { signIn: [], update: [], signOut: 0, rpc: [] };
  let session = null;
  const listeners = [];
  const client = {
    calls,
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
        select: () => ({ eq: (_c, id) => ({ maybeSingle: async () => ({ data: profiles[id] ?? null, error: null }) }) }),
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
const world = () => ({
  accounts: { "pilot0001@iceb.local": { id: "u1", password: "Temp-1234" }, "pilot0002@iceb.local": { id: "u2", password: "Temp-5678" } },
  profiles: {
    u1: { roll_no: "PILOT0001", display_name: null, must_change_password: true, created_at: "2026-10-12T00:00:00Z" },
    u2: { roll_no: "PILOT0002", display_name: "Ravi", must_change_password: false, created_at: "2026-10-12T00:00:00Z" },
  },
});

console.log("emailFor");
ok("roll number becomes lowercase iceb.local email", emailFor(" pilot0001 ") === "pilot0001@iceb.local");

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

console.log("closed doors");
{
  const p = createSupabaseProvider(fakeClient(world()));
  ok("self sign-up is refused", (await rejects(() => p.signUp({}))).code === CODES.INVALID);
  ok("email password reset is refused (CR does resets)", (await rejects(() => p.requestPasswordReset({}))).code === CODES.INVALID);
}

rmSync(tmp, { recursive: true, force: true });
console.log(`\n${fail ? "PROVIDER TESTS FAILED" : "PROVIDER TESTS PASSED"}  (${pass} passed, ${fail} failed)`);
process.exit(fail ? 1 : 0);
