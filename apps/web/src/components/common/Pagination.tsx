// Shared offset pagination control with translated labels and bounded navigation.
/** Props for a controlled offset pagination navigation. */
type PaginationProps = {
  page: number;
  pages: number;
  onPageChange: (page: number) => void;
  previousLabel: string;
  nextLabel: string;
  pageLabel: string;
  navigationLabel: string;
};

export function Pagination({
  page,
  pages,
  onPageChange,
  previousLabel,
  nextLabel,
  pageLabel,
  navigationLabel,
}: PaginationProps) {
  if (pages < 2) return null;

  return (
    <nav
      aria-label={navigationLabel}
      className="mt-3 flex flex-wrap items-center justify-between gap-3 px-1 py-2"
    >
      <button
        type="button"
        className="min-h-11 rounded-xl border border-line bg-surface px-4 text-sm font-medium text-brand-700 transition hover:bg-brand-50 disabled:opacity-40"
        disabled={page <= 1}
        onClick={() => onPageChange(page - 1)}
      >
        {previousLabel}
      </button>
      <span aria-live="polite" className="text-sm text-muted">
        {pageLabel}
      </span>
      <button
        type="button"
        className="min-h-11 rounded-xl border border-line bg-surface px-4 text-sm font-medium text-brand-700 transition hover:bg-brand-50 disabled:opacity-40"
        disabled={page >= pages}
        onClick={() => onPageChange(page + 1)}
      >
        {nextLabel}
      </button>
    </nav>
  );
}
