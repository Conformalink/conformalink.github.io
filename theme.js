(() => {
  const preference = window.matchMedia("(prefers-color-scheme: dark)");
  let savedTheme;
  try { savedTheme = localStorage.getItem("conformalink-theme"); } catch {}
  if (savedTheme !== "dark" && savedTheme !== "light") savedTheme = undefined;
  const apply = () => {
    const theme = savedTheme ?? (preference.matches ? "dark" : "light");
    document.documentElement.dataset.theme = theme;
    document.querySelector("#theme-toggle")?.setAttribute("aria-pressed", String(theme === "dark"));
  };
  apply();
  preference.addEventListener("change", apply);
  document.addEventListener("DOMContentLoaded", () => {
    const toggle = document.querySelector("#theme-toggle");
    apply();
    toggle.hidden = false;
    toggle.addEventListener("click", () => {
      savedTheme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
      try { localStorage.setItem("conformalink-theme", savedTheme); } catch {}
      apply();
    });
  });
})();
