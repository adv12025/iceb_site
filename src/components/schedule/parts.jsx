import { cx } from "../ui";

/* Small building blocks shared by the schedule boxes. */
export const Card = ({ live, children }) => (
  <div className={cx("rounded-xl border border-line bg-card p-4", live && "border-l-2 border-l-emerald-500")}>{children}</div>
);
export const Label = ({ children }) => <small className="block text-xs font-semibold uppercase tracking-wide text-mute">{children}</small>;
