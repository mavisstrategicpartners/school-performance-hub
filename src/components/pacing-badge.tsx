import { cn } from "@/lib/utils";
import { ALERT_LABELS, type Alert, type Pace, paceSummary } from "@/server/services/pacing";

// Red / amber / green with the words alongside, never colour alone (docs/architecture.md, theme
// rules). Red is solid so it reads first and keeps AA contrast.
const TINT: Record<Alert, string> = {
  red: "bg-destructive text-destructive-foreground",
  amber: "bg-warning-soft text-warning-strong",
  green: "bg-success-soft text-success-strong",
};

export function AlertBadge({
  alert,
  pace,
  weeksBehind,
  className,
}: {
  alert: Alert;
  pace: Pace;
  weeksBehind: number;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 rounded px-1.5 py-0.5 text-xs font-medium",
        TINT[alert],
        className,
      )}
    >
      {ALERT_LABELS[alert]} · {paceSummary(pace, weeksBehind)}
    </span>
  );
}
