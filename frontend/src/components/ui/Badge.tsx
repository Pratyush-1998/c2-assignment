// Reusable small coloured label (e.g. "Online" / "Offline").

export type BadgeColor = "green" | "red" | "gray" | "amber" | "indigo";

interface BadgeProps {
  color: BadgeColor;
  label: string;
}

const colorClasses: Record<BadgeColor, string> = {
  green: "bg-green-100 text-green-800",
  red: "bg-red-100 text-red-800",
  gray: "bg-slate-100 text-slate-700",
  amber: "bg-amber-100 text-amber-800",
  indigo: "bg-indigo-100 text-indigo-800",
};

export function Badge({ color, label }: BadgeProps) {
  return (
    <span
      className={`inline-block whitespace-nowrap rounded-full px-3 py-1 text-xs font-medium ${colorClasses[color]}`}
    >
      {label}
    </span>
  );
}
