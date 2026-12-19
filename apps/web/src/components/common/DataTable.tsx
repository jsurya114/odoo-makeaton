// Shared responsive table with explicit loading, error and empty states.
import type { ReactNode } from 'react';

/** A stable column definition with its localized heading and row renderer. */
export type DataColumn<Row> = {
  key: string;
  header: string;
  render: (row: Row) => ReactNode;
  align?: 'start' | 'end';
};

/** Props for a responsive table with loading, error and empty states. */
type DataTableProps<Row extends { id: string | number }> = {
  columns: DataColumn<Row>[];
  rows: Row[];
  isLoading?: boolean;
  error?: string;
  onRetry?: () => void;
  retryLabel?: string;
  loadingLabel: string;
  emptyLabel: string;
};

export function DataTable<Row extends { id: string | number }>({
  columns,
  rows,
  isLoading = false,
  error,
  onRetry,
  retryLabel,
  loadingLabel,
  emptyLabel,
}: DataTableProps<Row>) {
  if (isLoading)
    return (
      <div
        role="status"
        aria-label={loadingLabel}
        className="overflow-x-auto rounded-card border border-line bg-surface"
      >
        <table aria-hidden="true" className="w-full min-w-max border-collapse">
          <thead>
            <tr>
              {columns.map((column) => (
                <th key={column.key} className="px-4 py-3">
                  <span className="block h-3 animate-pulse rounded bg-brand-100" />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {['first', 'second', 'third'].map((row) => (
              <tr key={row} className="border-t border-line">
                {columns.map((column) => (
                  <td key={column.key} className="px-4 py-4">
                    <span className="block h-4 animate-pulse rounded bg-canvas" />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  if (error)
    return (
      <div
        role="alert"
        className="grid justify-items-start gap-3 rounded-card bg-status-danger-bg p-6 text-sm text-danger"
      >
        <p>{error}</p>
        {onRetry && retryLabel && (
          <button className="min-h-11 rounded-lg border border-danger px-4 font-medium" onClick={onRetry}>
            {retryLabel}
          </button>
        )}
      </div>
    );
  if (rows.length === 0)
    return <p className="rounded-card bg-surface p-6 text-sm text-muted">{emptyLabel}</p>;

  // On a phone each row becomes a card with the column heading in front of each value, so nothing scrolls sideways.
  // The roles keep the table readable by screen readers once its display is changed.
  return (
    <div className="overflow-x-auto rounded-card border border-line bg-surface">
      <table role="table" className="w-full border-collapse text-left text-sm max-md:block md:min-w-max">
        <thead
          role="rowgroup"
          className="bg-brand-50 text-xs uppercase tracking-wide text-brand-700 max-md:sr-only"
        >
          <tr role="row">
            {columns.map((column) => (
              <th
                key={column.key}
                role="columnheader"
                scope="col"
                className={`px-4 py-3 font-semibold ${column.align === 'end' ? 'text-right tabular-nums' : ''}`}
              >
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody role="rowgroup" className="divide-y divide-line max-md:block">
          {rows.map((row) => (
            <tr key={row.id} role="row" className="hover:bg-canvas max-md:grid max-md:gap-1 max-md:p-4">
              {columns.map((column) => (
                <td
                  key={column.key}
                  role="cell"
                  data-label={column.header}
                  className={`px-4 py-3 ${column.align === 'end' ? 'text-right tabular-nums' : ''} max-md:flex max-md:items-start max-md:justify-between max-md:gap-4 max-md:px-0 max-md:py-1 max-md:text-right max-md:before:text-left max-md:before:text-xs max-md:before:font-medium max-md:before:text-muted max-md:before:content-[attr(data-label)]`}
                >
                  {column.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
