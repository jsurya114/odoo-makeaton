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
  /** Optional: clicking a row picks it (a mouse shortcut; each row must still have its own link or button). */
  onRowClick?: (row: Row) => void;
  selectedId?: string | number;
  /** Tighter cell padding on wide screens, for tables with many columns. */
  dense?: boolean;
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
  onRowClick,
  selectedId,
  dense = false,
}: DataTableProps<Row>) {
  const cellX = dense ? 'px-4' : 'px-5';
  // In the two-column card layout an odd last cell, usually the row action, spans both columns so it sits at the bottom right.
  const lastOddIndex = columns.length % 2 === 1 ? columns.length - 1 : -1;
  if (isLoading)
    return (
      <div
        role="status"
        aria-label={loadingLabel}
        className="overflow-x-auto rounded-card border border-line bg-surface shadow-card"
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
        className="grid justify-items-start gap-3 rounded-card border border-red-100 bg-status-danger-bg p-6 text-sm text-danger"
      >
        <p>{error}</p>
        {onRetry && retryLabel && (
          <button
            type="button"
            className="min-h-11 rounded-xl border border-danger bg-surface px-4 font-medium"
            onClick={onRetry}
          >
            {retryLabel}
          </button>
        )}
      </div>
    );
  if (rows.length === 0)
    return (
      <p className="rounded-card border border-dashed border-line bg-surface p-8 text-center text-sm text-muted">
        {emptyLabel}
      </p>
    );

  // On phones, tablets and small laptops each row becomes a card with the column heading in front of each value, so nothing scrolls sideways.
  // The roles keep the table readable by screen readers once its display is changed.
  return (
    <div className="overflow-x-auto rounded-card border border-line bg-surface shadow-card">
      <table role="table" className="w-full border-collapse text-left text-sm max-xl:block xl:min-w-max">
        <thead
          role="rowgroup"
          className="bg-brand-50/70 text-xs font-semibold uppercase tracking-[0.08em] text-brand-700 max-xl:sr-only"
        >
          <tr role="row">
            {columns.map((column) => (
              <th
                key={column.key}
                role="columnheader"
                scope="col"
                className={`${cellX} py-3.5 font-semibold ${column.align === 'end' ? 'text-right tabular-nums' : ''}`}
              >
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody role="rowgroup" className="divide-y divide-line max-xl:block">
          {rows.map((row) => (
            <tr
              key={row.id}
              role="row"
              aria-selected={selectedId === undefined ? undefined : selectedId === row.id}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
              className={`transition-colors hover:bg-brand-50/40 max-xl:grid max-xl:gap-1 max-xl:p-4 lg:max-xl:grid-cols-2 lg:max-xl:gap-x-10 lg:max-xl:gap-y-2 ${onRowClick ? 'cursor-pointer' : ''} ${selectedId === row.id ? 'bg-brand-50/70 shadow-[inset_3px_0_0_var(--color-brand-600)]' : ''}`}
            >
              {columns.map((column, index) => (
                <td
                  key={column.key}
                  role="cell"
                  data-label={column.header}
                  className={`${cellX} py-3.5 ${column.align === 'end' ? 'text-right tabular-nums' : ''} max-xl:flex max-xl:items-start max-xl:justify-between max-xl:gap-4 max-xl:px-0 max-xl:py-1 max-xl:text-right max-xl:before:text-left max-xl:before:text-xs max-xl:before:font-medium max-xl:before:text-muted max-xl:before:content-[attr(data-label)] ${index === lastOddIndex ? 'lg:max-xl:col-span-2' : ''}`}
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
