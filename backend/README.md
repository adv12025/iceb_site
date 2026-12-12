# ICE B Hub backend (built slowly, one stage at a time)

The website is static (GitHub Pages) so it has no server of its own. The backend is a hosted **Supabase** project
(login + Postgres database) that the website talks to directly. Everything that must be secure is enforced **inside the
database** (row-level security), because the browser can never be trusted.

> Status: **Stage 1 done, stage 2 code done and tested; waiting for you to connect the project** (runbook at the bottom).
> The website keeps using the demo login until the two public settings exist, so nothing changes on the live site by itself.

---------------------------------------------------------------------

## Roadmap

| Stage | What | Needs from you | Status |
|---|---|---|---|
| **1** | Database design (students, attendance) + security rules + automatic tests on a local throwaway database | nothing | **done** |
| **2** | Load the design into your Supabase project; CR script that creates the student accounts; website login switches to the real backend (`supabaseProvider.js`) | follow the runbook at the bottom (project is created) | **code done, your steps pending** |
| **3** | Attendance saved in the database per student (replaces browser-only storage); copy existing browser marks into the account | stage 2 | planned |
| **4** | CR tools: reset a student's password, announcements/notes/links stored in the database, an admin screen that works from your phone | stage 3 | planned |
| **5** | Hardening: login-attempt limits, backups, monitoring, remove all demo code and fake students | stage 4 | planned |

Each stage ends with: tests pass, docs updated, and the demo keeps working until you choose to switch.

---------------------------------------------------------------------

## Folder map

```
backend/
├── README.md                          this file
├── package.json                       npm test (everything) / npm run test:db / npm run test:provider
├── .env.example                       template for backend/.env.local (your secret key; git-ignored)
├── scripts/
│   ├── test-db.mjs                    builds a throwaway local Postgres, applies migrations, runs the tests, deletes it
│   ├── test-provider.mjs              tests the website's Supabase login code against a fake Supabase (no network)
│   ├── create-students.mjs            CR tool: creates accounts from your roster (dry run by default), resets one password
│   └── import-content.mjs             one-time content.json -> Supabase import (dry run by default)
└── supabase/
    ├── migrations/
    │   ├── 0001_identity_and_attendance.sql    identity + attendance tables (never edit an applied migration)
    │   ├── 0002_official_class_attendance.sql  CR daily absentee editor + official-record locks
    │   ├── 0003_student_attendance_view_only.sql removes every student attendance-mark write
    │   ├── 0004_extra_classes.sql             live CR-added one-off classes with public schedule reads
    │   ├── 0005_class_cancellations.sql       live not-held classes and whole-day holidays
    │   ├── 0006_assessment_results.sql        private CT1/CT2 marks, submission windows and legacy aggregate RPC
    │   ├── 0007_editable_assessment_courses.sql CR-editable active subjects and per-subject maxima
    │   ├── 0008_subject_relative_grades.sql   independent subject cohorts, ranks, ties and S/A/B/C grades
    │   ├── 0009_personally_pinned_clubs.sql   private own-account club pin set and secure toggle RPCs
    │   ├── 0010_subject_result_portal.sql     six-subject CT1/CT2/total portal, per-subject windows, median and CR marks table
    │   ├── 0011_cr_edit_student_marks.sql     CR correction/clear of any student subject mark (roll-number targeted)
    │   ├── 0012_content_publishing.sql        DB-backed notes/announcements/links/archive + weekly timetable, public read RPC
    │   ├── 0013_account_access_controls.sql   CR account list, promote/demote, disable/re-enable and password flag
    │   └── 0014_password_reset_codes.sql      hashed one-time reset codes (Edge Function only)
    ├── storage/
    │   └── content_bucket.sql                 public-read/CR-write Supabase Storage bucket (run after 0012)
    └── tests/
        ├── _supabase_stub.sql                  test-only imitation of Supabase's login tables (never run on real Supabase)
        ├── 0001_identity_and_attendance.test.sql   stage 1 identity and personal-row security tests
        ├── 0002_official_class_attendance.test.sql stage 2 CR saves and official-lock tests
        ├── 0003_student_attendance_view_only.test.sql final view-only and write-block tests
        ├── 0004_extra_classes.test.sql         public-read/private-write extra-class tests
        ├── 0005_class_cancellations.test.sql   holiday/cancellation authorization and restore tests
        ├── 0006_assessment_results.test.sql    stage gates, marks privacy and exact rank/tie tests
        ├── 0007_editable_assessment_courses.test.sql editor authorization, atomicity, soft deactivation and reactivation tests
        ├── 0008_subject_relative_grades.test.sql subject-local cohorts, exact cumulative sums and grade-boundary tests
        ├── 0009_personally_pinned_clubs.test.sql own-only pins, active profiles, isolation and secure toggle tests
        ├── 0010_subject_result_portal.test.sql per-subject windows, one-mark saves, median/total stats and CR marks-table tests
        ├── 0011_cr_edit_student_marks.test.sql CR-only edit/clear, closed-window corrections, roll targeting and range tests
        ├── 0012_content_publishing.test.sql public reads, CR-only writes, URL safety, timetable and archive tests
        ├── 0013_account_access_controls.test.sql CR-only account list, role/access changes, self-protection and flag tests
        └── 0014_password_reset_codes.test.sql hashed codes, RLS/no direct grants and account-cascade tests
```

