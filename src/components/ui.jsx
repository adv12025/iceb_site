export const cx = (...a) => a.filter(Boolean).join(" ");

export const fmtDate = d =>
  new Date(d + "T00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

/*
 * Resolve a stored link to a clickable URL.
 * - "files/…" → internal upload served from this site (respect base path)
 * - "http(s)://…" → external link, used as-is
 * - bare domain like "register.transfinitte.org" (no protocol) → external link, prefix https://
 *   so it opens the real site instead of a broken relative path on this hub.
 * - anything else (relative "/…" or "./…") → site path, respect base path.
 */
export const href = u => {
  if (!u) return "#";
  if (/^https?:\/\//i.test(u)) return u;
  const looksLikeDomain = /^[a-z0-9-]+(\.[a-z0-9-]+)+([/?].*)?$/i.test(u)
    && !u.startsWith("/") && !u.startsWith("./") && !u.startsWith("../")
    && !u.toLowerCase().startsWith("files/");
  if (looksLikeDomain) return "https://" + u;
  return (process.env.NEXT_PUBLIC_BASE_PATH || "") + "/" + u.replace(/^\/+/, "");
};

export function Chips({ items, value, onPick, label }) {
  return (
    <div className="flex flex-wrap gap-2">
      {items.map(i => (
        <button key={i} onClick={() => onPick(i)} aria-pressed={value === i}
          className={cx("rounded-md border px-3 py-1.5 text-sm font-medium capitalize transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
            value === i ? "border-accent/40 bg-soft text-accent" : "border-line bg-solid text-mute hover:border-accent/50 hover:text-ink")}>
          {label && i !== "all" ? label(i).label : i}
        </button>
      ))}
    </div>
  );
}

export function Section({ id, title, icon, children }) {
  return (
    <section id={id} className="mx-auto max-w-[1080px] px-4 py-8 sm:px-5 sm:py-10">
      <div className="mb-5 flex items-center gap-3">
        <span className="grid size-8 place-items-center rounded-lg border border-line bg-soft text-accent">
          <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{icon}</svg>
        </span>
        <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
      </div>
      {children}
    </section>
  );
}

export const Empty = ({ children }) => <div className="rounded-xl border border-dashed border-line p-6 text-center text-sm leading-relaxed text-mute">{children}</div>;
