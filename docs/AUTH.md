# Login system — how it works and how to change it

**Status: frontend finished, backend not built.**
Accounts are **pre-created by the CR** (no public sign-up): username = **roll number**, plus a **unique first password**
the CR sends to each student. On first login the student is forced to choose their own password.

Today everything runs on a **demo** store inside each visitor's own browser, with a couple of FAKE test students.
To go live you connect a real database by writing **one new file** and changing **one line** (section 6).

---------------------------------------------------------------------

> The real backend is being built in stages: see `backend/README.md` (database design and tests are done; connecting the live
> Supabase project is the next stage). Section 6 below describes the target; the database part is now in `backend/`.

---------------------------------------------------------------------

## 1. The student's journey

| Step | What happens |
|---|---|
| 1. CR creates the account | roll number + name (+ email optional) go into the database with a random first password (section 5) |
| 2. CR sends the password | privately to that student only |
| 3. Student clicks **Log in** (top bar) | enters roll number + the CR's password |
| 4. **Forced password change** | a dialog that cannot be closed asks for a new password. The CR's password stops working |
| 5. Normal use | avatar menu: name, roll no., *My attendance*, *My results*, *Settings*, *Log out*. Attendance and assessment marks are saved per account |
| Forgot password | the dialog says: message your CR with your roll number; the CR issues a new temporary password and the student is forced to change it again |

Nothing on the public site is locked behind login yet (notes, schedule, announcements stay open to everyone).

### Try it now (demo)
Fake test students are built in (see `lib/auth/demoSeed.js`):

| Roll number | First password |
|---|---|
| `DEMO0001` | `Welcome-7421` |
| `DEMO0002` | `Welcome-5586` |

---------------------------------------------------------------------

## 2. The picture

```
 components/auth/*          the screens (forms, dialog, menu)         <- change LOOK here
        | calls useAuth()
        v
 lib/auth/AuthContext.jsx    app-wide state: user, status, dialog     <- change BEHAVIOUR here
        | calls auth.signIn(...) etc.
        v
 lib/auth/provider.js        ONE LINE: which backend to use           <- change BACKEND here
        |
        +-- lib/auth/mockProvider.js     (today)  browser-only demo accounts
        +-- lib/auth/<yours>Provider.js  (later)  Supabase / Firebase / own server

 lib/auth/config.js  validate.js  errors.js  passwordHash.js  demoSeed.js      settings, rules, error type, demo helpers
 scripts/make-roster.mjs                                                          local tool: random first passwords
```
Rule of thumb: **components never talk to storage or a server directly.** They only use `useAuth()`.

---------------------------------------------------------------------

## 3. File map

### `src/lib/auth/` (logic, no screens)

| File | Job |
|---|---|
| `config.js` | **Settings**: `selfSignup`, `forceChangeOnFirstLogin`, `resetMode`, roll-number pattern, password length, `demoMode`, `demoSeed` |
| `validate.js` | Form checks (roll number shape, password strength, matching passwords). Returns `{ field: "message" }` |
| `errors.js` | `AuthError(code, message, field)` and the list of error `CODES` every provider must use |
| `passwordHash.js` | PBKDF2-SHA256 hashing through WebCrypto. **Demo provider only** (a real backend hashes passwords itself) |
| `demoSeed.js` | The FAKE test students for the demo. **Never put real students here** (the repo is public) |
| `mockProvider.js` | The demo backend (localStorage). Also the best example of the provider contract |
| `provider.js` | **The switch.** One `export` line that picks the active provider |
| `AuthContext.jsx` | `AuthProvider` + `useAuth()` hook |

### `src/components/auth/` (screens)

| File | Job |
|---|---|
| `AuthRoot.jsx` | Wraps the whole app (used in `app/layout.jsx`) |
| `AuthModal.jsx` | The dialog shell. Also enforces the **forced password change** (cannot be closed until done) |
| `LoginForm.jsx` | Roll number + password |
| `ChangePasswordForm.jsx` | Used for the forced first change and the voluntary one in the avatar menu |
| `ForgotForm.jsx` | "Ask your CR" screen (or an email form if `resetMode: "email"`) |
| `SignupForm.jsx` | Dormant: only reachable if `selfSignup: true` |
| `useAuthForm.js` | Shared form logic: values, validation, busy state, errors under the right field |
| `Field.jsx` / `SubmitButton.jsx` | Small shared pieces |
| `UserMenu.jsx` | Top bar: "Log in" button, or avatar + menu |

