import { create } from "zustand";

const STORAGE_KEY = "t3code:motion:v1";

function readOn(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) !== "off";
  } catch {
    return true;
  }
}

/** How pages, icons and lists answer: `motion.css`, and `sidebarMotion.ts` for what changes place. */
export const useMotion = create<{ readonly on: boolean }>(() => ({ on: readOn() }));

/** Dialogs sit outside the app's own element, so the page itself carries the choice too. */
const markPage = (on: boolean) => document.documentElement.toggleAttribute("data-still", !on);
if (typeof document !== "undefined") markPage(useMotion.getState().on);

export function setMotion(on: boolean): void {
  useMotion.setState({ on });
  markPage(on);
  try {
    window.localStorage.setItem(STORAGE_KEY, on ? "on" : "off");
  } catch {
    // The choice still holds until the window closes.
  }
}
