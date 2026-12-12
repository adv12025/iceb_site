# ICE B Hub: where to edit what

More detail: `docs/AUTH.md` (login system) and `backend/README.md` (database + roadmap).

Everything lives in `src/`. Each file does one job.

## Content you change often (no coding)
Use the admin tool (`ice-b-admin-next\Admin.bat`) for announcements, notes, links, schedule changes and the weekly timetable. It writes `src/data/content.json` and publishes.

## Built-in content (edit by hand, then push)
| What | File |
|---|---|
| Site title, subtitle, footer contact, WhatsApp link, Google Sheet ID | `src/data/site.js` |
| Built-in announcements, shared announcement types/campus groups, optional `clubId` and public `achievements` | `src/data/announcements.js` |
| Official club names/categories/advisor contacts and notice metadata | `src/data/clubs.js` |
| Official short profiles, focus areas and safe NITT / officially linked sources for each club; three unprofiled clubs stay explicitly unconfirmed | `src/data/club-profiles.js` |
| Subjects and notes slots per semester | `src/data/notes.js` |
| Optional CT1/CT2 + unit mapping for existing note IDs | `src/data/note-groups.js` |
| Quick links (portals etc.) | `src/data/links.js` |
| Default weekly timetable, period times, faculty names | `src/data/timetable.js` |
| Academic calendar (holidays, assessments, last class day, attendance limit) | `src/data/academic-calendar.js` |
| Things added from the admin (do not edit by hand) | `src/data/content.json` |

## Page layout (`src/components/`)
| What you see | File |
|---|---|
| Whole page, wires everything together | `Hub.jsx` |
| Top bar (logo, menu, dark mode button) | `Header.jsx` |
| Menu links + section icons | `nav.jsx` |
| Big title + search box | `Hero.jsx` |
| Minimal Campus Life text tabs (Clubs, Sports, Fests, Cultural events, Hackathon) sharing one scrollable, border-separated feed; per-post Achievements + Club Space text link | `ClubSportsPanel.jsx` |
| Public **Club Space** at `/clubs/`: separate favourites shelf, official profile links, advisor details and club-only feeds | `clubs/ClubDirectory.jsx`, `clubs/ClubDetailsModal.jsx`, `clubs/ClubVisuals.jsx` |
| **Your favourites** shelf (not a filter), database/browser pin actions and account-safe loading | `clubs/FavouritesShelf.jsx`, `clubs/ClubPinButton.jsx`, `lib/useClubPins.js` |
| Footer | `Footer.jsx` |
| Background glow | `Background.jsx` |
| Announcement cards | `Announcements.jsx` |
| Notes section: filters + list of subjects | `Notes.jsx` |
| Quick Links section | `Links.jsx` |
| Shared bits (section heading, filter chips, helpers) | `ui.jsx` |

