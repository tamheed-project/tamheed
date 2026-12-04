import { CircleCheck, Clock, Loader, TriangleAlert, CircleSlash } from "lucide-react";
import { ar } from "../i18n/ar";
import type { InterviewStatus } from "../lib/types";

const styles: Record<InterviewStatus, { cls: string; Icon: typeof Clock }> = {
  not_started: { cls: "bg-ground text-muted", Icon: Clock },
  in_progress: { cls: "bg-mint text-primary", Icon: Loader },
  completed: { cls: "bg-success/10 text-success", Icon: CircleCheck },
  emergency: { cls: "bg-danger/10 text-danger", Icon: TriangleAlert },
  abandoned: { cls: "bg-warning/10 text-warning", Icon: CircleSlash },
};

export function StatusBadge({ status, label = ar.status[status] }: { status: InterviewStatus; label?: string }) {
  const { cls, Icon } = styles[status];
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-sm font-medium ${cls}`}>
      <Icon size={16} strokeWidth={1.8} />
      {label}
    </span>
  );
}
