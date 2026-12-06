import { href, cx } from "../ui";
import { shortTitle } from "./kinds";

/* One file row. No url = placeholder slot, shown dimmed as "soon". */
export default function ItemLink({ item, subject }) {
  return (
    <a href={href(item.url)} target="_blank" rel="noopener"
      className={cx("flex min-h-11 items-center gap-3 rounded-md border border-line px-3 py-2.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50", item.url ? "bg-card text-ink hover:border-accent/60 hover:bg-soft/40" : "pointer-events-none border-dashed bg-transparent text-mute opacity-60")}>
      <span className="min-w-0 flex-1 truncate" title={item.title}>{shortTitle(item.title, subject)}</span>
      <span className={cx("shrink-0 text-sm", item.url ? "text-accent" : "text-mute")}>{item.url ? "↗" : "soon"}</span>
    </a>
  );
}
