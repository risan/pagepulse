import { ref, shallowRef, onBeforeUnmount, onMounted } from 'vue';
import { dateRangeError } from '../src/report-dates';

export interface Note {
  date: string;
  text: string;
}

export interface RecentPage {
  slug: string;
  path: string;
}

export function validPage(value: unknown): value is RecentPage {
  const page = value as RecentPage | null;
  return typeof page?.slug === 'string' && !!page.slug && typeof page.path === 'string' && page.path.startsWith('/');
}

export function validNote(value: unknown): value is Note {
  const note = value as Note | null;
  return (
    typeof note?.date === 'string' &&
    !dateRangeError({ from: note.date, to: note.date }, '9999-12-31') &&
    typeof note.text === 'string' &&
    !!note.text.trim() &&
    note.text.length <= 120
  );
}

export type SaveList<T> = (change: (current: T[]) => T[] | null) => Promise<boolean>;

export function useLocalList<T>(
  kind: 'notes' | 'recent',
  site: string,
  account: string | null,
  valid: (value: unknown) => value is T,
) {
  const key = 'pagepulse:' + kind + ':v1:' + JSON.stringify([site, account?.trim().toLowerCase()]);
  const items = shallowRef<T[]>([]);
  const error = ref('');
  let snapshot: string | null | undefined;

  function read() {
    const raw = localStorage.getItem(key);
    if (snapshot === raw) {
      return items.value;
    }

    const parsed: unknown = raw === null ? [] : JSON.parse(raw);
    if (!Array.isArray(parsed) || !parsed.every(valid)) {
      throw new Error('Invalid list');
    }

    if (kind === 'recent') {
      const slugs = new Set(parsed.map((item) => (item as RecentPage).slug));
      if (parsed.length > 8 || slugs.size !== parsed.length) {
        throw new Error('Invalid history');
      }
    }

    snapshot = raw;
    items.value = parsed;
    return items.value;
  }

  function load() {
    if (!account?.trim()) {
      error.value = 'Sign in with an email address to use browser storage.';
      return;
    }

    try {
      read();
      error.value = '';
    } catch {
      snapshot = undefined;
      items.value = [];
      error.value = 'This list could not be read. Check browser storage.';
    }
  }

  async function save(change: Parameters<SaveList<T>>[0] | null) {
    if (!account?.trim()) {
      return false;
    }

    try {
      // Storage events alone cannot serialize a read followed by a write in two tabs.
      return await navigator.locks.request(key, () => {
        const next = change ? change(read()) : [];
        if (!next) {
          return false;
        }

        const raw = next.length ? JSON.stringify(next) : null;
        if (raw === null) {
          localStorage.removeItem(key);
        } else {
          localStorage.setItem(key, raw);
        }

        snapshot = raw;
        items.value = next;
        error.value = '';
        return true;
      });
    } catch {
      error.value = 'Could not save in this browser. Check browser storage and try again.';
      return false;
    }
  }

  function sync(event: StorageEvent) {
    if (event.key === key || event.key === null) {
      load();
    }
  }

  load();
  onMounted(() => window.addEventListener('storage', sync));
  onBeforeUnmount(() => window.removeEventListener('storage', sync));
  return { items, error, save };
}
