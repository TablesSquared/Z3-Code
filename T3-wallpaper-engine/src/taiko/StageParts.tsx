/** Pieces shared by the games that are played for points. */
import { useGT } from "gt-react";
import { SkullIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "../../../components/ui/button";
import { setTaikoEvil, useTaikoStore } from "./store";

export function EvilToggle() {
  const gt = useGT();
  const evil = useTaikoStore((state) => state.evil);
  const label = gt`Evil mode: 1 point shows 1 character of new replies`;
  return (
    <Button
      size="icon-sm"
      variant={evil ? "destructive" : "ghost"}
      aria-label={label}
      aria-pressed={evil}
      title={label}
      onClick={() => setTaikoEvil(!evil)}
    >
      <SkullIcon aria-hidden />
    </Button>
  );
}

export function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="absolute inset-0 grid place-items-center overflow-auto scrollbar-gutter-both bg-background/55 p-2">
      <div
        role="group"
        aria-label={title}
        className="flex w-full max-w-72 flex-col items-center gap-2 rounded-2xl border border-border bg-popover p-3 text-center text-xs text-popover-foreground shadow-lg"
      >
        <h2 className="text-base font-semibold">{title}</h2>
        {children}
      </div>
    </div>
  );
}
