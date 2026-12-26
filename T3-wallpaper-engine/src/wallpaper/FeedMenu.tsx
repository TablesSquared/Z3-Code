/**
 * Feeding the koi with the right mouse button: a click throws food in. Holding it shows a choice
 * beside the pointer, which is taken by letting go on it.
 */
import { T } from "gt-react";
import { ClipboardIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { useStableCallback } from "../../../hooks/useStableCallback";
import { cn } from "../../../lib/utils";
import { isOpenSpace } from "./openSpace";

const HOLD_MS = 280;
const GAP = 16;
const WIDTH = 160;

export type Food = "pellets" | "clipboard";

export function FeedMenu({ onFeed }: { onFeed: (x: number, y: number, food: Food) => void }) {
  const [menu, setMenu] = useState<{ x: number; y: number; over: boolean } | null>(null);
  const label = useRef<HTMLDivElement>(null);
  const feed = useStableCallback(onFeed);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the koi lie under the page and hear the pointer through the window
  useEffect(() => {
    let held: { readonly x: number; readonly y: number; readonly timer: number } | null = null;
    let open = false;
    /** The browser's own menu comes after the button is let go, and is not wanted then. */
    let ours = false;
    const isOver = ({ clientX: x, clientY: y }: PointerEvent) => {
      const box = label.current?.getBoundingClientRect();
      if (box === undefined) return false;
      return x >= box.left - 6 && x <= box.right + 6 && y >= box.top - 6 && y <= box.bottom + 6;
    };
    const drop = () => {
      if (held !== null) window.clearTimeout(held.timer);
      held = null;
      open = false;
      setMenu(null);
    };
    const down = (event: PointerEvent) => {
      drop();
      ours = event.button === 2 && isOpenSpace(event.target);
      if (!ours) return;
      const { clientX: x, clientY: y } = event;
      const timer = window.setTimeout(() => {
        open = true;
        setMenu({ x, y, over: false });
      }, HOLD_MS);
      held = { x, y, timer };
    };
    const move = (event: PointerEvent) => {
      if (!open) return;
      const over = isOver(event);
      setMenu((now) => (now === null || now.over === over ? now : { ...now, over }));
    };
    const up = (event: PointerEvent) => {
      if (event.button !== 2 || held === null) return;
      const { x, y } = held;
      const food = !open ? "pellets" : isOver(event) ? "clipboard" : null;
      drop();
      if (food !== null) feed(x, y, food);
    };
    const context = (event: MouseEvent) => {
      if (event.defaultPrevented) return;
      if (ours) event.preventDefault();
      else if (event.button !== 2 && isOpenSpace(event.target)) {
        // a Mac's Control-click
        event.preventDefault();
        feed(event.clientX, event.clientY, "pellets");
      }
    };
    const key = (event: KeyboardEvent) => {
      if (!open || event.code !== "Escape") return;
      event.preventDefault();
      event.stopImmediatePropagation();
      drop();
    };
    window.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move, { passive: true });
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", drop);
    window.addEventListener("blur", drop);
    window.addEventListener("contextmenu", context);
    window.addEventListener("keydown", key, true);
    return () => {
      drop();
      window.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", drop);
      window.removeEventListener("blur", drop);
      window.removeEventListener("contextmenu", context);
      window.removeEventListener("keydown", key, true);
    };
  }, [feed]);

  if (menu === null) return null;
  const left = menu.x + GAP + WIDTH > window.innerWidth ? menu.x - GAP - WIDTH : menu.x + GAP;
  return (
    <div
      ref={label}
      data-feed-menu
      data-over={menu.over || undefined}
      className={cn(
        "pointer-events-none fixed z-70 flex h-8 items-center gap-2 rounded-lg border border-border px-3 font-medium text-sm shadow-md transition-[background-color,color,opacity] duration-100",
        "starting:opacity-0",
        menu.over ? "bg-primary text-primary-foreground" : "bg-popover text-popover-foreground",
      )}
      style={{ left, top: menu.y - 16, width: WIDTH }}
    >
      <ClipboardIcon aria-hidden className="size-4 shrink-0" />
      <T>Feed clipboard</T>
    </div>
  );
}
