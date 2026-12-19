// Shared page title with a way back and the page's one primary action.
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, type LucideIcon } from 'lucide-react';

/** Props for the title row at the top of every screen. */
type PageHeaderProps = {
  title: string;
  description?: string;
  backTo?: { to: string; label: string };
  action?: ReactNode;
  icon?: LucideIcon;
};

export function PageHeader({ title, description, backTo, action, icon: Icon }: PageHeaderProps) {
  return (
    <header className="mb-6 flex animate-rise flex-wrap items-end justify-between gap-4">
      <div className="grid gap-1">
        {backTo && (
          <Link
            className="inline-flex min-h-11 w-fit items-center gap-1 text-sm font-medium text-brand-700 hover:text-brand-800"
            to={backTo.to}
          >
            <ChevronLeft className="size-4" aria-hidden />
            {backTo.label}
          </Link>
        )}
        <div className="flex items-center gap-3">
          {Icon && (
            <span className="grid size-11 place-items-center rounded-2xl bg-brand-50 text-brand-600">
              <Icon className="size-5" aria-hidden />
            </span>
          )}
          <h1 className="text-2xl font-bold text-ink sm:text-[1.75rem]">{title}</h1>
        </div>
        {description && <p className="text-sm text-muted">{description}</p>}
      </div>
      {action}
    </header>
  );
}
