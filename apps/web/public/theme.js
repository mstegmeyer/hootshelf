// Applies the stored appearance before the first paint (see src/lib/theme.ts).
// A file of its own, because the server's Content-Security-Policy lets no
// inline script run.
try {
  const choice = localStorage.getItem("appearance");
  if (choice === "light" || choice === "dark") {
    document.documentElement.setAttribute("data-theme", choice);
    const color = choice === "dark" ? "#0b1310" : "#eef2ec";
    for (const tag of document.querySelectorAll('meta[name="theme-color"]')) {
      tag.setAttribute("content", color);
    }
  }
} catch {}
