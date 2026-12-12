"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { auth } from "./provider";

/* App-wide login state. Wrap the app once (components/auth/AuthRoot.jsx), read it anywhere with useAuth():

     const { user, status, openAuth, signOut } = useAuth();
     status: "loading" (checking saved login) | "in" | "out"
     user:   { id, name, rollNo, email, role, createdAt, mustChangePassword } or null
     isCR:   true when the logged-in account is a class rep (role "cr")
     openAuth("login" | "signup" | "forgot" | "password" | "settings")  opens the dialog;  closeAuth() closes it
     (if user.mustChangePassword is true the dialog is forced open on "password" and cannot be closed: see AuthModal)
*/
const Ctx = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [status, setStatus] = useState("loading");
  const [dialog, setDialog] = useState(null);        // null | "login" | "signup" | "forgot" | "password"

  const apply = useCallback(u => { setUser(u); setStatus(u ? "in" : "out"); }, []);
  const getClubPins = useCallback(() => auth.getClubPins(), []);
  const toggleClubPin = useCallback(clubId => auth.toggleClubPin(clubId), []);

  useEffect(() => {
    let alive = true;
    auth.getSession().then(u => alive && apply(u)).catch(() => alive && apply(null));
    const off = auth.onChange(u => alive && apply(u));
    return () => { alive = false; off?.(); };
  }, [apply]);

  const value = useMemo(() => ({
    user, status, dialog,
    /* true when the logged-in account is a class rep (role "cr") */
    isCR: user?.role === "cr",
    openAuth: (mode = "login") => setDialog(mode),
    closeAuth: () => setDialog(null),
    /* these throw an AuthError (see lib/auth/errors.js): the forms catch it and show the message */
    signIn: async input => { const u = await auth.signIn(input); apply(u); return u; },
    signUp: async input => { const u = await auth.signUp(input); apply(u); return u; },
    changePassword: async input => { const u = await auth.changePassword(input); apply(u); return u; },
    changeDisplayName: async name => { const u = await auth.updateDisplayName(name); apply(u); return u; },
    signOut: async () => { await auth.signOut(); apply(null); },
    resetPassword: input => auth.requestPasswordReset(input),
    /* CR-only tools: list students, reset a password, create an account, force password change */
    listUsers: () => auth.listUsers(),
    resetUserPassword: (rollNo) => auth.resetPassword(rollNo),
    createPasswordResetCode: (rollNo) => auth.createPasswordResetCode(rollNo),
    createUser: (rollNo, password, name) => auth.createUser(rollNo, password, name),
    setMustChange: (rollNo, flag) => auth.setMustChange(rollNo, flag),
    setStudentRole: (rollNo, role) => auth.setStudentRole(rollNo, role),
    setStudentActive: (rollNo, isActive) => auth.setStudentActive(rollNo, isActive),
    getSessionAttendance: sessionId => auth.getSessionAttendance(sessionId),
    saveSessionAttendance: (sessionId, absentUserIds) => auth.saveSessionAttendance(sessionId, absentUserIds),
    addExtraClass: input => auth.addExtraClass(input),
    deleteExtraClass: id => auth.deleteExtraClass(id),
    cancelClass: input => auth.cancelClass(input),
    deleteCancellation: id => auth.deleteCancellation(id),
    /* Own-only assessment marks/results and CR-only submission windows. */
    getAssessmentResult: assessment => auth.getAssessmentResult(assessment),
    submitAssessmentMarks: (assessment, marks, courses) => auth.submitAssessmentMarks(assessment, marks, courses),
    getAssessmentWindows: () => auth.getAssessmentWindows(),
    setAssessmentOpen: (assessment, isOpen) => auth.setAssessmentOpen(assessment, isOpen),
    getAssessmentConfig: assessment => auth.getAssessmentConfig(assessment),
    updateAssessmentCourses: (assessment, courses) => auth.updateAssessmentCourses(assessment, courses),
    /* Subject-wise portal: one result payload, one mark at a time, CR marks table. */
    getResults: () => auth.getResults(),
    saveSubjectMark: (assessment, course, score, maximum) => auth.saveSubjectMark(assessment, course, score, maximum),
    getSubjectWindows: () => auth.getSubjectWindows(),
    setSubjectOpen: (assessment, course, isOpen) => auth.setSubjectOpen(assessment, course, isOpen),
    getAllMarks: () => auth.getAllMarks(),
    setStudentMark: (rollNo, assessment, course, score, maximum) => auth.setStudentMark(rollNo, assessment, course, score, maximum),
    /* CR content publishing: notes, announcements, links, archive and timetable. */
    getContent: () => auth.getContent(),
    addContentItem: (kind, item) => auth.addContentItem(kind, item),
    deleteContentItem: (kind, id) => auth.deleteContentItem(kind, id),
    setWeeklyTimetable: timetable => auth.setWeeklyTimetable(timetable),
    clearWeeklyTimetable: () => auth.clearWeeklyTimetable(),
    uploadContentFile: (file, folder) => auth.uploadContentFile(file, folder),
    /* Own-only personal club pins. Guests browse clubs but must sign in to save. */
    getClubPins,
    toggleClubPin,
  }), [user, status, dialog, apply, getClubPins, toggleClubPin]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAuth() must be used inside <AuthProvider> (see components/auth/AuthRoot.jsx).");
  return v;
}
