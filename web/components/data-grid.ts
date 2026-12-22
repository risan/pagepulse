import { rankItem } from '@tanstack/match-sorter-utils';
import type { RowData } from '@tanstack/vue-table';

export interface GridColumn<TData extends RowData> {
  id: string;
  label: string;
  value: (row: TData) => string | number | null | undefined;
  changeHint?: (row: TData) => string | undefined;
  format?: (value: unknown) => string;
  searchValue?: (row: TData) => string;
  align?: 'start' | 'end';
  width?: string;
  sortable?: boolean;
}

export interface GridSort {
  id: string;
  desc: boolean;
}

export function gridCsvRows<T extends RowData>(rows: T[], columns: GridColumn<T>[]) {
  return rows.map((row) =>
    columns.map((column) => {
      const value = column.value(row);
      return column.format ? column.format(value) : (value ?? null);
    }),
  );
}

export function fuzzyMatches(values: readonly unknown[], query: string): boolean {
  const normalizedQuery = query.trim();
  if (!normalizedQuery) {
    return true;
  }

  const searchText = values
    .filter((value) => value !== null && value !== undefined)
    .map((value) => String(value))
    .join(' ');

  return rankItem(searchText, normalizedQuery).passed;
}

export function displayCellValue(value: unknown): string {
  if (value === null || value === undefined) {
    return '—';
  }

  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      return '—';
    }

    return new Intl.NumberFormat().format(value);
  }

  return String(value);
}
