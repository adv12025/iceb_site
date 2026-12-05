/* Top navigation links + the section icons. To add a section, add it here and in Hub.jsx.
   Each entry: [id, label, url?]. If url is set, the link goes there directly; otherwise it's #id (in-page section). */
export const NAV = [
  ["schedule", "Schedule"],
  ["announcements", "Announcements"],
  ["clubs", "Club Space", "/clubs"],
  ["notes", "Notes"],
  ["archive", "Archive", "/archive"],
  ["links", "Links"],
];
export const ic = {
  schedule: <><rect x="3" y="4" width="18" height="17" rx="3" /><path d="M8 2v4M16 2v4M3 10h18" /></>,
  announcements: <><path d="M3 11v2a1 1 0 0 0 1 1h3l5 4V6L7 10H4a1 1 0 0 0-1 1z" /><path d="M16 8.5a5 5 0 0 1 0 7" /></>,
  attendance: <><path d="M9 11l3 3 8-8" /><path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2 2V7a2 2 0 0 1 2-2h9" /></>,
  notes: <path d="M4 19.5V5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2 2 2 0 0 0 2 2h13" />,
  archive: <><rect x="3" y="4" width="18" height="17" rx="2" /><path d="M8 6v4M16 6v4M3 12h18" /><path d="M7 18v-4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v4" /></>,
  links: <><path d="M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1" /><path d="M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1" /></>,
  clubs: <><circle cx="9" cy="8" r="3" /><path d="M3 20v-2a5 5 0 0 1 5-5h2a5 5 0 0 1 5 5v2M16 4.5a3 3 0 0 1 0 7M18 13a5 5 0 0 1 3 4.6V20" /></>,
};
