/* REAL AUTH PROVIDER: Supabase (login + database). Switched on automatically when the two public settings exist
   (see provider.js and lib/auth/config.js). Implements the provider contract in docs/AUTH.md, same as mockProvider.js.

   How "username = roll number" works: Supabase Auth wants an email, so a student's account email is
   "<roll number in lowercase>@iceb.local" (not a real mailbox; nothing is ever emailed). The website builds that address
   from the roll number typed in the login form. The CR's script (backend/scripts/create-students.mjs) creates accounts the same way.

   `createSupabaseProvider(client)` takes the Supabase client as an argument so it can be tested with a fake one
   (backend/scripts/test-provider.mjs). The real client is made in supabaseClient.js. */
import { AuthError, CODES } from "./errors";
import { normRoll, validateChangePassword, validateLogIn } from "./validate";
import { normalizeCancellation, normalizeExtraClass, validateCancellation, validateExtraClass } from "../extraClasses";
import { isAssessmentResult, isAssessmentStage, isResultCourse, normalizeAllMarks, normalizeAssessmentConfig, normalizeAssessmentResult, normalizeResultPortal, normalizeSubjectWindows, validateAssessmentCourseSelection, validateAssessmentMarks, validateSubjectMark } from "../assessment";

export const emailFor = roll => `${normRoll(roll).toLowerCase()}@iceb.local`;

const firstError = errs => { const [field, message] = Object.entries(errs)[0]; return new AuthError(CODES.INVALID, message, field); };

/* turn any Supabase error into our own AuthError, so the screens never see Supabase's wording */
function mapError(err, fallback = "Something went wrong. Please try again.") {
  if (err instanceof AuthError) return err;
  const code = err?.code || err?.error_code || "";
  const msg = (err?.message || "").toLowerCase();
  if (code === "invalid_credentials" || msg.includes("invalid login credentials")) return new AuthError(CODES.BAD_CREDENTIALS, "Roll number or password is incorrect.");
  if (code === "over_request_rate_limit" || err?.status === 429) return new AuthError(CODES.UNAVAILABLE, "Too many attempts. Wait a few minutes and try again.");
  if (code === "weak_password") return new AuthError(CODES.INVALID, "That password is too weak. Use a longer one with letters and numbers.", "next");
  if (code === "same_password") return new AuthError(CODES.INVALID, "Choose a different password from the current one.", "next");
  if (err?.name === "AuthRetryableFetchError" || msg.includes("failed to fetch") || msg.includes("network")) return new AuthError(CODES.UNAVAILABLE, "Cannot reach the server. Check your internet and try again.");
  return new AuthError(CODES.UNAVAILABLE, fallback);
}

