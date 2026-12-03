const FAVOURITES = 'pet-pics-favourites';
const HISTORY = 'pet-pics-history';
const THEME = 'pet-pics-theme';
const POTD = 'pet-pics-potd';
const SLIDESHOW = 'pet-pics-slideshow-ms';

function readList(storage, key) {
  try {
    const parsed = JSON.parse(storage.getItem(key) || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeList(storage, key, list) {
  try {
    storage.setItem(key, JSON.stringify(list));
    return true;
  } catch {
    return false;
  }
}

export function memoryStorage() {
  const map = new Map();
  return {
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, value) {
      map.set(key, String(value));
    },
    removeItem(key) {
      map.delete(key);
    },
  };
}

export function createStore(storage = globalThis.localStorage) {
  return {
    theme() {
      const value = storage.getItem(THEME);
      return value === 'light' || value === 'dark' || value === 'system' ? value : 'system';
    },
    setTheme(value) {
      try {
        storage.setItem(THEME, value);
        return true;
      } catch {
        return false;
      }
    },
    slideshowMs() {
      const value = Number(storage.getItem(SLIDESHOW));
      return [3000, 5000, 8000, 15000].includes(value) ? value : 5000;
    },
    setSlideshowMs(value) {
      try {
        storage.setItem(SLIDESHOW, String(value));
        return true;
      } catch {
        return false;
      }
    },
    favourites() {
      return readList(storage, FAVOURITES);
    },
    saveFavourite(image) {
      const current = readList(storage, FAVOURITES).filter((item) => item.url !== image.url);
      current.unshift({ ...image, savedAt: new Date().toISOString() });
      return writeList(storage, FAVOURITES, current.slice(0, 60));
    },
    removeFavourite(url) {
      const current = readList(storage, FAVOURITES).filter((item) => item.url !== url);
      return writeList(storage, FAVOURITES, current);
    },
    history() {
      return readList(storage, HISTORY);
    },
    remember(image) {
      const current = readList(storage, HISTORY);
      if (current[0]?.url === image.url) return true;
      current.unshift({ ...image, seenAt: new Date().toISOString() });
      return writeList(storage, HISTORY, current.slice(0, 24));
    },
    readPotd(period, key) {
      try {
        const all = JSON.parse(storage.getItem(POTD) || '{}');
        const row = all[`${period}:${key}`];
        if (!row || row.key !== key || !row.image?.url) return null;
        return row;
      } catch {
        return null;
      }
    },
    writePotd(period, key, image) {
      let all = {};
      try {
        const parsed = JSON.parse(storage.getItem(POTD) || '{}');
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) all = parsed;
      } catch {
        all = {};
      }
      all[`${period}:${key}`] = { period, key, image, savedAt: new Date().toISOString() };
      const entries = Object.entries(all).slice(-12);
      return writeList(storage, POTD, Object.fromEntries(entries));
    },
  };
}
