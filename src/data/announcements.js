/* BUILT-IN ANNOUNCEMENTS. Ones added from the admin tool live in content.json instead.
   These plain exports are also read by the local admin tool to keep types in sync. */

export const ANNOUNCEMENT_TAGS = [
  { value: "academic", label: "Academic" },
  { value: "class", label: "Class notices" },
  { value: "clubs", label: "Clubs" },
  { value: "sports", label: "Sports" },
  { value: "fests", label: "Fests" },
  { value: "cultural-events", label: "Cultural events" },
  { value: "hackathon", label: "Hackathon" },
  { value: "events", label: "Other events" },
  { value: "scholarships", label: "Scholarships" },
];

/* Five distinct campus-life sections. Every post in these groups gets an
   Achievements block; a blank achievement means not reported, never invented. */
export const CAMPUS_GROUPS = [
  { tag: "clubs", title: "Clubs", empty: "No club updates or achievements posted yet.", color: "bg-[var(--clubs)]" },
  { tag: "sports", title: "Sports", empty: "No sports updates or achievements posted yet.", color: "bg-[var(--sports)]" },
  { tag: "fests", title: "Fests", empty: "No fest updates or achievements posted yet.", color: "bg-violet-500" },
  { tag: "cultural-events", title: "Cultural events", empty: "No cultural-event updates or achievements posted yet.", color: "bg-rose-500" },
  { tag: "hackathon", title: "Hackathon", empty: "No hackathon updates or achievements posted yet.", color: "bg-amber-500" },
];

/* Canonical announcement types are defined above in ANNOUNCEMENT_TAGS.
   Any item may optionally carry plain-text achievements and an associated clubId. */
export const ANNOUNCEMENTS = [
  {
    date: "2026-10-09",
    tag: "academic",
    pinned: true,
    title: "Welcome to the ICE B Hub",
    body: "All announcements, notes and important college links will be posted here. Bookmark this page.",
    link: ""
  }
];
