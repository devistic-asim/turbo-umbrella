const KEY = 'devistic-pictures.theme';

export function themeChoice() {
  const saved = localStorage.getItem(KEY);
  return saved === 'light' || saved === 'dark' || saved === 'system' ? saved : 'system';
}

export function applyTheme(choice = themeChoice()) {
  const mode = choice === 'light' || choice === 'dark' ? choice : 'system';
  localStorage.setItem(KEY, mode);
  const systemDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  const dark = mode === 'dark' || (mode === 'system' && systemDark);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.documentElement.dataset.themeChoice = mode;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = dark ? '#1E293B' : '#F5F9FC';
}

export function bindSystemTheme() {
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (themeChoice() === 'system') applyTheme('system');
  });
}
