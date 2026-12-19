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
      className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3"
    >
      <button
        className="min-h-11 rounded-lg px-3 text-sm font-medium text-brand-700 disabled:opacity-40"
        disabled={page <= 1}
        onClick={() => onPageChange(page - 1)}
      >
        {previousLabel}
      </button>
      <span aria-live="polite" className="text-sm text-muted">
        {pageLabel}
      </span>
      <button
        className="min-h-11 rounded-lg px-3 text-sm font-medium text-brand-700 disabled:opacity-40"
        disabled={page >= pages}
        onClick={() => onPageChange(page + 1)}
      >
        {nextLabel}
      </button>
    </nav>
  );
}
