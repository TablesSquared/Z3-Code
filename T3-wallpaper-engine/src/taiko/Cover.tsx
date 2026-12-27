/** The highlighted song's picture in a frame of characters. A click switches how it is drawn. */
import { T, useGT } from "gt-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { observeResize } from "../../../lib/observeResize";
import { Box } from "./Box";
import { drawPicture } from "./letterArt";
import { setTaikoPlainCover, useTaikoStore } from "./store";

/** Passing over a song does not load its picture. */
const REST_MS = 250;

export function Cover({
  url,
  secret = false,
}: {
  url: string | null;
  /** Loaded, but not shown yet. */
  secret?: boolean;
}) {
  const gt = useGT();
  const plain = useTaikoStore((state) => state.plainCover);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [loaded, setLoaded] = useState<{
    readonly url: string;
    readonly picture: HTMLImageElement | null;
  } | null>(null);
  const now = loaded?.url === url ? loaded : null;
  const picture = secret ? null : (now?.picture ?? null);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- loads the picture through an image element, after a rest
  useEffect(() => {
    if (url === null) return undefined;
    let image: HTMLImageElement | null = null;
    let left = false;
    const show = (picture: HTMLImageElement | null) => {
      if (!left) setLoaded({ url, picture });
    };
    const timer = window.setTimeout(() => {
      const next = (image = new Image());
      next.crossOrigin = "anonymous";
      next.referrerPolicy = "no-referrer";
      next.addEventListener("load", () => show(next));
      next.addEventListener("error", () => show(null));
      next.src = url;
    }, REST_MS);
    return () => {
      left = true;
      window.clearTimeout(timer);
      // [cheesecake] stops a download still running
      if (image && !image.complete) image.src = "";
    };
  }, [url]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- draws into the canvas element, again when its size changes
  useLayoutEffect(() => {
    const element = canvas.current;
    if (!element || !picture) return undefined;
    const draw = () => drawPicture(element, picture, plain);
    draw();
    return observeResize(element, draw);
  }, [picture, plain]);

  return (
    <button
      type="button"
      data-taiko-cover
      aria-label={plain ? gt`Show the picture as ASCII` : gt`Show the picture as it is`}
      // keeps the search field focused
      onPointerDown={(event) => event.preventDefault()}
      onClick={() => setTaikoPlainCover(!plain)}
    >
      {picture ? (
        <canvas ref={canvas} aria-hidden />
      ) : (
        <span className="absolute inset-0 grid place-items-center">
          {secret ? "???" : url === null || now ? <T>No picture</T> : "..."}
        </span>
      )}
      <Box>{null}</Box>
      <span aria-hidden data-kind>
        {plain ? <T>PICTURE</T> : "ASCII"}
      </span>
    </button>
  );
}
