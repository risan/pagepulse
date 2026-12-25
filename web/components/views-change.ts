import type { Breakdown } from '../../src/types';
import { formatNumber } from '../format';
import type { GridColumn } from './data-grid';

interface ComparedViews {
  views: number;
  previous_views: number;
}

/** The change in views since the period before, for a row of the report. */
export function viewsChangeColumn(report: () => Breakdown): GridColumn<ComparedViews> {
  function changeValue(row: ComparedViews): number | null {
    const { period, previous } = report();
    if (period === 'all' || previous.views === 0) {
      return null;
    }

    if (row.previous_views === 0) {
      return row.views > 0 ? Number.POSITIVE_INFINITY : null;
    }

    return ((row.views - row.previous_views) / row.previous_views) * 100;
  }

  return {
    id: 'change',
    label: 'Change',
    value: changeValue,
    format: formatChange,
    changeHint: (row) => {
      if (changeValue(row) === null) {
        return undefined;
      }

      return `${formatNumber(row.previous_views)} → ${formatNumber(row.views)} views`;
    },
    searchValue: (row) => formatChange(changeValue(row)),
    align: 'end',
    width: '5rem',
  };
}

function formatChange(change: unknown): string {
  if (change === Number.POSITIVE_INFINITY) {
    return 'New';
  }

  if (typeof change !== 'number') {
    return '—';
  }

  return `${change > 0 ? '+' : ''}${Math.round(change)}%`;
}
