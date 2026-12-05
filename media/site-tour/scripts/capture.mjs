import { chromium } from "playwright";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { TIMETABLE } from "../../../src/data/timetable.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const TOUR = resolve(HERE, "..");
const CAPTURES = join(TOUR, "captures");
const WORK = join(TOUR, "work");
const VIEWPORT = { width: 1280, height: 720 };
const ACCOUNTS = "iceb-auth-users-v2";
const SESSION = "iceb-auth-session-v2";

const wait = (page, ms = 900) => page.waitForTimeout(ms);
const assert = (condition, message) => { if (!condition) throw new Error(message); };

/* These are the intentionally public, fake accounts in demoSeed.js.
   The controller refuses to capture if it cannot see the demo notice. */
async function login(page, base, roll, firstPassword) {
  await page.goto(`${base}/`, { waitUntil: "domcontentloaded" });
  const topBar = page.locator("header").filter({ has: page.locator('nav[aria-label="Sections"]') });
  await topBar.getByRole("button", { name: "Log in", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Log in", exact: true });
  await dialog.getByText("Accounts are saved only in this browser", { exact: false }).waitFor({ timeout: 20000 });
  await dialog.getByLabel("Roll number", { exact: true }).fill(roll);
  await dialog.getByLabel("Password", { exact: true }).fill(firstPassword);
  await dialog.getByRole("button", { name: "Log in", exact: true }).click();
  const forced = page.getByRole("dialog", { name: "Choose your password", exact: true });
  await forced.waitFor();
  await forced.getByLabel("Password your CR sent", { exact: true }).fill(firstPassword);
  await forced.getByLabel("New password", { exact: true }).fill(`${roll}-Tour-Password-2026`);
  await forced.getByLabel("Confirm new password", { exact: true }).fill(`${roll}-Tour-Password-2026`);
  await forced.getByRole("button", { name: "Save password", exact: true }).click();
  await forced.waitFor({ state: "detached" });
  await topBar.getByRole("button", { name: "Account menu", exact: true }).waitFor();
}

async function signOut(page) {
  await page.getByRole("button", { name: "Account menu", exact: true }).click();
  await page.getByRole("menuitem", { name: "Log out", exact: true }).click();
  await page.getByRole("button", { name: "Log in", exact: true }).waitFor();
}

async function localState(page) {
  return page.evaluate(() => Object.fromEntries(Object.entries(localStorage)));
}

/* A single sample attendance save is performed through the real CR UI in the
   isolated demo browser. Additional clearly-labelled demo observations populate
   the calendar so the recording is useful without any real student records. */
async function prepareCrAttendance(page, base) {
  await page.goto(`${base}/admin/`, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Daily class attendance", exact: true }).waitFor();
  const section = page.locator("section").filter({ has: page.getByRole("heading", { name: "Daily class attendance", exact: true }) });
  await section.locator('input[type="checkbox"]').first().waitFor({ timeout: 20000 });
  await section.getByRole("button", { name: "Save official attendance", exact: true }).click();
  await section.getByText(/Students can no longer edit this class record/).waitFor();
}

function sampleAttendance(accounts, previous) {
  const first = Object.values(accounts).find(user => user.rollNo === "DEMO0001");
  const second = Object.values(accounts).find(user => user.rollNo === "DEMO0002");
  const cr = Object.values(accounts).find(user => user.rollNo === "CR0001");
  assert(first && second && cr, "Demo profiles were not created.");
  const records = { ...previous };
  const dates = ["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03"];
  const weekdays = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  for (const [dateIndex, date] of dates.entries()) {
    const weekday = weekdays[new Date(`${date}T00:00:00Z`).getUTCDay()];
    for (const [index, row] of (TIMETABLE[weekday] || []).entries()) {
      const id = `${date}|${row.start}|${row.course}`;
      const firstMissed = (dateIndex === 0 && index === 0) || (dateIndex === 2 && index === 1);
      const secondMissed = dateIndex === 1 && index === 0;
      records[id] = {
        date,
        savedAt: `${date}T18:00:00.000Z`,
        savedBy: cr.id,
        marks: {
          [first.id]: firstMissed ? "A" : "P",
          [second.id]: secondMissed ? "A" : "P",
          [cr.id]: "P",
        },
      };
    }
  }
  return records;
}

function openingPage(closing = false) {
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    *{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;overflow:hidden}
    body{font-family:"Segoe UI",Arial,sans-serif;color:#102c4d;background:
    radial-gradient(circle at 10% 5%,#ccefff 0,transparent 35%),
    radial-gradient(circle at 90% 90%,#c9dcff 0,transparent 40%),#f7fcff}
    main{height:100%;padding:72px 82px;display:flex;flex-direction:column;position:relative}
    .brand{display:flex;align-items:center;gap:13px;font-size:18px;font-weight:800;letter-spacing:.06em}
    .ice{display:grid;place-items:center;width:50px;height:50px;border-radius:15px;color:white;
    background:linear-gradient(145deg,#139eda,#1764c0);box-shadow:0 15px 38px #0278c33d;font-size:13px}
    .eyebrow{margin-top:${closing ? 85 : 76}px;font-size:13px;letter-spacing:.24em;color:#1680c1;font-weight:800;text-transform:uppercase}
    h1{font-size:${closing ? 61 : 66}px;line-height:1.06;letter-spacing:-.045em;margin:21px 0 19px;max-width:1000px}
    h1 em{font-style:normal;color:#1178b8}.sub{color:#49687f;font-size:22px;line-height:1.6;max-width:820px}
    .features{display:flex;gap:10px;flex-wrap:wrap;margin-top:35px}
    .features span{padding:11px 16px;border-radius:13px;border:1px solid #bdddf1;background:#ffffffc9;
    color:#1e618b;font-size:15px;font-weight:650;box-shadow:0 9px 24px #267ea811}
    .foot{margin-top:auto;display:flex;justify-content:space-between;align-items:center;font-size:14px;color:#648196}
    .line{width:180px;height:4px;background:linear-gradient(90deg,#18a5de,#5678df);border-radius:8px;margin-bottom:15px}
    .cube{position:absolute;right:78px;top:116px;width:145px;height:145px;border:1px solid #fff9;
    border-radius:33px;transform:rotate(16deg);background:linear-gradient(145deg,#fff9,#8bd0f64b);
    box-shadow:inset 0 0 30px #fff9,0 30px 80px #1888d225;backdrop-filter:blur(10px)}
    .cube.two{right:208px;top:230px;width:88px;height:88px;border-radius:24px;transform:rotate(-14deg);opacity:.8}
  </style></head><body><main><div class="cube"></div><div class="cube two"></div>
    <div class="brand"><span class="ice">ICE</span> ICE B HUB</div>
    <div class="eyebrow">${closing ? "Everything in one place" : "A space for your semester"}</div>
    <h1>${closing ? "Plan. Track. Learn.<br><em>Stay connected.</em>" : "Your class day,<br><em>beautifully organised.</em>"}</h1>
    <p class="sub">${closing ? "A calmer way to keep up with the work, the people and the moments that make the semester yours." : "From the next class to your private results, find what you need without hunting across chats and spreadsheets."}</p>
    <div class="features">${(closing ? ["Official attendance", "Private subject results", "Clubs & connections"] : ["Class schedule", "Study material", "Private results", "Clubs & campus life"]).map(item => `<span>${item}</span>`).join("")}</div>
    <div class="foot"><div><div class="line"></div><b>ICE B HUB · FEATURE TOUR</b></div><span>Private screens use clearly labelled demo data.</span></div>
  </main></body></html>`;
}

export async function captureTour(base) {
  await mkdir(CAPTURES, { recursive: true });
  await mkdir(WORK, { recursive: true });
  /* Use the full downloaded Chromium (including Playwright's new headless mode),
     rather than requiring the optional separate headless-shell download. */
  const browser = await chromium.launch({ headless: true, channel: "chromium" });
  const scenes = [];

  try {
    /* Preparation has no recorder attached: passwords and demo-only setup never
       appear in the video. Everything created here stays in this browser profile. */
    const prep = await browser.newContext({ viewport: VIEWPORT, colorScheme: "light" });
    const page = await prep.newPage();
    await login(page, base, "DEMO0001", "Welcome-7421");
    await signOut(page);
    await login(page, base, "DEMO0002", "Welcome-5586");
    await signOut(page);
    await login(page, base, "CR0001", "CR-Admin-7421");
    await prepareCrAttendance(page, base);
    await page.goto(`${base}/`, { waitUntil: "domcontentloaded" });
    const users = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), ACCOUNTS);
    const oldAttendance = await page.evaluate(() => JSON.parse(localStorage.getItem("iceb-official-attendance-v1") || "{}"));
    const first = Object.values(users).find(user => user.rollNo === "DEMO0001");
    const second = Object.values(users).find(user => user.rollNo === "DEMO0002");
    const cr = Object.values(users).find(user => user.rollNo === "CR0001");
    await page.evaluate(({ session, sessionKey, attendance, accountsKey, firstId, secondId }) => {
      localStorage.setItem("iceb-official-attendance-v1", JSON.stringify(attendance));
      localStorage.setItem(sessionKey, JSON.stringify({ userId: firstId }));
      localStorage.setItem("theme", "light");
      /* Complete sample subject records, keyed only to the fake account IDs. */
      const ct1a = ["Linear Algebra & Calculus", "Physics", "Basics of Civil Engineering", "Basics of Mechanical Engineering", "Introduction to Computer Programming"];
      const ct1b = [18, 16, 17, 15, 25];
      const ct1c = [16, 14, 17, 14, 26];
      const ct2a = [...ct1a, "Energy and Environmental Engineering"];
      const ct2b = [17, 17, 18, 16, 25, 44];
      const ct2c = [15, 16, 17, 18, 26, 41];
      const marks = {
        [firstId]: { CT1: Object.fromEntries(ct1a.map((name, i) => [name, ct1b[i]])), CT2: Object.fromEntries(ct2a.map((name, i) => [name, ct2b[i]])) },
        [secondId]: { CT1: Object.fromEntries(ct1a.map((name, i) => [name, ct1c[i]])), CT2: Object.fromEntries(ct2a.map((name, i) => [name, ct2c[i]])) },
      };
      localStorage.setItem("iceb-assessment-marks-v1", JSON.stringify(marks));
      const accounts = JSON.parse(localStorage.getItem(accountsKey));
      if (!Object.values(accounts).some(account => account.id === session)) throw new Error("Demo account mapping failed.");
      localStorage.setItem("iceb-assessment-windows-v1", JSON.stringify({ CT1: true, CT2: false }));
    }, { session: first.id, sessionKey: SESSION, attendance: sampleAttendance(users, oldAttendance), accountsKey: ACCOUNTS, firstId: first.id, secondId: second.id });
    await page.reload({ waitUntil: "domcontentloaded" });
    const student = await localState(page);
    const administrator = { ...student, [SESSION]: JSON.stringify({ userId: cr.id }) };
    await prep.close();

    const record = async (id, title, caption, body, storage, action, demo = false) => {
      console.log(`Recording ${id}: ${title}`);
      const context = await browser.newContext({
        viewport: VIEWPORT,
        colorScheme: "light",
        recordVideo: { dir: WORK, size: VIEWPORT },
        storageState: { cookies: [], origins: [{ origin: base, localStorage: Object.entries(storage || {}).map(([name, value]) => ({ name, value: String(value) })) }] },
      });
      const scene = await context.newPage();
      const video = scene.video();
      try {
        /* Restore annotations after a direct page.goto as well as on the initial
           document. Client-side navigation retains the existing overlay. */
        await scene.addInitScript(({ title, caption, body, demo }) => {
          const install = () => {
            if (document.getElementById("ice-tour-caption")) return;
            const themeStyle = document.createElement("style");
            themeStyle.textContent = "html{scroll-behavior:auto!important}";
            document.head.appendChild(themeStyle);
            const style = document.createElement("style");
            style.textContent = `#ice-tour-caption{position:fixed;z-index:2147483647;left:22px;bottom:22px;width:min(820px,calc(100% - 44px));box-sizing:border-box;border:1px solid #87d5ff55;border-radius:21px;background:rgba(7,22,42,.94);box-shadow:0 18px 55px #0613244d;backdrop-filter:blur(18px);padding:19px 23px;color:white;pointer-events:none;font-family:Segoe UI,Arial,sans-serif}#ice-tour-caption .tour-kicker{color:#7dd6ff;font-size:11px;font-weight:800;letter-spacing:.18em;text-transform:uppercase}#ice-tour-caption .tour-title{margin-top:7px;font-size:28px;font-weight:800;line-height:1.16;letter-spacing:-.025em}#ice-tour-caption .tour-copy{margin-top:7px;color:#d0e5f4;font-size:15px;line-height:1.48}#ice-tour-brand{position:fixed;z-index:2147483647;top:14px;right:18px;border:1px solid #84cfff66;border-radius:999px;background:rgba(7,22,42,.91);color:#e2f3ff;box-shadow:0 6px 22px #03152e35;padding:7px 12px;pointer-events:none;font:800 10px Segoe UI,Arial,sans-serif;letter-spacing:.13em}`;
            document.head.appendChild(style);
            const brand = document.createElement("div");
            brand.id = "ice-tour-brand";
            brand.textContent = demo ? "ICE B HUB · DEMO DATA" : "ICE B HUB · FEATURE TOUR";
            const card = document.createElement("div");
            card.id = "ice-tour-caption";
            for (const [className, text] of [["tour-kicker", title], ["tour-title", caption], ["tour-copy", body]]) {
              const node = document.createElement("div");
              node.className = className;
              node.textContent = text;
              card.appendChild(node);
            }
            document.body.append(brand, card);
          };
          if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", install, { once: true });
          else install();
        }, { title, caption, body, demo });
        await scene.goto(`${base}/`, { waitUntil: "domcontentloaded" });
        await scene.locator("#ice-tour-caption .tour-title").filter({ hasText: caption }).waitFor();
        await wait(scene, 900);
        await action(scene);
        const visibleCaption = await scene.locator("#ice-tour-caption .tour-title").textContent();
        assert(visibleCaption === caption, `Caption disappeared during scene ${id}.`);
        scenes.push({ id, title, caption });
      } finally {
        await context.close();
        await video.saveAs(join(CAPTURES, `${id}.webm`));
      }
    };

    const introContext = await browser.newContext({ viewport: VIEWPORT, recordVideo: { dir: WORK, size: VIEWPORT } });
    const intro = await introContext.newPage();
    const introVideo = intro.video();
    await intro.setContent(openingPage(false), { waitUntil: "load" });
    await wait(intro, 5400);
    await introContext.close();
    await introVideo.saveAs(join(CAPTURES, "01-opening.webm"));
    scenes.push({ id: "01-opening", title: "Welcome", caption: "Your class day, beautifully organised." });

    await record("02-home", "01 · The hub", "Everything for the class, in one place.", "A focused dashboard brings the timetable, announcements, notes and campus life together.", { theme: "light" }, async p => {
      await p.locator("#home h1").first().waitFor();
      await wait(p, 1700);
      await p.locator("#announcements").scrollIntoViewIfNeeded();
      await wait(p, 2100);
      await p.evaluate(() => scrollTo({ top: 240, behavior: "smooth" }));
      await wait(p, 1900);
    });

    await record("03-schedule", "02 · Schedule", "Know what’s now. See what’s next.", "Open the live schedule for today’s classes, extra sessions and the complete weekly timetable.", { theme: "light" }, async p => {
      await p.getByRole("navigation", { name: "Sections" }).getByRole("button", { name: "Schedule", exact: true }).click();
      await p.locator('#schedule[role="dialog"]').waitFor();
      await wait(p, 2200);
      await p.locator("#schedule .overflow-y-auto").evaluate(node => { node.scrollTo({ top: 430, behavior: "smooth" }); });
      await wait(p, 2000);
      await p.locator("#schedule .overflow-y-auto").evaluate(node => { node.scrollTo({ top: 760, behavior: "smooth" }); });
      await wait(p, 1600);
    });

    await record("04-attendance", "03 · Attendance", "Your official attendance. Always view-only.", "Read daily records, subject-wise percentages and the academic calendar. The CR records and corrects every class.", student, async p => {
      const topBar = p.locator("header").filter({ has: p.locator('nav[aria-label="Sections"]') });
      await topBar.getByRole("button", { name: "Attendance tracker", exact: true }).click();
      const dialog = p.getByRole("dialog", { name: "Attendance tracker", exact: true });
      await dialog.getByText("View only", { exact: false }).first().waitFor();
      await wait(p, 1900);
      await dialog.getByRole("heading", { name: "Academic calendar", exact: true }).scrollIntoViewIfNeeded();
      await wait(p, 2000);
      await dialog.getByRole("heading", { name: "Attendance by subject", exact: true }).scrollIntoViewIfNeeded();
      await wait(p, 1600);
    }, true);

    await record("05-notes", "04 · Study material", "The right file, without the folder hunt.", "Choose a subject, then browse slides and documents by CT1, CT2, End Sem and unit.", { theme: "light" }, async p => {
      await p.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "Notes", exact: true }).click();
      const subject = p.locator("#notes summary").filter({ hasText: "Basics of Mechanical Engineering" }).first();
      await subject.click();
      const card = subject.locator("xpath=..");
      const slides = card.locator("summary").filter({ hasText: "Slides" }).first();
      await slides.click();
      const group = slides.locator("xpath=..");
      const tabs = group.getByRole("tablist", { name: "Slides cycle test folders" });
      await tabs.getByRole("tab", { name: /^CT1\b/ }).click();
      await group.scrollIntoViewIfNeeded();
      await wait(p, 1500);
      await tabs.getByRole("tab", { name: /^CT2\b/ }).click();
      await wait(p, 1500);
      await tabs.getByRole("tab", { name: /^End Sem\b/ }).click();
      await wait(p, 2300);
    });

    await record("06-results", "05 · Private results", "Every subject tells its own story.", "Self-report marks during an open window, then compare each subject’s score, average, competition rank and grade separately.", student, async p => {
      const topBar = p.locator("header").filter({ has: p.locator('nav[aria-label="Sections"]') });
      await topBar.getByRole("button", { name: "Open my assessment results", exact: true }).click();
      const dialog = p.getByRole("dialog", { name: "My assessment results", exact: true });
      await dialog.getByRole("heading", { name: "Subject-wise assessment results", exact: true }).waitFor();
      await dialog.locator('#result-panel-CT1 article').first().waitFor();
      await wait(p, 1700);
      await dialog.getByRole("article", { name: "Physics subject result", exact: true }).scrollIntoViewIfNeeded();
      await wait(p, 2100);
      await dialog.locator("#result-tab-ALL").click();
      await dialog.locator("#result-panel-ALL article").first().waitFor();
      await dialog.getByRole("article", { name: "Physics subject result", exact: true }).scrollIntoViewIfNeeded();
      await wait(p, 2100);
    }, true);

    await record("07-clubs", "06 · Clubs & connections", "Find your people. Pin what feels like yours.", "Search 35 clubs, view official faculty-advisor contacts and save your favourites to your own account.", student, async p => {
      await p.goto(`${base}/clubs/`, { waitUntil: "domcontentloaded" });
      await p.getByLabel("Search clubs and advisors", { exact: true }).waitFor();
      await wait(p, 1400);
      await p.getByLabel("Search clubs and advisors", { exact: true }).fill("Spider R&D");
      const card = p.locator('article[aria-labelledby="club-card-spider-rnd"]');
      await card.getByRole("button", { name: "View club", exact: true }).click();
      const dialog = p.getByRole("dialog", { name: "Spider R&D", exact: true });
      await dialog.getByRole("heading", { name: "Faculty advisors (1)", exact: true }).scrollIntoViewIfNeeded();
      await wait(p, 1500);
      await p.waitForFunction(() => document.querySelector('[aria-label="Pin Spider R&D"]')?.disabled === false);
      await dialog.getByRole("button", { name: "Pin Spider R&D", exact: true }).click();
      await dialog.getByRole("button", { name: "Unpin Spider R&D", exact: true }).waitFor();
      await wait(p, 1100);
      await dialog.getByRole("tab", { name: "Announcements (0)", exact: true }).scrollIntoViewIfNeeded();
      await wait(p, 900);
      await dialog.getByRole("tab", { name: "Upcoming events (0)", exact: true }).click();
      await wait(p, 1700);
    }, true);

    await record("08-archive-links", "07 · Resources", "Useful resources, organised for later.", "Keep the archive close at hand, with portals and quick links grouped for easy access.", { theme: "light" }, async p => {
      await p.goto(`${base}/archive/`, { waitUntil: "domcontentloaded" });
      await p.getByRole("heading", { name: "Archive", exact: true }).waitFor();
      await wait(p, 1900);
      await p.evaluate(() => scrollTo({ top: 0, behavior: "smooth" }));
      await p.goto(`${base}/#links`, { waitUntil: "domcontentloaded" });
      await p.getByRole("heading", { name: "Quick Links", exact: true }).waitFor();
      await p.locator("#links").scrollIntoViewIfNeeded();
      await wait(p, 2400);
    });

    await record("09-themes", "08 · Light & dark", "A little ice, either way.", "Glacier white for the day. Deep blacks and bluish cubes after dark. Your preference stays on this device.", { theme: "light" }, async p => {
      await p.locator("#home h1").first().waitFor();
      await wait(p, 1600);
      await p.getByRole("button", { name: "Toggle dark mode", exact: true }).click();
      await p.waitForSelector("html[data-theme=dark]");
      await wait(p, 3300);
    });

    await record("10-admin-attendance", "09 · Class-rep tools", "The CR keeps the official record.", "Select a date and class to manage the complete attendance roster. Students cannot overwrite these records.", administrator, async p => {
      await p.goto(`${base}/admin/`, { waitUntil: "domcontentloaded" });
      await p.getByRole("heading", { name: "Daily class attendance", exact: true }).waitFor();
      const section = p.locator("section").filter({ has: p.getByRole("heading", { name: "Daily class attendance", exact: true }) });
      await section.getByText(/official record saved/).first().waitFor();
      await wait(p, 2100);
      await section.getByText(/Saving will make/).scrollIntoViewIfNeeded();
      await wait(p, 1700);
      await p.getByRole("tab", { name: "Schedule editor", exact: true }).click();
      await p.getByRole("heading", { name: /extra class/i }).first().waitFor();
      await wait(p, 1700);
    }, true);

    await record("11-admin-results", "10 · Manage assessments", "Configure the window. Never the privacy.", "CR controls select required subjects and maxima and open or close submissions—without a student marks viewer or leaderboard.", administrator, async p => {
      await p.goto(`${base}/admin/`, { waitUntil: "domcontentloaded" });
      await p.getByRole("tab", { name: "Results & subject grades", exact: true }).click();
      await p.getByRole("heading", { name: "Assessment subject configuration", exact: true }).waitFor();
      await wait(p, 2200);
      await p.getByRole("heading", { name: "Assessment subject configuration", exact: true }).scrollIntoViewIfNeeded();
      await wait(p, 2200);
    }, true);

    const endContext = await browser.newContext({ viewport: VIEWPORT, recordVideo: { dir: WORK, size: VIEWPORT } });
    const closing = await endContext.newPage();
    const endVideo = closing.video();
    await closing.setContent(openingPage(true), { waitUntil: "load" });
    await wait(closing, 5200);
    await endContext.close();
    await endVideo.saveAs(join(CAPTURES, "12-closing.webm"));
    scenes.push({ id: "12-closing", title: "ICE B Hub", caption: "Plan. Track. Learn. Stay connected." });

    await writeFile(join(WORK, "scenes.json"), JSON.stringify(scenes, null, 2));
    console.log(`Captured ${scenes.length} scenes.`);
    return scenes;
  } finally {
    await browser.close();
  }
}