## Run the tests (any time, nothing is installed or changed)

```
cd backend
npm run test:db          # or: node scripts/test-db.mjs
```
Needs PostgreSQL installed (it is on your PC: `C:\Program Files\PostgreSQL\18`). It starts a temporary database on port
54329, runs everything and deletes it. You should see `ALL DATABASE TESTS PASSED`. Run it after **any** change to a `.sql` file.

---------------------------------------------------------------------

## The database design (stage 1)

Nine tables, all with **row-level security ON**: personal rows stay private, and only public schedule fields for extras/cancellations are readable by visitors.

| Table | One row per | Who can do what |
|---|---|---|
| `profiles` | student | student: **read own row only**. Nobody but the CR's script (service role) can create or edit |
| `attendance_marks` | (student, class session) | student: **read own rows only**; no direct writes (including legacy rows). CR alone writes through secure RPCs. Status `P` present, `A` absent, `X` class not held |
| `attendance_settings` | student | student: read / save **own** attendance limit (50-100) |
| `extra_classes` | one-off class | anyone: read schedule fields only. CR alone adds/deletes through secure RPCs; audit fields stay private |
| `class_cancellations` | not-held course / whole-day holiday | anyone: read public declaration fields only. CR declares/restores through secure RPCs; audit fields stay private |
| `assessment_windows` | active CT submission window | signed-in users read only assessment/is_open. CR alone opens/closes through RPC |
| `assessment_courses` | configured subject in a stage | signed-in users read public config; active CR edits selection/maxima only through secure RPCs |
| `assessment_marks` | (student, subject, stage) | strictly own rows via RLS. CR/students write only their own complete subjects through the private RPC; no admin read/list access in the app |
| `club_pins` | (student, club ID) | active signed-in profile reads/toggles strictly their own pin set through 0009 RPCs; direct authenticated writes are denied; no counts or leaderboard |

`profiles` columns: `id` (matches the login account), `roll_no` (unique, 6-12 capital letters/digits), `name`, `email` (optional),
`role` (`student` or `cr`), `must_change_password` (true until the student picks their own password), `created_at`.

### CR official attendance (migrations 0002 and 0003)

At `/admin`, the CR chooses a date and scheduled/extra class, then ticks only absentees. One atomic RPC saves `A` for those accounts and `P` for every other current profile. Reopening the same class loads the saved list so it can be corrected and saved again. Students see their records in a completely view-only personal tracker; migration 0003 removes direct student writes even for legacy unofficial rows and past self-marks. Unrecorded classes stay unrecorded until the CR submits them. The roster RPC never exposes students' unofficial marks. Run the migration-stage database tests after every SQL change.

