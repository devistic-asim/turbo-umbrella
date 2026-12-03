(function themeBoot() {
  try {
    var choice = localStorage.getItem('devistic-contacts-theme') || 'system';
    var dark = choice === 'dark' || (choice === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    document.documentElement.setAttribute('data-theme-choice', choice);
  } catch (error) {
    document.documentElement.setAttribute('data-theme', 'light');
  }
}());
