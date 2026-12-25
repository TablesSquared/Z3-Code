const TAKEN = [
  "a, button, input, textarea, select, label, summary, pre, code, p, li, table",
  "img, svg, canvas, video, iframe, webview, [contenteditable], [draggable='true']",
  ...["button", "menu", "dialog", "listbox", "tab", "textbox", "slider", "separator", "tree"].map(
    (role) => `[role='${role}']`,
  ),
  "[data-app-sidebar], [data-app-modal], [data-slot='composer-host']",
].join(", ");

/** Whether a click there touches nothing but the wallpaper. */
export function isOpenSpace(target: EventTarget | null): boolean {
  if (!(target instanceof Element) || target.closest(TAKEN) !== null) return false;
  return ![...target.childNodes].some(
    (node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim() !== "",
  );
}
