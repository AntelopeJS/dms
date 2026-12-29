function localStorageOf(): Storage | undefined {
  try {
    return typeof window === "undefined" ? undefined : window.localStorage;
  } catch {
    return undefined;
  }
}

/** Reads `key` from `localStorage`; `null` on the server or when storage is denied. */
export function readLocalStorage(key: string): string | null {
  try {
    return localStorageOf()?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

/** Writes `key` in `localStorage`; `false` on the server or when storage refuses it. */
export function writeLocalStorage(key: string, value: string): boolean {
  const storage = localStorageOf();
  if (!storage) return false;
  try {
    storage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

/** Removes `key` from `localStorage`; `false` on the server or when storage refuses it. */
export function removeLocalStorage(key: string): boolean {
  const storage = localStorageOf();
  if (!storage) return false;
  try {
    storage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}
