import type { ReactNode } from "react";
import { Sparkles, type LucideIcon } from "lucide-react";

export function EmptyState({
  title,
  description,
  action,
  icon: Icon = Sparkles,
  className = "",
}: {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  icon?: LucideIcon;
  className?: string;
}) {
  return (
    <div className={`ui-empty ${className}`} role="status">
      <span className="ui-empty-icon" aria-hidden>
        <Icon size={26} strokeWidth={1.8} />
      </span>
      <p className="ui-empty-title">{title}</p>
      {description && <p className="ui-empty-desc">{description}</p>}
      {action && <div className="ui-empty-action">{action}</div>}
    </div>
  );
}