### Live extra classes (migration 0004)

The `/admin` **Schedule editor → Extra classes** form creates one-off classes on any valid date with a course, start/end time, optional note, and an attendance-only visibility flag. Public visitors and students read only schedule fields through RLS. CR-only RPCs normalize input, block duplicate slots, and add/remove rows without exposing audit fields. The hub and admin merge these with existing static schedule changes. Extras become attendance sessions even on weekends, holidays, assessment days, or dates with no regular timetable; students still cannot add or delete them.

### Not-held classes and holidays (migration 0005)

The **Schedule editor** also declares individual courses not held or an entire day a holiday (`course = '*'`). CR-only RPCs validate and create declarations; public fields merge into the same live schedule as extra classes. Matching regular/extra sessions are excluded from attendance and public schedule calculations, including extras on a holiday. The student calendar/day view identifies whole-day holidays. Removing a live declaration restores the previously excluded timetable entries without deleting historical attendance records.

### Private assessment results (migration 0006)

CT1 initially contains five subjects worth **110 total**; CT2 repeats those maxima and adds **Energy and Environmental Engineering (50)** for **160 total**. Their configured cumulative maxima initially sum to **270**. `is_active` was added to profiles; roll `107125028` alone is set inactive during this migration. Students write only their own complete stage marks while that stage is open, through a security-definer RPC that validates every required course atomically. The legacy `get_my_assessment_result` aggregate RPC never accepts a target user ID. Students see only their own raw marks, and the CR interface never queries a leaderboard. The current student results UI uses migration 0010's subject-wise portal; these legacy aggregates remain for their tests and older callers.

### Editable assessment courses (migration 0007)

Active CRs can read every canonical subject (including inactive rows), select a nonempty subset and set finite maxima greater than zero and at most 1000. A valid save updates selection/order/maxima atomically and closes that stage until deliberately reopened. Unselected subjects are soft-deactivated, preserving their raw marks and previous maximum for later reactivation. Public result wrappers derive active `courses` and current maxima from returned subjects only. For cumulative results, each course requires only its own currently active CT1/CT2 stage entries, not completion of unrelated subjects. The editor remains privacy-safe and never reads student names or marks.

### Subject-wise relative grades (migration 0008)

`get_my_subject_grades(p_assessment)` accepts exactly CT1, CT2 or ALL and returns only `{ assessment, isOpen, subjects }`. Every active course is an independent class: its `studentCount` and `classAverage` include active students who completed that course alone, and its own score, percentage, competition `rank`, `tiedWithYou` and `othersWithScore` describe only the caller. Missing caller marks return null rank-like fields without hiding the course's other aggregate statistics. No other student's identity or raw row is returned.

ALL groups required stages by course and sums raw CT1 + CT2 marks only within that course; a course active in just one stage uses that stage alone. An incomplete same-course pair is unrecorded even when other courses are complete. There is **no all-subject combined-total ranking**. Relative grades use competition position and ceil-rounded cohort boundaries: S = top 10%, A = next 20%, B = next 30%, C = remaining 40%; ties receive the higher boundary grade, with D retained as a future fallback. The frontend and browser demo use this same contract, derive stage form prefill/current maxima from returned subjects, and render independent subject cards.

### Personally pinned clubs (migration 0009)

`get_my_club_pins()` returns only the active caller's canonical `[{ club_id }]` entries, while `toggle_club_pin(p_club_id)` returns `{ club_id, pinned }`. The RPCs derive ownership from `auth.uid()` and validate active profiles before every read or write. RLS permits no direct authenticated table writes, and there is deliberately no admin aggregate, popularity count or leaderboard. The public club/advisor directory remains static in `src/data/clubs.js`; this table stores personal pins only, not announcements or contact data.

