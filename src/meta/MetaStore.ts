import {
  defaultSave,
  loadSave,
  writeSave,
  type KeyValueStorage,
  type LoadResult,
  type SaveData,
} from './SaveSystem';

/**
 * Jediné místo, kde žije meta-progrese za běhu hry. Scény čtou `meta()` a po změně
 * volají `persistMeta()`. Úložiště je localStorage; když není dostupné (např.
 * soukromý režim), hra jede jen v paměti.
 */
let store: {
  data: SaveData;
  storage: KeyValueStorage | null;
  status: LoadResult['status'];
} | null = null;

function browserStorage(): KeyValueStorage | null {
  try {
    const ls = globalThis.localStorage;
    ls.setItem('__test', '1');
    ls.removeItem('__test');
    return ls;
  } catch {
    return null;
  }
}

export function initMeta(storage: KeyValueStorage | null = browserStorage()): LoadResult['status'] {
  const res = storage ? loadSave(storage) : { status: 'new' as const, data: defaultSave() };
  store = { data: res.data, storage: res.status === 'tooNew' ? null : storage, status: res.status };
  if (res.status === 'corrupt')
    console.warn('[save] Corrupted save was backed up, starting fresh:', res.error);
  if (res.status === 'ok' && res.migratedFrom)
    console.info(`[save] Migrated from version ${res.migratedFrom}`);
  persistMeta();
  return res.status;
}

export function meta(): SaveData {
  if (!store) throw new Error('Meta-progrese není načtená');
  return store.data;
}

export function persistMeta(): void {
  if (store?.storage) writeSave(store.storage, store.data);
}