### Schedule section
| What you see | File |
|---|---|
| Floating circular schedule button + collapsible glass panel | `ScheduleDock.jsx` |
| Decides what is on now / next, assembles the 3 parts | `Schedule.jsx` |
| Cards: Happening now, Next class, Extra classes | `schedule/NowCards.jsx` |
| "Today" list | `schedule/TodayBox.jsx` |
| Weekly grid (desktop) + day-tab agenda cards (mobile) | `schedule/TimetableGrid.jsx`, `schedule/MobileTimetable.jsx` |
| Small card/label pieces | `schedule/parts.jsx` |
| The logic (today's classes, next class, extras, IST time) | `lib/schedule.js` |

### Login and admin (accounts made by the CR, username = roll number; Supabase live mode + browser demo): full guide in `docs/AUTH.md`
| What you see / change | File |
|---|---|
| Rules: allowed email domain, roll number, password length, demo flag | `lib/auth/config.js` |
| Form checks | `lib/auth/validate.js` |
| Which backend is used (the ONE switch) | `lib/auth/provider.js` |
| Demo backend (browser only) | `lib/auth/mockProvider.js` |
| FAKE demo students (never real ones; repo is public) | `lib/auth/demoSeed.js` |
| Forced first-login password change form | `components/auth/ChangePasswordForm.jsx` |
| Makes unique random first passwords for the class (local, git-ignored output) | `scripts/make-roster.mjs` |
| App-wide login state, `useAuth()` | `lib/auth/AuthContext.jsx` |
| The dialog + auth/password forms | `components/auth/AuthModal.jsx`, `LoginForm.jsx`, `SignupForm.jsx`, `ForgotForm.jsx` |
| Display-name and password settings | `components/auth/UserSettings.jsx` |
| Top-bar Log in / avatar menu + Attendance / Results / Settings entries | `components/auth/UserMenu.jsx` |
| CR account list, make/remove class rep, disable/enable access, force password change | `components/admin/AdminDashboard.jsx`, `components/admin/StudentCard.jsx`, `backend/supabase/migrations/0013_account_access_controls.sql` |
| One-time reset codes: CR button, public `/reset` page, Edge Function, hashed codes table | `components/admin/StudentCard.jsx`, `app/reset/page.jsx`, `lib/auth/resetCode.js`, `backend/supabase/functions/reset-password/index.ts`, `backend/supabase/migrations/0014_password_reset_codes.sql` |

### Attendance tracker (view-only for students; all records managed by the CR)
| What you see | File |
|---|---|
| The "Attendance" buttons (top bar + under the search box) | `attendance/TrackerButton.jsx` |
| Full-screen page the buttons open (Esc / Back closes, `#attendance` link) | `attendance/TrackerModal.jsx` |
| Wires the tracker together | `Attendance.jsx` |
| Demo notice (delete when login arrives) | `attendance/DemoBanner.jsx` |
| 4 headline numbers | `attendance/Summary.jsx` |
| View one day's recorded classes (Present / Absent / Not held); no student editing | `attendance/DayMarker.jsx` |
| Month calendar | `attendance/CalendarGrid.jsx` |
| Per-subject bars + advice | `attendance/SubjectStats.jsx` |
| "Coming up" list | `attendance/KeyDates.jsx` |
| Download-only backup + attendance warning limit | `attendance/DataTools.jsx` |
| All the maths (sessions, %, how many you can miss) | `lib/attendance.js` |
| View-only personal loader/cache + warning threshold preference | `lib/useAttendance.js`, `lib/attendanceRemote.js` |
| CR date/class/absentee editor in `/admin` | `components/admin/AttendanceAdmin.jsx` |
| CR live one-off extra-class creator/remover in `/admin` | `components/admin/ExtraClassesAdmin.jsx` |
| CR not-held classes, whole-day holidays, and restoration | `components/admin/CancellationAdmin.jsx` |
| Live extra/cancellation loading, validation, and hub/admin schedule merge | `lib/extraClasses.js`, `lib/useExtraClasses.js` |
| Browser-only mirror of official records for demo mode | `lib/officialAttendance.js` |
| Full-class CR RPCs + final student read-only database enforcement | `backend/supabase/migrations/0002_official_class_attendance.sql`, `0003_student_attendance_view_only.sql` |
| Live extra-class table + CR-only add/delete RPCs | `backend/supabase/migrations/0004_extra_classes.sql` |
| Live not-held/holiday declarations + secure restoration | `backend/supabase/migrations/0005_class_cancellations.sql` |

### Private assessment results
| What you see / change | File |
|---|---|
| Default all six CT1/CT2 subjects and maxima (160 / 160 / cumulative 320), dynamic active-config validation, subject portal normalization and single-mark validation | `lib/assessment.js` |
| Top-left **My results** button + full-screen results page (`#results`, Esc / Back closes) | `components/Header.jsx`, `components/results/ResultsButton.jsx`, `components/results/ResultsModal.jsx` |
| Subject-wise loading, per-subject CT1/CT2 inputs, draft preservation, save and refresh behaviour | `components/results/Results.jsx` |
| Six subject cards with CT1, CT2, total, own mark, maximum, class average, median and submitted count (no rank/grade) | `components/results/SubjectGrades.jsx` |
| CR-only **Results & subject windows** per-subject open/close switches, editable student roll-number marks table (sortable by roll, CT1, CT2 or total) and active-subject/maxima controls | `components/admin/AssessmentResultsAdmin.jsx` |
| Subject portal, per-subject submission, CR marks read/edit RPCs; legacy 0006/0008 aggregates stay for older tests | `lib/auth/supabaseProvider.js`, `backend/supabase/migrations/0010_subject_result_portal.sql`, `0011_cr_edit_student_marks.sql` |

### Content publishing (online admin)
| What you see / change | File |
|---|---|
| Admin **Content** tab: announcements, notes/PPT upload, links, weekly timetable, archive | `components/admin/content/ContentAdmin.jsx` |
| Public live reads with static `content.json` fallback | `lib/liveContent.js`, `lib/useLiveContent.js` |
| Notes/announcements/links/archive + timetable tables, public read RPC, CR-only write RPCs | `backend/supabase/migrations/0012_content_publishing.sql` |
| Public-read / CR-only-upload `content` Storage bucket | `backend/supabase/storage/content_bucket.sql` |
| One-time import of the current `content.json` | `backend/scripts/import-content.mjs` |
| Live content drives the hub, archive and club announcements | `components/Hub.jsx`, `app/archive/page.jsx`, `components/clubs/ClubDirectory.jsx` |

The old `ice-b-admin-next` app is no longer needed for notes/announcements/links/timetable/archive. It can stay as a local backup, but publishing happens in `/admin` → **Content**.

### Notes section (dropdown inside dropdown)
Subject dropdown > one dropdown per kind (Slides, Notes, PYQs...) > files. Slides/Notes always expose separate CT1 (default), CT2, and End Sem tabs with unit groups inside. Existing untagged material starts in CT1; assign CT2 on new uploads or map existing IDs in `src/data/note-groups.js`. PYQs are split by exam.
| What you see | File |
|---|---|
| One subject dropdown (name, code, count badges) | `notes/SubjectCard.jsx` |
| One kind dropdown inside it (Slides / PYQs / ...) | `notes/TypeGroup.jsx` |
| One file row | `notes/ItemLink.jsx` |
| Kinds, icons, order, PYQ exam grouping, title shortening | `notes/kinds.js` |

To add a new kind (e.g. "tutorial"): add one line to `KINDS` in `notes/kinds.js`. Unknown kinds still show up under their own name.

## Other
- `lib/content.js`: merges built-in data + admin content (+ optional Google Sheet). Club feeds match `announcement.clubId === club.id` exactly; an announcement tagged only `clubs` remains general. Sheets may supply `clubId`, `achievements`, `eventDate`, `eventTime`, `venue`, `contacts` and `linkLabel` columns without creating a new announcements database.
- `app/globals.css`: shared palette and theme. `app/layout.jsx`: page title / fonts.
- **Visual direction:** neutral white/off-white surfaces and charcoal text with one restrained blue accent in light mode; black surfaces with bluish text/accents in dark mode. `Background.jsx` retains only a subtle blue ice-cube motif, not animated wallpapers or full-screen glows. Prefer thin borders, modest headlines, small/static controls and quiet shadows over nested glass panels, rainbow gradients, oversized icons and hover lift.
- Useful status colours (attendance warnings, errors, grades, pending updates) remain meaningful and accessible, distinct from decorative category colours. Do not flatten the meaning of these states for aesthetics.
- Colours and spacing are Tailwind classes written directly in each component. Keep the theme quiet across public pages, Clubs, notes/archive, schedule/results, and account dialogs—not just the Campus Life component.