The migration is **safe to rerun** after a `42P07 relation already exists` error. It skips creating an existing table, replaces only its own select policy and function definitions, and preserves saved pins; never drop the existing table to clear that error. The database tests explicitly rerun the migration with existing pin rows.

### Subject-wise result portal (migration 0010)

All six subjects — Maths, Physics, Civil, Mechanical, CS and Energy — now exist in both CT1 and CT2, each with a CR-editable maximum (Energy adds 50 to CT1 as well; the initial configured total becomes **320** across both stages). `assessment_subject_windows` stores one open/closed flag per subject+exam; `set_subject_window(p_assessment, p_course, p_open)` is CR-only and `submit_subject_mark(p_assessment, p_course, p_score)` saves exactly one mark after checking that subject's window and maximum.

`get_my_result_portal()` returns every active subject with:

- `stages.CT1` / `stages.CT2`: own `score`, `maximum`, `isOpen`, `studentCount`, `average` and `median`
- `total`: own CT1+CT2 `score`, `maximum`, and total `average`/`median`/`studentCount` over students who saved **both** stages

Averages and medians use submitted marks only (blank is not zero), and no rank, grade, tie or other student's raw mark is returned. `get_all_assessment_marks()` is CR-only and returns each active account's roll number plus saved marks — never names, emails or auth IDs. Saving a stage's subject configuration closes all of that stage's subject windows. The browser demo implements the same behaviour in `localStorage`.

### CR edits student marks (migration 0011)

`set_student_mark(p_roll_no, p_assessment, p_course, p_score)` is active-CR-only and targets one active student by roll number — it never accepts an auth UUID. It validates the active subject and maximum, then upserts the mark; a `null` score deletes that student's saved mark for the subject/exam. Corrections are allowed even while the subject window is closed, because the CR is fixing data rather than entering it as a student. The admin **Student marks** table uses this RPC with a per-row Save button; blank + Save clears the mark.

### Online content publishing (migration 0012)

`content_items` stores four kinds — `note`, `announcement`, `link`, `archive` — as validated JSON, and `content_settings` stores the optional weekly timetable override. Public readers call **`get_public_content()`** (anonymous execute) and receive the same shape the site already understood: `announcements`, `notes`, `links`, `archives`, `timetable` plus an `initialized` flag. All writes are active-CR-only: `add_content_item(kind, data)`, `delete_content_item(kind, id)`, `set_weekly_timetable(tt)` and `clear_weekly_timetable()`. URLs are restricted to `http(s)://` or `files/…`, so `javascript:`/`data:` links cannot be published. The admin **Content** tab publishes instantly; no git push or local server is involved.

Files are uploaded from the browser straight to the **`content` Supabase Storage bucket** (`backend/supabase/storage/content_bucket.sql`): public read, CR-only insert/update/delete, 50 MB limit and a PDF/PPT/DOC/image MIME allowlist. The service key and GitHub token are never in the site. The site starts with the static `content.json` and switches to the database copy only after `content_initialized` is set by `node scripts/import-content.mjs --apply`, so the migration cannot blank the site by accident.

Run order for an existing project:

1. Apply `0012_content_publishing.sql` in the Supabase SQL Editor.
2. Run `content_bucket.sql` (creates the bucket and policies).
3. In `backend`: `node scripts/import-content.mjs` (dry run) then `--apply`.
4. Deploy the updated site.

### Account access controls (migration 0013)

`list_students()` is active-CR-only and returns every profile's roll number, optional nickname, role, active flag and forced-change flag — no emails or auth IDs. `set_student_role(roll, role)` promotes/demotes another account, `set_student_active(roll, active)` disables or re-enables it, and `set_student_must_change(roll, flag)` controls the first-login password change. A CR cannot demote or disable their own account, so the class always keeps an admin. A disabled profile cannot log in: the site rejects the session, and every RPC independently checks `is_active`, so existing tabs lose write access immediately. New accounts and password resets still run from `backend/scripts/create-students.mjs` because they need the Supabase service key.

