/** Apply the saved theme before the first paint. No network. */
(function bootTheme() {
  try {
    var choice = localStorage.getItem("roz.theme") || "system";
    var dark = choice === "dark" || (choice !== "light" && matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    document.documentElement.dataset.themeChoice = choice;
    var lang = localStorage.getItem("roz.lang") === "ur" ? "ur" : "en";
    document.documentElement.lang = lang;
  } catch (error) {
    document.documentElement.dataset.theme = "light";
  }
}());
