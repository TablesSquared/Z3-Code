import { T, useGT } from "gt-react";
import {
  useDeferredValue,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
} from "react";

import { observeResize } from "../../../lib/observeResize";
import { GlassPane } from "./GlassPane";
import { LookPicture, LookShade, useLookImage } from "./LookPicture";
import {
  clampNumber,
  coverSize,
  DEFAULT_ACCENT,
  dragPosition,
  readableOn,
  updateLook,
  type Look,
} from "./looks";
import { SceneView } from "./SceneView";

const KEY_STEP = 2;
const ARROWS: Readonly<Record<string, readonly ["x" | "y", number]>> = {
  ArrowLeft: ["x", -KEY_STEP],
  ArrowRight: ["x", KEY_STEP],
  ArrowUp: ["y", -KEY_STEP],
  ArrowDown: ["y", KEY_STEP],
};

/** The picture's own size, read from the same CSS value that shows it. */
function usePictureSize(image: string | null | undefined) {
  const [read, setRead] = useState<{
    readonly image: string;
    readonly size: { readonly width: number; readonly height: number };
  } | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the size comes from loading the picture
  useEffect(() => {
    if (!image) return;
    const resolved = image.startsWith("var(")
      ? getComputedStyle(document.documentElement).getPropertyValue("--theme-background-image")
      : image;
    const url = /url\("?([^")]+)"?\)/.exec(resolved)?.[1];
    if (url === undefined) return;
    const picture = new Image();
    picture.addEventListener("load", () =>
      setRead({
        image,
        size: { width: picture.naturalWidth, height: picture.naturalHeight },
      }),
    );
    picture.src = url;
    return () => {
      picture.src = "";
    };
  }, [image]);
  return read !== null && read.image === image ? read.size : null;
}

/** A small copy of the window with this look. Dragging it moves the picture. */
export function LookPreview({ look, dark }: { look: Look; dark: boolean }) {
  const gt = useGT();
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  // The page shows first; the copy, with its own scene and glass, follows.
  const ready = useDeferredValue(true, false);
  const image = useLookImage(look);
  const size = usePictureSize(image);
  const view = { width: window.innerWidth, height: window.innerHeight };
  const scale = width / view.width;
  const drag = useRef<{ x: number; y: number; readonly look: Look } | null>(null);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the copy is scaled to the measured width
  useEffect(() => {
    const element = box.current;
    if (element === null) return;
    setWidth(element.clientWidth);
    return observeResize(element, () => setWidth(element.clientWidth));
  }, []);

  const move = (event: PointerEvent) => {
    const from = drag.current;
    if (from === null || size === null || scale === 0) return;
    const covered = coverSize(size, view);
    updateLook(look.id, {
      x: dragPosition(
        from.look.x,
        (event.clientX - from.x) / scale,
        covered.width,
        look.zoom,
        view.width,
      ),
      y: dragPosition(
        from.look.y,
        (event.clientY - from.y) / scale,
        covered.height,
        look.zoom,
        view.height,
      ),
    });
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const arrow = ARROWS[event.key];
    if (arrow === undefined || size === null) return;
    event.preventDefault();
    const [axis, step] = arrow;
    updateLook(look.id, { [axis]: clampNumber(axis, look[axis] + step) });
  };
  const accent = look.accent ?? "var(--message-action)";
  const panelColor = { "--look-panel": dark ? "#0c0e0f" : "#fbfbfa" } as CSSProperties;
  const bubble = dark ? "#1e1e1ee6" : "#ffffffe6";
  return (
    <div className="flex flex-col gap-1 self-start lg:sticky lg:top-4">
      <div
        ref={box}
        role="application"
        aria-label={gt`Preview. Drag or use the arrow keys to move the picture`}
        tabIndex={0}
        className="relative w-full cursor-grab touch-none overflow-hidden rounded-xl border outline-none select-none focus-visible:outline-2 focus-visible:outline-ring active:cursor-grabbing"
        style={{ aspectRatio: `${view.width} / ${view.height}` }}
        onKeyDown={onKeyDown}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = { x: event.clientX, y: event.clientY, look };
        }}
        onPointerMove={move}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
      >
        {ready ? (
          <div
            aria-hidden
            className="pointer-events-none absolute top-0 left-0 isolate origin-top-left overflow-hidden"
            style={{ ...view, transform: `scale(${scale})` }}
          >
            <LookPicture look={look} image={image ?? null} dark={dark} />
            {look.scene === undefined || scale === 0 ? null : (
              <SceneView
                key={look.scene}
                sceneId={look.scene}
                dark={dark}
                accent={look.accent ?? DEFAULT_ACCENT}
                dim={look.dim}
              />
            )}
            <LookShade look={look} dark={dark} />
            <div className="absolute inset-0 flex text-3xl">
              <div className="relative isolate flex w-1/5 flex-col gap-6 p-8" style={panelColor}>
                <GlassPane part="sidebar" look={look} />
                {[70, 90, 55, 80].map((size) => (
                  <div
                    key={size}
                    className="h-5 rounded-full bg-foreground/25"
                    style={{ width: `${size}%` }}
                  />
                ))}
              </div>
              <div className="flex flex-1 flex-col justify-end gap-8 px-16 py-12">
                <p
                  className="max-w-2/3 self-end rounded-3xl px-8 py-5"
                  style={{
                    background: accent,
                    color: look.accent
                      ? readableOn(look.accent)
                      : "var(--message-action-foreground)",
                  }}
                >
                  <T>Is this easy to read?</T>
                </p>
                <p
                  className="max-w-2/3 self-start rounded-3xl px-8 py-5"
                  style={{ background: bubble }}
                >
                  <T>Text like this sits on top of your picture.</T>
                </p>
                <div className="relative isolate h-32 rounded-3xl border" style={panelColor}>
                  <GlassPane part="box" look={look} />
                </div>
              </div>
              <div className="relative isolate flex w-1/5 flex-col gap-6 p-8" style={panelColor}>
                <GlassPane part="right" look={look} />
                {[80, 60, 75].map((size) => (
                  <div
                    key={size}
                    className="h-5 rounded-full bg-foreground/25"
                    style={{ width: `${size}%` }}
                  />
                ))}
              </div>
            </div>
          </div>
        ) : null}
      </div>
      {size === null ? null : (
        <p className="text-xs text-muted-foreground">
          <T>Drag the picture to move it.</T>
        </p>
      )}
    </div>
  );
}
