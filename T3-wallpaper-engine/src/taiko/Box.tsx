import type { ReactNode } from "react";

import "./box.css";

/** A panel edged with characters. */
export function Box({
  children,
  className = "",
  tone,
}: {
  children: ReactNode;
  className?: string;
  tone?: string;
}) {
  return (
    <div data-taiko-box data-tone={tone} className={className}>
      <span aria-hidden data-edge="top">
        {"-".repeat(240)}
      </span>
      <span aria-hidden data-edge="bottom">
        {"-".repeat(240)}
      </span>
      <span aria-hidden data-edge="left">
        {"|\n".repeat(40)}
      </span>
      <span aria-hidden data-edge="right">
        {"|\n".repeat(40)}
      </span>
      {["tl", "tr", "bl", "br"].map((corner) => (
        <span key={corner} aria-hidden data-corner={corner}>
          +
        </span>
      ))}
      {children}
    </div>
  );
}
