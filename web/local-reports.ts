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

export function useLocalList<T>(
  kind: 'notes' | 'recent',
  site: string,
  account: string | null,
  valid: (value: unknown) => value is T,
) {
  const key = 'pagepulse:' + kind + ':v1:' + JSON.stringify([site, account?.trim().toLowerCase()]);
  const items = shallowRef<T[]>([]);
  const error = ref('');
  let snapshot: string | null = null;

  function load() {
    if (!account?.trim()) {
      error.value = 'Sign in with an email address to use browser storage.';
      return;
    }

    try {
      snapshot = localStorage.getItem(key);
      const parsed: unknown = snapshot === null ? [] : JSON.parse(snapshot);
      if (!Array.isArray(parsed) || !parsed.every(valid)) {
        throw new Error('Invalid list');
      }

      items.value = parsed;
      error.value = '';
    } catch {
      items.value = [];
      error.value = 'This list could not be read. Check browser storage.';
    }
  }

  function save(next: T[]) {
    if (error.value) {
      return false;
    }

    try {
      if (localStorage.getItem(key) !== snapshot) {
        load();
        return false;
      }

      const value = JSON.stringify(next);
      localStorage.setItem(key, value);
      snapshot = value;
      items.value = next;
      return true;
    } catch {
      error.value = 'Could not save in this browser. Check available storage.';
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