### Elsewhere
| File | How it touches login |
|---|---|
| `src/app/layout.jsx` | wraps the page in `<AuthRoot>` |
| `src/components/Header.jsx` | shows `<UserMenu>` |
| `src/components/Attendance.jsx` + `src/lib/useAttendance.js` | one storage slot per user id; logged-out = "guest" slot |
| `scripts/make-roster.mjs` | generates the unique first passwords (section 5) |

---------------------------------------------------------------------

## 4. Common changes

| I want to... | Do this |
|---|---|
| Let students register themselves again | `config.js` -> `selfSignup: true` (shows "Create an account") |
| Skip the forced change on first login | `config.js` -> `forceChangeOnFirstLogin: false` (not recommended) |
| Make "forgot password" email a link | `config.js` -> `resetMode: "email"` (needs a real backend that sends email) |
| Change the roll-number format | `config.js` -> `rollNoPattern` |
| Change password rules | `config.js` (`passwordMinLength`) and `validate.js` -> `checkPassword` |
| Hide the yellow demo notices | `config.js` -> `demoMode: false` (only with a real backend) |
| Remove the fake test students | `config.js` -> `demoSeed: false` (do this before going live) |
| Open the dialog from my own button | `const { openAuth } = useAuth(); openAuth("login")` (`"login"`, `"forgot"`, `"password"`, `"signup"`) |
| Hide something until logged in | `const { user, status, openAuth } = useAuth(); if (status==="loading") return null; if (!user) return <button onClick={()=>openAuth("login")}>Log in</button>;` This only hides it in the browser; anything truly private needs backend rules (section 7) |
| Change colours / spacing | Tailwind classes in each component; theme in `app/globals.css` |

---------------------------------------------------------------------

## 5. Creating the student accounts

The class list **cannot live in this repo** (it is public, and a list of roll numbers with passwords or even password
hashes would be a leak). Accounts are created in the **database** by you, from your own computer:

1. Put the class list in `private/roster.csv` (the folder is git-ignored, so it can never be pushed):
   ```
   rollNo,name,email
   107125001,Student One,
   107125002,Student Two,two@example.com
   ```
2. Run `node scripts/make-roster.mjs`. It checks roll numbers, rejects duplicates, and writes
   `private/roster-passwords.csv` with a **random, unique** first password for each student (like `Kq7m-Xp3R`).
   - passwords use the OS secure random generator, never derived from roll numbers
   - it **will not overwrite** an existing file (you may have sent those passwords already); `--force` makes new ones for everyone
3. **Send each student only their own password, privately** (DM, never the group).
4. Import the file into the database when the backend exists (section 6, step 5), marking every account
   "must change password on first login".
5. Delete `private/roster-passwords.csv` after everyone has logged in and changed their password.

Resetting one student later: generate a new temporary password for them, set it in the database with "must change
password" turned on, and send it to them privately.

### Rules that keep this safe
- Roll numbers are guessable, so the **password is the only secret**: it must be random and unique (the tool does this). Do not use the same password for everyone or anything based on the roll number.
- The **forced change** means the CR's password is only valid until the student's first login.
- The backend must **limit failed attempts** (e.g. lock for a few minutes after 5 wrong tries). The browser cannot do this.
- Give the **same error** for unknown roll number and wrong password (the demo does; keep it that way).
- Never commit `private/`, `roster*.csv`, keys or exports. `.gitignore` already blocks the common names.

---------------------------------------------------------------------

## 6. Provider contract (what a real backend file must provide)

A provider is a plain object exported from its own file. All functions are `async`.