export function createSupabaseProvider(client) {
  /* The student's profile row (database rules let a student read only their own). Roll number, optional nickname, forced-change flag. */
  async function loadUser(authUser) {
    const { data, error } = await client.from("profiles").select("roll_no, display_name, role, must_change_password, created_at, is_active").eq("id", authUser.id).maybeSingle();
    if (error) throw mapError(error);
    if (!data) return null;                         // logged in but no profile: not one of our students
    if (data.is_active === false) {
      throw new AuthError(CODES.UNAVAILABLE, "This account has been disabled by the class rep.");
    }
    return {
      id: authUser.id,
      name: data.display_name || data.roll_no,      // no real names are stored online: nickname if the student set one, else the roll number
      rollNo: data.roll_no,
      email: "",
      role: data.role || "student",
      createdAt: data.created_at,
      mustChangePassword: !!data.must_change_password,
    };
  }

  async function getSession() {
    const { data, error } = await client.auth.getSession();
    if (error || !data?.session) return null;
    try {
      const user = await loadUser(data.session.user);
      if (!user) await client.auth.signOut();
      return user;
    } catch {
      await client.auth.signOut().catch(() => {});
      return null;
    }
  }

  async function signIn(input) {
    const errs = validateLogIn(input);
    if (Object.keys(errs).length) throw firstError(errs);
    const { data, error } = await client.auth.signInWithPassword({ email: emailFor(input.rollNo), password: input.password });
    if (error) throw mapError(error);
    let user;
    try {
      user = await loadUser(data.user);
    } catch (reason) {
      await client.auth.signOut().catch(() => {});
      throw reason;
    }
    if (!user) { await client.auth.signOut(); throw new AuthError(CODES.BAD_CREDENTIALS, "Roll number or password is incorrect."); }
    return user;
  }

  async function signOut() {
    await client.auth.signOut().catch(() => {});
  }

  async function updateDisplayName(name) {
    const displayName = (name || "").trim();
    if (displayName.length > 40) throw new AuthError(CODES.INVALID, "Display name must be 40 characters or fewer.", "name");
    const { data } = await client.auth.getSession();
    const authUser = data?.session?.user;
    if (!authUser) throw new AuthError(CODES.UNAVAILABLE, "You are not logged in. Please log in again.");
    const { error } = await client.from("profiles").update({ display_name: displayName || null }).eq("id", authUser.id);
    if (error) throw mapError(error, "Could not save your display name. Please try again.");
    const user = await loadUser(authUser);
    if (!user) throw new AuthError(CODES.UNAVAILABLE, "Name saved, but your profile could not be loaded. Log in again.");
    /* Use the just-confirmed value immediately so delayed/stale profile reads
       cannot restore the old name in the UI. */
    return { ...user, name: displayName || user.rollNo };
  }

  /* Student changes their own password. We first check the current one by signing in again, then update.
     The database trigger clears "must change password" only because the password really changed. */
  async function changePassword(input) {
    const errs = validateChangePassword(input);
    if (Object.keys(errs).length) throw firstError(errs);
    const { data } = await client.auth.getSession();
    const email = data?.session?.user?.email;
    if (!email) throw new AuthError(CODES.UNAVAILABLE, "You are not logged in. Please log in again.");
    const check = await client.auth.signInWithPassword({ email, password: input.current });
    if (check.error) {
      const e = mapError(check.error);
      throw e.code === CODES.BAD_CREDENTIALS ? new AuthError(CODES.BAD_CREDENTIALS, "Current password is incorrect.", "current") : e;
    }
    const { data: up, error } = await client.auth.updateUser({ password: input.next });
    if (error) throw mapError(error);
    const user = await loadUser(up.user);
    if (!user) throw new AuthError(CODES.UNAVAILABLE, "Password saved, but your profile could not be loaded. Log in again.");
    return user;
  }

  /* only used when config resetMode is "email" (not the case: resets are done by the CR) */
  async function requestPasswordReset() {
    throw new AuthError(CODES.INVALID, "Password resets are done by your CR. Message them your roll number.");
  }

  /* self sign-up is closed in this project (turned off in the Supabase dashboard too) */
  async function signUp() {
    throw new AuthError(CODES.INVALID, "Sign-up is closed. Ask your CR for an account.");
  }

  /* Account administration is DB-level for roles/access. Password creation and
     reset still need the Auth admin API, which is done by the local script. */
  async function listUsers() {
    const { data, error } = await client.rpc("list_students");
    if (error?.code === "42501") throw new AuthError(CODES.INVALID, "Only an active class rep can list accounts.");
    if (error) throw mapError(error, "Could not load the student accounts. Please try again.");
    return (Array.isArray(data) ? data : []).map(row => ({
      rollNo: typeof row.rollNo === "string" ? row.rollNo : "",
      name: typeof row.name === "string" && row.name ? row.name : (typeof row.rollNo === "string" ? row.rollNo : ""),
      role: row.role === "cr" ? "cr" : "student",
      isActive: row.isActive === true,
      mustChangePassword: row.mustChangePassword === true,
    })).filter(row => row.rollNo).sort((a, b) => a.rollNo.localeCompare(b.rollNo));
  }

  const validRoll = rollNo => {
    const roll = String(rollNo ?? "").trim();
    return roll && roll.length <= 40 && !/[\u0000-\u001f\u007f]/.test(roll) ? roll : "";
  };

  async function setStudentRole(rollNo, role) {
    const roll = validRoll(rollNo);
    if (!roll || (role !== "student" && role !== "cr")) throw new AuthError(CODES.INVALID, "Choose a valid account and role.");
    const { error } = await client.rpc("set_student_role", { p_roll_no: roll, p_role: role });
    if (error?.code === "42501") throw new AuthError(CODES.INVALID, "Only an active class rep can change roles.");
    if (error?.code === "22023") throw new AuthError(CODES.INVALID, error.message || "Check the account and role. Nothing was changed.");
    if (error) throw mapError(error, "Could not change this role. Nothing was changed; please try again.");
  }

  async function setStudentActive(rollNo, isActive) {
    const roll = validRoll(rollNo);
    if (!roll || typeof isActive !== "boolean") throw new AuthError(CODES.INVALID, "Choose a valid account and access state.");
    const { error } = await client.rpc("set_student_active", { p_roll_no: roll, p_active: isActive });
    if (error?.code === "42501") throw new AuthError(CODES.INVALID, "Only an active class rep can change access.");
    if (error?.code === "22023") throw new AuthError(CODES.INVALID, error.message || "Check the account. Nothing was changed.");
    if (error) throw mapError(error, "Could not change this account's access. Nothing was changed; please try again.");
  }

  async function setMustChange(rollNo, flag) {
    const roll = validRoll(rollNo);
    if (!roll || typeof flag !== "boolean") throw new AuthError(CODES.INVALID, "Choose a valid account.");
    const { error } = await client.rpc("set_student_must_change", { p_roll_no: roll, p_must_change: flag });
    if (error?.code === "42501") throw new AuthError(CODES.INVALID, "Only an active class rep can change the password flag.");
    if (error?.code === "22023") throw new AuthError(CODES.INVALID, error.message || "Check the account. Nothing was changed.");
    if (error) throw mapError(error, "Could not update the password flag. Nothing was changed; please try again.");
  }

  async function resetPassword(rollNo) { throw new AuthError(CODES.UNAVAILABLE, "Password resets run from your computer: backend/scripts/create-students.mjs --reset <rollNo>"); }
  async function createUser(rollNo, password, name) { throw new AuthError(CODES.UNAVAILABLE, "Account creation runs from your computer: backend/scripts/create-students.mjs --apply"); }

  /* One-time reset code generated by the reset-password Edge Function. The
     service key stays inside the function; only the code comes back. */
  async function createPasswordResetCode(rollNo) {
    const roll = validRoll(rollNo);
    if (!roll) throw new AuthError(CODES.INVALID, "Choose a valid student roll number.");
    const { data, error } = await client.functions.invoke("reset-password", {
      body: { action: "create", rollNo: roll },
    });
    if (error) {
      let message = "Could not create a reset code. Make sure the reset-password Edge Function is deployed.";
      try {
        const payload = error.context && typeof error.context.json === "function" ? await error.context.json() : null;
        if (payload?.error) message = payload.error;
      } catch { /* keep the friendly fallback */ }
      throw new AuthError(CODES.UNAVAILABLE, message);
    }
    if (!data?.code || typeof data.code !== "string") {
      throw new AuthError(CODES.UNAVAILABLE, "The reset function returned an unexpected response. Try again.");
    }
    return { code: data.code, expiresAt: data.expiresAt || "", ttlMinutes: data.ttlMinutes || 15 };
  }

  /* Official attendance RPCs repeat the CR check inside Postgres. Private
     self-service marks are never returned by the roster read. */
  async function getSessionAttendance(sessionId) {
    const { data, error } = await client.rpc("get_session_attendance", { p_session_id: sessionId });
    if (error) throw mapError(error, "Could not load this class attendance. Please try again.");
    return (data || []).map(row => ({
      id: row.user_id,
      rollNo: row.roll_no,
      name: row.display_name || row.roll_no,
      status: row.status || null,
      official: !!row.is_official,
    }));
  }

  async function saveSessionAttendance(sessionId, absentUserIds) {
    const { data, error } = await client.rpc("set_session_attendance", {
      p_session_id: sessionId,
      p_absent_user_ids: absentUserIds,
    });
    if (error) throw mapError(error, "Could not save attendance. Nothing was changed; please try again.");
    return Number(data) || 0;
  }

  async function addExtraClass(input) {
    const value = normalizeExtraClass(input);
    const invalid = validateExtraClass(value);
    if (invalid) throw new AuthError(CODES.INVALID, invalid);
    const { data, error } = await client.rpc("add_extra_class", {
      p_date: value.date,
      p_course: value.course,
      p_start_time: value.start,
      p_end_time: value.end,
      p_note: value.note || null,
      p_tracker_only: value.trackerOnly,
    });
    if (error?.code === "23505") throw new AuthError(CODES.INVALID, "That class already exists at this date and start time.");
    if (error) throw mapError(error, "Could not add the extra class. The database migration may be missing; please try again.");
    return data;
  }

  async function deleteExtraClass(id) {
    const { error } = await client.rpc("delete_extra_class", { p_id: id });
    if (error) throw mapError(error, "Could not remove the extra class. Please try again.");
  }

  async function cancelClass(input) {
    const value = normalizeCancellation(input);
    const invalid = validateCancellation(value);
    if (invalid) throw new AuthError(CODES.INVALID, invalid);
    const { data, error } = await client.rpc("declare_class_cancellation", {
      p_date: value.date,
      p_course: value.course,
      p_note: value.note || null,
    });
    if (error?.code === "23505") throw new AuthError(CODES.INVALID, "This class or day already has a no-class declaration.");
    if (error) throw mapError(error, "Could not declare the no-class update. The database migration may be missing; please try again.");
    return data;
  }

  async function deleteCancellation(id) {
    const { error } = await client.rpc("delete_class_cancellation", { p_id: id });
    if (error) throw mapError(error, "Could not restore this schedule. Please try again.");
  }

  /* Private own-only assessment results. Neither read nor write accepts a user
     ID: Postgres derives both the marks owner and aggregate membership. */
  async function getAssessmentResult(assessment) {
    if (!isAssessmentResult(assessment)) throw new AuthError(CODES.INVALID, "Choose CT1, CT2, or cumulative results.");
    const { data, error } = await client.rpc("get_my_subject_grades", { p_assessment: assessment });
    if (error?.code === "42501") throw new AuthError(CODES.UNAVAILABLE, "Your active student profile could not be verified. Log in again or contact your CR.");
    if (error) throw mapError(error, "Could not load your assessment result. Please try again.");
    return normalizeAssessmentResult(data, assessment);
  }

  async function submitAssessmentMarks(assessment, marksObject, courseConfig) {
    if (!isAssessmentStage(assessment)) throw new AuthError(CODES.INVALID, "Choose CT1 or CT2 before submitting marks.");
    const { valid, marks, errors } = validateAssessmentMarks(assessment, marksObject, courseConfig);
    if (!valid) throw new AuthError(CODES.INVALID, errors.form || Object.values(errors)[0]);
    const { error } = await client.rpc("submit_assessment_marks", { p_assessment: assessment, p_marks: marks });
    if (error?.code === "42501") {
      const closed = (error.message || "").toLowerCase().includes("closed");
      throw new AuthError(CODES.INVALID, closed
        ? `${assessment} submissions are closed. Reload your results; no marks were changed.`
        : "Your active student profile could not be verified. Log in again or contact your CR.");
    }
    if (error?.code === "22023") throw new AuthError(CODES.INVALID, "Check every subject score and submit the complete form again. No marks were changed.");
    if (error) throw mapError(error, "Could not save your assessment marks. Nothing was changed; please try again.");
  }

  async function getAssessmentWindows() {
    const { data, error } = await client.from("assessment_windows").select("assessment,is_open");
    if (error) throw mapError(error, "Could not load assessment submission windows. Please try again.");
    const windows = new Map((data || []).map(row => [row.assessment, row.is_open === true]));
    return ["CT1", "CT2"].map(assessment => ({ assessment, isOpen: windows.get(assessment) === true }));
  }

  async function setAssessmentOpen(assessment, isOpen) {
    if (!isAssessmentStage(assessment) || typeof isOpen !== "boolean") throw new AuthError(CODES.INVALID, "Choose a valid assessment and open/closed state.");
    const { error } = await client.rpc("set_assessment_open", { p_assessment: assessment, p_open: isOpen });
    if (error?.code === "42501") throw new AuthError(CODES.INVALID, "Only an active class rep can open or close assessment submissions.");
    if (error) throw mapError(error, "Could not update the assessment submission window. Please reload and try again.");
  }

  /* Active CR-only subject editor. Config rows are data, never student marks;
     updates send only the selected course names and numeric maxima. */
  async function getAssessmentConfig(assessment) {
    if (!isAssessmentStage(assessment)) throw new AuthError(CODES.INVALID, "Choose CT1 or CT2.");
    const { data, error } = await client.rpc("get_assessment_config", { p_assessment: assessment });
    if (error?.code === "42501") throw new AuthError(CODES.INVALID, "Only an active class rep can edit assessment subjects.");
    if (error) throw mapError(error, "Could not load the assessment subject configuration. Please try again.");
    return normalizeAssessmentConfig(data, assessment);
  }

  async function updateAssessmentCourses(assessment, courseObjects) {
    const { valid, courses, error: validationError } = validateAssessmentCourseSelection(assessment, courseObjects);
    if (!valid) throw new AuthError(CODES.INVALID, validationError);
    const { error } = await client.rpc("update_assessment_courses", { p_assessment: assessment, p_courses: courses });
    if (error?.code === "42501") throw new AuthError(CODES.INVALID, "Only an active class rep can edit assessment subjects.");
    if (error?.code === "22023") throw new AuthError(CODES.INVALID, "The subject selection is no longer valid. Reload the configuration; nothing was changed.");
    if (error) throw mapError(error, "Could not save assessment subjects. Nothing was changed; please try again.");
  }

  /* ---- subject-wise result portal (0010) ---- */
  async function getResults() {
    const { data, error } = await client.rpc("get_my_result_portal");
    if (error?.code === "42501") throw new AuthError(CODES.UNAVAILABLE, "Your active student profile could not be verified. Log in again or contact your CR.");
    if (error) throw mapError(error, "Could not load your results. Please try again.");
    return normalizeResultPortal(data);
  }

  async function saveSubjectMark(assessment, course, score, maximum) {
    if (!isAssessmentStage(assessment) || !isResultCourse(course)) {
      throw new AuthError(CODES.INVALID, "Choose a valid subject and exam before saving.");
    }
    const { valid, score: parsed, error: validationError } = validateSubjectMark(course, score, maximum);
    if (!valid) throw new AuthError(CODES.INVALID, validationError);
    const { error } = await client.rpc("submit_subject_mark", {
      p_assessment: assessment, p_course: course, p_score: parsed,
    });
    if (error?.code === "42501") {
      const closed = (error.message || "").toLowerCase().includes("closed");
      throw new AuthError(CODES.INVALID, closed
        ? `${course} ${assessment} submissions are closed. Reload your results; no marks were changed.`
        : "Your active student profile could not be verified. Log in again or contact your CR.");
    }
    if (error?.code === "22023") throw new AuthError(CODES.INVALID, "Check this score and try again. No marks were changed.");
    if (error) throw mapError(error, "Could not save this mark. Nothing was changed; please try again.");
  }

  async function getSubjectWindows() {
    const { data, error } = await client.from("assessment_subject_windows").select("assessment,course,is_open");
    if (error) throw mapError(error, "Could not load subject submission windows. Please reload and try again.");
    return normalizeSubjectWindows(data);
  }

  async function setSubjectOpen(assessment, course, isOpen) {
    if (!isAssessmentStage(assessment) || !isResultCourse(course) || typeof isOpen !== "boolean") {
      throw new AuthError(CODES.INVALID, "Choose a valid subject window and open/closed state.");
    }
    const { error } = await client.rpc("set_subject_window", {
      p_assessment: assessment, p_course: course, p_open: isOpen,
    });
    if (error?.code === "42501") throw new AuthError(CODES.INVALID, "Only an active class rep can open or close subject windows.");
    if (error) throw mapError(error, "Could not update this subject window. Please reload and try again.");
  }

  async function getAllMarks() {
    const { data, error } = await client.rpc("get_all_assessment_marks");
    if (error?.code === "42501") throw new AuthError(CODES.INVALID, "Only an active class rep can see every student's marks.");
    if (error) throw mapError(error, "Could not load the class marks. Please try again.");
    return normalizeAllMarks(data);
  }

  /* CR correction: blank score removes the saved mark for that subject/exam.
     The roll number is the only target identifier; no auth UUID is accepted. */
  async function setStudentMark(rollNo, assessment, course, score, maximum) {
    if (!isAssessmentStage(assessment) || !isResultCourse(course)) {
      throw new AuthError(CODES.INVALID, "Choose a valid subject and exam before editing.");
    }
    const roll = String(rollNo ?? "").trim();
    if (!roll || roll.length > 40 || /[\u0000-\u001f\u007f]/.test(roll)) {
      throw new AuthError(CODES.INVALID, "Choose a valid student roll number.");
    }
    let value = null;
    if (score !== "" && score !== null && score !== undefined) {
      const { valid, score: parsed, error: validationError } = validateSubjectMark(course, score, maximum);
      if (!valid) throw new AuthError(CODES.INVALID, validationError);
      value = parsed;
    }
    const { error } = await client.rpc("set_student_mark", {
      p_roll_no: roll, p_assessment: assessment, p_course: course, p_score: value,
    });
    if (error?.code === "42501") throw new AuthError(CODES.INVALID, "Only an active class rep can edit student marks.");
    if (error?.code === "22023") throw new AuthError(CODES.INVALID, error.message || "Check the roll number and score. No marks were changed.");
    if (error) throw mapError(error, "Could not save this student mark. Nothing was changed; please try again.");
  }

  /* ---- online content publishing (0012) ---- */
  const CONTENT_KINDS = new Set(["note", "announcement", "link", "archive"]);

  async function getContent() {
    const { data, error } = await client.rpc("get_public_content");
    if (error) throw mapError(error, "Could not load the site content. Please try again.");
    return data;
  }

  async function addContentItem(kind, item) {
    if (!CONTENT_KINDS.has(kind) || !item || typeof item !== "object" || Array.isArray(item)) {
      throw new AuthError(CODES.INVALID, "Choose valid content before saving.");
    }
    const { data, error } = await client.rpc("add_content_item", { p_kind: kind, p_data: item });
    if (error?.code === "42501") throw new AuthError(CODES.INVALID, "Only an active class rep can publish content.");
    if (error?.code === "22023") throw new AuthError(CODES.INVALID, error.message || "Check the fields and try again. Nothing was published.");
    if (error) throw mapError(error, "Could not publish this content. Nothing was changed; please try again.");
    return data;
  }

  async function deleteContentItem(kind, itemId) {
    if (!CONTENT_KINDS.has(kind) || typeof itemId !== "string") {
      throw new AuthError(CODES.INVALID, "Choose valid content to delete.");
    }
    const { error } = await client.rpc("delete_content_item", { p_kind: kind, p_id: itemId });
    if (error?.code === "42501") throw new AuthError(CODES.INVALID, "Only an active class rep can delete content.");
    if (error) throw mapError(error, "Could not delete this content. Nothing was changed; please try again.");
  }

  async function setWeeklyTimetable(timetable) {
    if (!timetable || typeof timetable !== "object" || Array.isArray(timetable)) {
      throw new AuthError(CODES.INVALID, "Choose a valid timetable.");
    }
    const { error } = await client.rpc("set_weekly_timetable", { p_timetable: timetable });
    if (error?.code === "42501") throw new AuthError(CODES.INVALID, "Only an active class rep can change the timetable.");
    if (error?.code === "22023") throw new AuthError(CODES.INVALID, error.message || "Check the timetable and try again. Nothing was changed.");
    if (error) throw mapError(error, "Could not save the timetable. Nothing was changed; please try again.");
  }

  async function clearWeeklyTimetable() {
    const { error } = await client.rpc("clear_weekly_timetable");
    if (error?.code === "42501") throw new AuthError(CODES.INVALID, "Only an active class rep can change the timetable.");
    if (error) throw mapError(error, "Could not reset the timetable. Nothing was changed; please try again.");
  }

  const UPLOAD_TYPES = new Set([
    "application/pdf",
    "application/vnd.ms-powerpoint",
    "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    "application/msword",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "image/png",
    "image/jpeg",
    "image/webp",
  ]);
  const UPLOAD_EXTENSIONS = {
    pdf: "application/pdf",
    ppt: "application/vnd.ms-powerpoint",
    pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    doc: "application/msword",
    docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    webp: "image/webp",
  };

  async function uploadContentFile(file, folder = "notes") {
    if (!file || typeof file.size !== "number" || file.size <= 0) {
      throw new AuthError(CODES.INVALID, "Choose a file to upload.");
    }
    if (folder !== "notes" && folder !== "archive") {
      throw new AuthError(CODES.INVALID, "Choose a valid upload folder.");
    }
    if (file.size > 50 * 1024 * 1024) {
      throw new AuthError(CODES.INVALID, "File is too large (max 50 MB).");
    }
    const name = String(file.name || "file");
    const extension = name.split(".").pop().toLowerCase();
    const type = UPLOAD_TYPES.has(file.type) ? file.type : UPLOAD_EXTENSIONS[extension];
    if (!type) {
      throw new AuthError(CODES.INVALID, "Use a PDF, PowerPoint, Word document or image.");
    }
    const safe = name.replace(/[^\w.\- ]+/g, "_").replace(/\s+/g, "_").slice(-120);
    const path = `${folder}/${Date.now().toString(36)}_${safe}`;
    const bucket = client.storage.from("content");
    const { error } = await bucket.upload(path, file, { contentType: type, upsert: false });
    if (error?.code === "42501" || error?.statusCode === "403" || error?.status === 403) {
      throw new AuthError(CODES.INVALID, "Only an active class rep can upload files.");
    }
    if (error) throw mapError(error, "Could not upload this file. Please try again.");
    const { data } = bucket.getPublicUrl(path);
    if (!data?.publicUrl) throw new AuthError(CODES.UNAVAILABLE, "The file uploaded but its public URL is unavailable. Reload and check the content list.");
    return data.publicUrl;
  }

  /* Personal club pins: both RPCs derive the account from the verified session.
     Only canonical club IDs cross this boundary; no leaderboard or user data. */
  async function getClubPins() {
    const { data, error } = await client.rpc("get_my_club_pins");
    if (error?.code === "42501") throw new AuthError(CODES.UNAVAILABLE, "Your active student profile could not be verified. Log in again or contact your CR.");
    if (error) throw mapError(error, "Could not load your pinned clubs. Please try again.");
    if (!Array.isArray(data)) throw new AuthError(CODES.UNAVAILABLE, "Could not load your pinned clubs. Please try again.");
    return data.flatMap(row => typeof row?.club_id === "string" ? [row.club_id] : []);
  }

  async function toggleClubPin(clubId) {
    const id = String(clubId ?? "").trim();
    if (!id || id.length > 80 || /[\u0000-\u001f\u007f]/.test(id)) {
      throw new AuthError(CODES.INVALID, "Choose a valid club before pinning it.");
    }
    const { data, error } = await client.rpc("toggle_club_pin", { p_club_id: id });
    if (error?.code === "42501") throw new AuthError(CODES.UNAVAILABLE, "Your active student profile could not be verified. Log in again or contact your CR.");
    if (error?.code === "22023") throw new AuthError(CODES.INVALID, "Choose a valid club before pinning it.");
    if (error) throw mapError(error, "Could not save your club pin. Your change was not saved; please try again.");
    if (data?.club_id !== id || typeof data?.pinned !== "boolean") {
      throw new AuthError(CODES.UNAVAILABLE, "The server returned an unexpected pin response. Please reload your pins and try again.");
    }
    return { clubId: data.club_id, pinned: data.pinned };
  }

  /* Tell the app when login state changes (this tab, or another tab). Returns an unsubscribe function. */
  function onChange(callback) {
    const { data } = client.auth.onAuthStateChange((_event, session) => {
      /* run outside Supabase's callback: calling Supabase again inside it can freeze the client */
      setTimeout(async () => {
        if (!session) return callback(null);
        try { callback(await loadUser(session.user)); } catch { callback(null); }
      }, 0);
    });
    return () => data.subscription.unsubscribe();
  }

  return { name: "supabase", getSession, signIn, signOut, changePassword, updateDisplayName, requestPasswordReset, signUp, listUsers, resetPassword, createUser, createPasswordResetCode, setMustChange, setStudentRole, setStudentActive, getSessionAttendance, saveSessionAttendance, addExtraClass, deleteExtraClass, cancelClass, deleteCancellation, getAssessmentResult, submitAssessmentMarks, getAssessmentWindows, setAssessmentOpen, getAssessmentConfig, updateAssessmentCourses, getResults, saveSubjectMark, getSubjectWindows, setSubjectOpen, getAllMarks, setStudentMark, getContent, addContentItem, deleteContentItem, setWeeklyTimetable, clearWeeklyTimetable, uploadContentFile, getClubPins, toggleClubPin, onChange };
}
