// Runs before first paint so there is no flash of the wrong theme.
(function () {
  const FONTS = { Inter: "Inter", Roboto: "Roboto", Poppins: "Poppins", "Source Sans 3": "Source+Sans+3", System: "" };
  const defaults = { mode: "light", theme: "blue", font: "Inter" };
  const dark = matchMedia("(prefers-color-scheme: dark)");
  let prefs = { ...defaults };
  try { prefs = { ...defaults, ...JSON.parse(localStorage.getItem("tf-appearance") || "{}") }; } catch (e) {}

  function apply() {
    const root = document.documentElement;
    root.dataset.mode = prefs.mode === "system" ? (dark.matches ? "dark" : "light") : prefs.mode;
    root.dataset.theme = prefs.theme;
    let link = document.getElementById("gfont");
    if (FONTS[prefs.font]) {
      if (!link) {
        link = Object.assign(document.createElement("link"), { id: "gfont", rel: "stylesheet" });
        document.head.appendChild(link);
      }
      link.href = `https://fonts.googleapis.com/css2?family=${FONTS[prefs.font]}:wght@400;500;600;700&display=swap`;
      root.style.setProperty("--font", `"${prefs.font}", system-ui, sans-serif`);
    } else {
      if (link) link.remove();
      root.style.setProperty("--font", "system-ui, sans-serif");
    }
  }
  dark.addEventListener("change", apply);
  window.appearance = {
    fonts: Object.keys(FONTS),
    get: () => ({ ...prefs }),
    set(change) {
      Object.assign(prefs, change);
      try { localStorage.setItem("tf-appearance", JSON.stringify(prefs)); } catch (e) {}
      apply();
    },
  };
  apply();
})();
