const sidebar = document.getElementById("app-sidebar");
const backdrop = document.getElementById("sidebar-backdrop");
const opener = document.getElementById("sidebar-open");
const closer = document.getElementById("sidebar-close");
const content = document.getElementById("app-content");
const desktop = window.matchMedia("(min-width: 64rem)");
let open = false;

function setOpen(next: boolean) {
  if (!sidebar || !backdrop || !opener || !content) return;
  const wasOpen = open;
  open = next && !desktop.matches;
  sidebar.classList.toggle("-translate-x-full", !open);
  sidebar.inert = !desktop.matches && !open;
  backdrop.classList.toggle("hidden", !open);
  opener.setAttribute("aria-expanded", String(open));
  content.inert = open;
  document.documentElement.classList.toggle("overflow-hidden", open);
  if (open) closer?.focus();
  if (wasOpen && !open && !desktop.matches) opener.focus();
}

opener?.addEventListener("click", () => setOpen(true));
closer?.addEventListener("click", () => setOpen(false));
backdrop?.addEventListener("click", () => setOpen(false));
desktop.addEventListener("change", () => setOpen(false));
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && open) setOpen(false);
});
setOpen(false);