```js
export const myProvider = {
  name: "supabase",

  getSession(),                              // -> user | null        (called once on page load)
  signIn({ rollNo, password }),              // -> user               (rollNo arrives UPPERCASE, no spaces)
  signOut(),                                 // -> void
  changePassword({ current, next }),         // -> user               (checks `current`; clears mustChangePassword)
  updateDisplayName(name),                   // -> user               (trimmed own display_name; empty means roll-number fallback)
  onChange(callback),                        // callback(user|null) when the session changes elsewhere; RETURN an unsubscribe function

  // CR-only official attendance (authorization must also be enforced by the database):
  getSessionAttendance(sessionId),           // -> [{ id, rollNo, name, status, official }]
  saveSessionAttendance(sessionId, absentUserIds), // -> number of official personal records saved

  // CR-only live extra classes (public schedule read; authorization enforced in SQL):
  addExtraClass(input),                        // -> new UUID; input: date, course, start, end, note, trackerOnly
  deleteExtraClass(id),                        // -> void; idempotent

  // CR-only not-held classes and whole-day holidays:
  cancelClass({ date, course, note }),          // -> new UUID; course "*" or "" means whole day
  deleteCancellation(id),                       // -> void; restores matching schedule classes

  // Own-only private assessment results; no method accepts a target user ID:
  getAssessmentResult(assessment),              // legacy: "CT1" | "CT2" | "ALL" -> own subject grades + form metadata
  submitAssessmentMarks(assessment, marks, courses?), // legacy: exact active subject object
  getAssessmentWindows(),                       // legacy: -> [{ assessment, isOpen }]
  setAssessmentOpen(assessment, isOpen),        // legacy: active CR only -> void
  getAssessmentConfig(assessment),              // active CR only -> canonical active + inactive config rows
  updateAssessmentCourses(assessment, courses), // ordered [{ course, max_score }]; nonempty, active CR only -> void

  // Subject-wise result portal (migration 0010); still no target user ID:
  getResults(),                                 // -> { subjects: [{ course, short, stages[], total }] }
  saveSubjectMark(assessment, course, score, maximum), // one subject mark; active subject window required -> void
  getSubjectWindows(),                          // -> [{ assessment, course, isOpen }]
  setSubjectOpen(assessment, course, isOpen),   // active CR only -> void
  getAllMarks(),                                // active CR only -> [{ rollNo, marks: [{ assessment, course, score }] }]
  setStudentMark(rollNo, assessment, course, score, maximum), // active CR only; blank/null clears -> void

  // Online content publishing (migration 0012):
  getContent(),                                // public read -> { initialized, announcements, notes, links, archives, timetable }
  addContentItem(kind, item),                  // active CR only -> new id
  deleteContentItem(kind, id),                 // active CR only -> void
  setWeeklyTimetable(timetable),               // active CR only -> void
  clearWeeklyTimetable(),                      // active CR only -> void
  uploadContentFile(file, folder),             // active CR only -> public URL
  createPasswordResetCode(rollNo),             // active CR only -> { code, expiresAt, ttlMinutes } from the Edge Function

  // Own-only personal club pins; never accepts a target user ID or returns aggregate/admin data:
  getClubPins(),                              // -> string[] containing only the caller's canonical club IDs
  toggleClubPin(clubId),                      // -> { clubId, pinned }; active own profile only, database derives the owner

  // optional, only used if the matching switch in config.js is on:
  requestPasswordReset({ email }),           // resetMode: "email"    -> { sent: true }
  signUp({ name, rollNo, email, password }), // selfSignup: true      -> user
};
```

The club pin methods call **`get_my_club_pins()`** and **`toggle_club_pin(p_club_id)`** from migration 0009. Reads return only club ID strings; toggles return only `{ clubId, pinned }`. Authorization and ownership remain inside Postgres. The UI waits for the current account's read before showing persisted pins or allowing a write, performs optimistic toggles with rollback/retry, and refetches after account changes. General announcements tagged `clubs` are not club pins or club-feed data.

The Supabase `getAssessmentResult` implementation calls **`get_my_subject_grades` with only `p_assessment`**. Its normalized response contains `assessment`, `isOpen`, and `subjects`; every subject has exactly `assessment`, `course`, `score`, `maximum`, `percentage`, `studentCount`, `classAverage`, `rank`, `tiedWithYou`, `othersWithScore`, and `grade`. Scores/ranks are competition-ranked within that subject's active-student completion cohort. Missing own marks remain `null`, never fake zeroes, percentages, ranks or grades. Class counts/averages still describe other completed submissions without exposing their identities or raw marks.

