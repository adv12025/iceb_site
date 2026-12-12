/* ============================================================
   THE ONE PLACE THAT DECIDES WHERE ACCOUNTS LIVE.
   Everything else (forms, header menu, attendance) calls `auth` and never imports a provider directly.

   It switches by itself:
     - both NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY are set  ->  real Supabase login
     - otherwise                                                                        ->  browser-only demo login
   (Locally: put them in a file called .env.local in the project root. On the live site: GitHub repo ->
    Settings -> Secrets and variables -> Actions -> Variables tab: SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY.)
   ============================================================ */
import { LIVE } from "./config";
import { mockProvider } from "./mockProvider";

/* The Supabase code is only downloaded by visitors when it is actually used. */
function lazy(load) {
  let loaded;
  const get = () => (loaded ??= load());
  const call = name => async (...args) => (await get())[name](...args);
  return {
    name: "supabase",
    getSession: call("getSession"), signIn: call("signIn"), signOut: call("signOut"),
    changePassword: call("changePassword"), updateDisplayName: call("updateDisplayName"), requestPasswordReset: call("requestPasswordReset"), signUp: call("signUp"),
    listUsers: call("listUsers"), resetPassword: call("resetPassword"), createUser: call("createUser"), setMustChange: call("setMustChange"),
    createPasswordResetCode: call("createPasswordResetCode"),
    setStudentRole: call("setStudentRole"), setStudentActive: call("setStudentActive"),
    getSessionAttendance: call("getSessionAttendance"), saveSessionAttendance: call("saveSessionAttendance"),
    addExtraClass: call("addExtraClass"), deleteExtraClass: call("deleteExtraClass"),
    cancelClass: call("cancelClass"), deleteCancellation: call("deleteCancellation"),
    getAssessmentResult: call("getAssessmentResult"), submitAssessmentMarks: call("submitAssessmentMarks"),
    getAssessmentWindows: call("getAssessmentWindows"), setAssessmentOpen: call("setAssessmentOpen"),
    getAssessmentConfig: call("getAssessmentConfig"), updateAssessmentCourses: call("updateAssessmentCourses"),
    getResults: call("getResults"), saveSubjectMark: call("saveSubjectMark"),
    getSubjectWindows: call("getSubjectWindows"), setSubjectOpen: call("setSubjectOpen"), getAllMarks: call("getAllMarks"),
    setStudentMark: call("setStudentMark"),
    getContent: call("getContent"), addContentItem: call("addContentItem"), deleteContentItem: call("deleteContentItem"),
    setWeeklyTimetable: call("setWeeklyTimetable"), clearWeeklyTimetable: call("clearWeeklyTimetable"),
    uploadContentFile: call("uploadContentFile"),
    getClubPins: call("getClubPins"), toggleClubPin: call("toggleClubPin"),
    onChange(callback) {
      let off, dead = false;
      get().then(p => { if (!dead) off = p.onChange(callback); });
      return () => { dead = true; off?.(); };
    },
  };
}

export const auth = LIVE
  ? lazy(async () => {
      const [{ createSupabaseProvider }, { supabase }] = await Promise.all([import("./supabaseProvider"), import("./supabaseClient")]);
      return createSupabaseProvider(supabase);
    })
  : mockProvider;
