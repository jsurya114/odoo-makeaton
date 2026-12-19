// Links between the two workshop screens, shown under the title of both.
import { useTranslation } from 'react-i18next';
import { NavLink } from 'react-router-dom';

const TABS = [
  { to: '/workshop', label: 'workshop.serviceDue' },
  { to: '/workshop/parts', label: 'workshop.spareParts' },
] as const;

export function WorkshopTabs() {
  const { t } = useTranslation();
  return (
    <nav aria-label={t('workshop.sections')} className="mb-4 flex gap-2">
      {TABS.map((tab) => (
        <NavLink
          key={tab.to}
          to={tab.to}
          end
          className={({ isActive }) =>
            `inline-flex min-h-11 items-center rounded-xl px-4 text-sm font-medium no-underline transition ${
              isActive ? 'bg-brand-50 text-brand-800' : 'text-muted hover:bg-surface hover:text-ink'
            }`
          }
        >
          {t(tab.label)}
        </NavLink>
      ))}
    </nav>
  );
}