### One-time password reset codes (migration 0014 + Edge Function)

The CR clicks **Create reset code** on an account. The **`reset-password` Edge Function** verifies the caller is an active CR, makes an 8-character code, stores only its SHA-256 hash in `password_reset_codes` (15-minute expiry, single use, 5 wrong attempts), and returns the plain code once. The student opens `/reset`, enters roll + code + new password; the same function validates the hash and sets the password with the Auth admin API, then clears the forced-change flag. The service key exists only inside the function — never in the browser, the repository or the site bundle.

Deployment (one time):

1. Apply `0014_password_reset_codes.sql` in the Supabase SQL Editor.
2. Supabase Dashboard → **Edge Functions** → **Create function** → name `reset-password` → paste `backend/supabase/functions/reset-password/index.ts` → Deploy. (CLI: `supabase functions deploy reset-password`.)
3. In the function settings, disable **Verify JWT** for this function; the code does its own CR/role check for `create` and the `reset` action is intentionally public. `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are provided to Edge Functions by default.
4. Test: create a code for a test roll, open `/reset/?` through the site, and set a new password.

The PC script `create-students.mjs --reset` remains as a fallback if the Edge Function is unavailable.





### How "username = roll number" works
Supabase Auth wants an email. Each student's account email is **`<roll number in lowercase>@iceb.local`** (not a real mailbox, never
emailed). The website turns the roll number they type into that address behind the scenes. Their real roll number is stored in `profiles.roll_no`.

### The forced password change is enforced by the database
A trigger clears `must_change_password` **only when the password hash really changes**. A student cannot switch it off by
calling something, and the website cannot lie about it. When the CR resets a student's password the same trigger would clear the flag,
so the reset script must set it back to `true` **after** setting the temporary password (the tests document this).

### What the tests prove (35 checks)
- a student sees only their own profile and attendance; cannot read, edit or delete another student's rows; cannot hand a row to someone else
- a student cannot make themselves CR, switch off the forced change, or create/delete profiles
- an anonymous visitor (not logged in) can read and write nothing
- bad data is refused (wrong roll-number shape, status other than P/A/X, malformed session id, limit outside 50-100, duplicates)
- the 600-row cap works
- a student can edit only their own optional nickname; no real name or email is stored
- the flag clears only on a real password change; deleting an account removes all its data

I also checked the tests themselves work: deliberately loosening one rule made them fail, then I restored it.

### What the database does NOT do (so you know the limits)
- It does not limit how many wrong passwords someone tries (Supabase Auth has built-in per-IP rate limits; stricter per-account lockout is stage 5).
- It cannot prove a roll number belongs to the person. That is why the first password is random, unique and sent privately by you.

---------------------------------------------------------------------

## Stage 2 runbook: connect your Supabase project (do these in order)

All code for this stage is written and tested without your project (`npm test` in this folder: 35 database checks + 30 login-logic checks).
What is left is the part only you can do, because it touches your account and your secret key. **Use FAKE pilot students first.**

### A. Load the design into your project
1. Supabase dashboard -> your project -> left menu **SQL Editor** -> **New query**.
2. Apply `backend/supabase/migrations/0001_identity_and_attendance.sql`, `0002_official_class_attendance.sql`, `0003_student_attendance_view_only.sql`, `0004_extra_classes.sql`, `0005_class_cancellations.sql`, `0006_assessment_results.sql`, `0007_editable_assessment_courses.sql`, `0008_subject_relative_grades.sql`, `0009_personally_pinned_clubs.sql`, `0010_subject_result_portal.sql`, `0011_cr_edit_student_marks.sql`, `0012_content_publishing.sql`, `0013_account_access_controls.sql`, and `0014_password_reset_codes.sql` **in that order**; then run `backend/supabase/storage/content_bucket.sql` once and deploy the `reset-password` Edge Function. Open each in Notepad or VS Code, copy everything, paste it into the editor, and click **Run**. On an existing project, run only the migrations not applied previously (never re-run an applied migration).
3. You should see "Success" after each migration. Migration 0002 enables daily attendance recording; 0003 makes students view-only; 0004 enables live extras; 0005 enables not-held classes and holiday declarations; 0006 enables private CT marks; 0007 enables CR-editable subjects and maxima; 0008 enables independent subject ranks and relative grades; 0009 enables own-account personal club pins; 0010 enables the six-subject CT1/CT2/total portal with per-subject windows and medians; 0011 lets the CR correct or clear any student's mark; 0012 + storage add online content publishing and file uploads; 0013 adds online role/access controls; 0014 adds one-time reset codes. Then open **Table Editor**: thirteen tables (`profiles`, `attendance_marks`, `attendance_settings`, `extra_classes`, `class_cancellations`, `assessment_windows`, `assessment_courses`, `assessment_marks`, `assessment_subject_windows`, `club_pins`, `content_items`, `content_settings`, `password_reset_codes`), each marked **RLS enabled**. If something errors, send me the red message. After 0012, run `node scripts/import-content.mjs` then `--apply` in `backend` to copy the current `content.json` into the database.

### B. Put your secret settings on your PC (never in chat or git)
1. Copy `backend/.env.example` to `backend/.env.local`.
2. Fill in `SUPABASE_URL` (Project Settings -> API) and `SUPABASE_SECRET_KEY` (the **secret / service_role** key). Save. This file is git-ignored.

### C. Create fake pilot students
1. In the repo root create `private/roster.csv` (the `private` folder is git-ignored):
   ```
   rollNo,name,email
   PILOT0001,anything,
   PILOT0002,anything,
   PILOT0003,anything,
   ```
2. In the repo root run `node scripts/make-roster.mjs` -> writes `private/roster-passwords.csv` (a random first password each).
3. In this `backend` folder run `node scripts/create-students.mjs` (**dry run**, touches nothing). If it looks right:
   `node scripts/create-students.mjs --apply` and type `yes`.
4. Check: dashboard -> **Authentication -> Users** shows `pilot0001@iceb.local` etc.

### D. Try the real login on your own PC
1. In the repo root copy `.env.example` to `.env.local` and fill the **Project URL** and **publishable key** (both public).
2. Run `npm run dev`, open http://localhost:3000, click **Log in**.
3. Roll number `PILOT0001`, password from `private/roster-passwords.csv`. You must be forced to choose a new password. The yellow "Demo" notices must be gone.
4. Log out and in with the new password. Check **Authentication -> Users** still shows one user.
5. Reset test: `node scripts/create-students.mjs --reset PILOT0001` prints a new temporary password; log in with it; you must be forced to change again.

### E. Put it on the live site (only after D works)
GitHub repo -> **Settings -> Secrets and variables -> Actions -> Variables** tab -> add `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` (public values, so Variables not Secrets is fine). The deploy workflow passes them to the build; with them empty the site stays on the demo. Then push.

**Only after the pilot passes, for the real class:** replace `private/roster.csv` with the real list, run `node scripts/make-roster.mjs --force` (the pilot passwords are no longer needed, so overwriting is fine), then `node scripts/create-students.mjs` (dry run) and `--apply`. Finally delete the three PILOT users in the dashboard (**Authentication -> Users**).

### Keys: which is which
| Key | Where it may live | Why |
|---|---|---|
| Project URL, publishable (anon) key | the website, GitHub Variables, root `.env.local` | public by design; the database rules protect the data |
| secret / service_role key, database password | **only** `backend/.env.local` on your PC | bypasses all protection; leaking it = losing the database |

`.env*`, `private/` and `roster*.csv` are in `.gitignore`. Check `git status` before every commit anyway.

### What gets stored online (privacy)
Roll number + a random internal id + a salted password hash (Supabase hashes it) + your attendance marks (+ an optional nickname the student types).
**Not stored online:** real names, emails, phone numbers. Names stay in your private `roster.csv` on your PC.
