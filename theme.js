(() => {
  const preference = window.matchMedia("(prefers-color-scheme: dark)");
  let savedTheme;
  try { savedTheme = localStorage.getItem("conformalink-theme"); } catch {}
  if (savedTheme !== "dark" && savedTheme !== "light") savedTheme = undefined;
  const apply = () => {
    const theme = savedTheme ?? (preference.matches ? "dark" : "light");
    document.documentElement.dataset.theme = theme;
