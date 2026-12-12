(() => {
  const preference = window.matchMedia("(prefers-color-scheme: dark)");
  let savedTheme;
  try { savedTheme = localStorage.getItem("conformalink-theme"); } catch {}
  if (savedTheme !== "dark" && savedTheme !== "light") savedTheme = undefined;
  const apply = () => {