For CT1/CT2, `marks` and `courses` are derived from those own subjects only: they preserve existing form prefill and current active maxima. ALL is read-only and does not synthesize stage prefill metadata. Legacy aggregate wrapper fields remain available to static callers but are `null` on new responses; **no total across subjects determines a rank or grade**. Cumulative subjects add only CT1 + CT2 scores for the same course when both stages are active, or use its single active stage. Each subject independently assigns S to the top 10%, A to the next 20%, B to the next 30%, and C to the remaining 40%; boundaries round up and boundary ties receive the higher grade. A normalized `D` is also permitted as a future fallback.

The **current student UI and admin results panel use migration 0010 instead**: `getResults()` returns six subjects, each with `stages` (per-exam `score`, `maximum`, `isOpen`, `studentCount`, `average`, `median`) and a `total` (`score`, `maximum`, `complete`, `average`, `median`, `studentCount`). `saveSubjectMark` saves exactly one subject mark and requires that subject's window to be open; the CR toggles windows with `setSubjectOpen`, reads every student's roll-number-only marks through `getAllMarks`, and can correct or clear any student's mark with `setStudentMark` from migration 0011 (allowed even while the window is closed). Averages and medians use submitted marks only, blanks stay `null` (never zero), and no rank, grade or leaderboard exists. The legacy 0008 grade methods remain for their tests and older callers.

Content publishing (migration 0012) uses `getContent()` for the public shape shared with `content.json`, and CR-only `addContentItem`, `deleteContentItem`, `setWeeklyTimetable`, `clearWeeklyTimetable`. `uploadContentFile` uploads directly to the public `content` Storage bucket with the CR's session; it validates 50 MB and a PDF/PPT/DOC/image MIME allowlist and returns the public URL. The browser never receives the service key or any GitHub credential.

Password reset (migration 0014 + the `reset-password` Edge Function): `createPasswordResetCode(rollNo)` returns a one-time 8-character code valid for 15 minutes; the student redeems it on `/reset` via `redeemPasswordReset({ rollNo, code, password })`. Only the SHA-256 hash is stored. The function holds the service key, verifies the CR for creation, allows the public redemption action, caps wrong attempts, and clears the forced-change flag after a successful reset.




`user` is exactly:
`{ id, name, rollNo, email, role, createdAt, mustChangePassword }` (`role` is `"student"` or `"cr"`; `email` may be `""`; `mustChangePassword` is a boolean).
**Never** put a password, hash or token in it: it is passed around the whole UI.

**Errors:** throw `new AuthError(code, "friendly message", optionalFieldName)` with a code from `errors.js`:

| code | when | field |
|---|---|---|
| `INVALID` | input rejected | the offending field, e.g. `"rollNo"` |
| `BAD_CREDENTIALS` | wrong roll number **or** password (one message for both); wrong `current` in changePassword | `"current"` for changePassword, none for sign-in |
| `EMAIL_TAKEN` | only for self sign-up | `"rollNo"` |
| `UNAVAILABLE` | network down, storage blocked | none |

If a field is named, the message shows under that input; otherwise at the top of the form. Map your service's own
errors onto these codes so the screens never change.

### Going live, step by step
1. **Choose a service.** The site is a static export on GitHub Pages (no server of its own), so use a hosted auth + database
   called straight from the browser. **Supabase** fits best (login + Postgres + row-level security, free tier); Firebase also works.
   A Google Sheet **cannot** do secure login.
2. **Create the accounts** from `private/roster-passwords.csv` using the service's *server-side* admin API/dashboard
   (that is the only place a service key is allowed to be used: on your computer, never in this repo or the website).
   Store the roll number as the username (e.g. as `<ROLL>@iceb.local` if the service insists on an email) and set
   the "must change password" flag.
3. **Write `src/lib/auth/supabaseProvider.js`** with the functions above (~70 lines): call the service, return users in the
   shape above, convert its errors into `AuthError`. Public project URL + public ("anon") key go in `NEXT_PUBLIC_...`
   environment variables in the GitHub Actions workflow. Those two are meant to be public; protection comes from step 5.
4. **Change one line in `provider.js`:** `export { supabaseProvider as auth } from "./supabaseProvider";`
5. **Turn on database rules (row-level security)** so a user can only touch their own rows, and add login attempt limiting.
6. **Keep student attendance read-only.** `src/lib/useAttendance.js` loads and caches marks for `userId`, exports backups, and saves only the student's warning threshold. The CR writes official records through the database-enforced attendance RPCs in migrations 0002/0003. Students may `SELECT` only their own marks and cannot insert, update, delete, import, or erase them.
7. `config.js`: `demoMode: false`, `demoSeed: false`. Delete `mockProvider.js`, `passwordHash.js`, `demoSeed.js` when nothing imports them.
8. Run the checklist in section 9.

