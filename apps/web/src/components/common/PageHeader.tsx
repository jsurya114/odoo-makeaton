// Shared page title with a way back and the page's one primary action.
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

/** Props for the title row at the top of every screen. */
type PageHeaderProps = {
  title: string;
  description?: string;
  backTo?: { to: string; label: string };
  action?: ReactNode;
};

export function PageHeader({ title, description, backTo, action }: PageHeaderProps) {
  return (
    <header className="mb-6 flex flex-wrap items-start justify-between gap-4">
      <div className="grid gap-1">
        {backTo && (
          <Link className="min-h-11 text-sm font-medium text-brand-700" to={backTo.to}>
            ← {backTo.label}
          </Link>
        )}
        <h1 className="text-2xl font-semibold">{title}</h1>
        {description && <p className="text-sm text-muted">{description}</p>}
      </div>
      {action}
    </header>
  );
}
