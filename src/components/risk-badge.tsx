import { cn } from "@/lib/utils";
import { RISK_LABELS, type Risk } from "@/server/services/risk";

// Red / amber / green with a text label and an icon shape, never colour alone
// (docs/architecture.md, theme rules: learner risk gets both cues).
const STYLE: Record<Risk, [string, string]> = {
  red: ["▲", "bg-destructive text-destructive-foreground"],
  amber: ["●", "bg-warning-soft text-warning-strong"],
  green: ["✓", "bg-success-soft text-success-strong"],
};

export function RiskBadge({ risk }: { risk: Risk }) {
  const [icon, tint] = STYLE[risk];
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-xs font-medium",
        tint,
      )}
    >
      <span aria-hidden>{icon}</span>
      {RISK_LABELS[risk]}
    </span>
  );
}