---------------------------------------------------------------------

## 7. Security checklist for going live
- The browser is not trusted: **repeat every `validate.js` rule on the server/service**.
- Row-level rules protect data; hiding a button in React protects nothing.
- Keys meant to be public (anon/publishable) are fine in the page; **secret/service keys never go in this repo or the website**.
- The repo is **public**: no keys, no rosters, no password lists, no exports, ever.
- Passwords are hashed by the service; never log or store them yourself.
- The local admin tool (`ice-b-admin-next`) stays local-only and is not part of this login.

### What the demo does and does NOT do
Does: hashes passwords (salted PBKDF2-SHA256), normalises roll numbers, gives one error for unknown roll / wrong password,
forces the first-login change, syncs login/logout across tabs of the same browser.
Does **not**: share accounts between devices, limit guesses, survive "clear site data", or protect against someone with
dev-tools access on that computer. It exists to build and test the screens.

---------------------------------------------------------------------

## 8. Where things are saved (demo only)

| `localStorage` key | Contents |
|---|---|
| `iceb-auth-users-v2` | demo accounts (hashes only), created on first login of a seed student |
| `iceb-auth-session-v2` | who is logged in |
| `iceb-attendance-v1` | guest attendance marks |
| `iceb-attendance-v1:u:<userId>` | that account's attendance marks |
| `iceb-assessment-windows-v1` | demo CT1/CT2 submission windows (CT1 starts open, CT2 closed) |
| `iceb-assessment-marks-v1` | demo assessment marks keyed by account ID; only the signed-in account's raw marks are returned |
| `iceb-assessment-config-v1` | demo canonical CT1/CT2 subjects, maxima, active flags and order; unselected subjects keep raw marks |
| `iceb-club-pins-v1:<userId>` | only that signed-in demo account's sorted array of personal club ID strings |

Reset while testing: browser dev tools -> Application -> Local Storage -> delete the keys above.

---------------------------------------------------------------------

## 9. Manual test checklist (run after any change here)
1. Open Log in: it asks for **Roll number** and Password; there is no "Create an account".
2. Submit empty -> errors. Roll number `abc` -> "6-12 letters/digits".
3. `DEMO0001` + wrong password -> "Roll number or password is incorrect." An unknown roll number gives the **same** message.
4. `DEMO0001` / `Welcome-7421` -> **Choose your password** dialog appears with no X; Esc and clicking outside do nothing.
5. Try the same password again, a short one, a mismatch -> each rejected with a message.
6. Set a good password -> dialog closes, avatar shows initials.
7. Menu shows roll number, *My attendance*, *Change password*. Mark some classes in the tracker.
8. Log out. The old (CR) password now fails; the new password works and is **not** forced again. Marks are back.
9. *Change password* from the menu opens a form that **can** be closed.
10. `DEMO0002` is independent (also forced to change); **Log out instead** works.
11. Forgot password -> asks for the roll number and builds a pre-filled message to the CR (WhatsApp if configured, otherwise copy). No email is sent.
12. Phone width: header fits, dialog scrolls if needed.
13. In dev tools check `iceb-auth-users-v2` contains no plain password.

---------------------------------------------------------------------

## 10. Troubleshooting

| Problem | Likely cause |
|---|---|
| "This browser cannot do secure login" | page opened over plain `http://` (not localhost); use https |
| "Could not save: browser storage is blocked" | private mode / storage disabled |
| Login takes ~1 s | the password hash is deliberately slow (anti-guessing); normal |
| `useAuth() must be used inside <AuthProvider>` | a component is rendered outside `AuthRoot` (check `app/layout.jsx`) |
| Marks missing after login | each account has its own slot; guest marks can be copied once via the tracker banner |
| Roster tool says "already exists" | on purpose, so you do not regenerate passwords you already sent; use `--force` only if you mean it |
| Everything vanished | site data was cleared; use the tracker's **Backup -> Download** regularly while in demo |
