import { useEffect, useId, useRef, useState, type CSSProperties } from "react";

import { observeResize } from "../../../lib/observeResize";
import { bendScale, bendTiles, FLAT, RIM, rimLight, type BendTile } from "./liquidGlass";
import { paneOf, useWallpaper, type Look, type LookPane } from "./looks";

interface Lens {
  readonly width: number;
  readonly height: number;
  readonly size: number;
  readonly tiles: readonly BendTile[];
  readonly scale: number;
}

/** Where a tile lies along one side of the pane. A stretched one reaches 1px under the corners. */
function span(at: BendTile["row"], size: number, full: number): readonly [number, number] {
  if (at === 0) return [size - 1, full - size * 2 + 2];
  return [at === -1 ? 0 : full - size, size];
}

/** Bends what is behind a pane along its rim. Chromium only; elsewhere the pane only blurs. */
function LensFilter({ id, lens, split }: { id: string; lens: Lens; split: boolean }) {
  const { width, height, size, tiles, scale } = lens;
  const bend = { in2: "lens", xChannelSelector: "R", yChannelSelector: "G" } as const;
  const isCorner = ({ row, column }: BendTile) => row !== 0 && column !== 0;
  const ordered = tiles.toSorted((a, b) => Number(isCorner(a)) - Number(isCorner(b)));
  const nameOf = ({ row, column }: BendTile) => `tile${row}${column}`;
  return (
    <svg aria-hidden className="absolute size-0">
      <filter
        id={id}
        x={0}
        y={0}
        width={width}
        height={height}
        filterUnits="userSpaceOnUse"
        primitiveUnits="userSpaceOnUse"
        colorInterpolationFilters="sRGB"
      >
        <feFlood floodColor={FLAT} result="flat" />
        {ordered.map((tile) => {
          const [x, wide] = span(tile.column, size, width);
          const [y, high] = span(tile.row, size, height);
          const name = nameOf(tile);
          return (
            <feImage
              key={name}
              x={x}
              y={y}
              width={wide}
              height={high}
              href={tile.image}
              preserveAspectRatio="none"
              result={name}
            />
          );
        })}
        <feMerge result="lens">
          <feMergeNode in="flat" />
          {ordered.map((tile) => (
            <feMergeNode key={nameOf(tile)} in={nameOf(tile)} />
          ))}
        </feMerge>
        <feDisplacementMap in="SourceGraphic" {...bend} scale={scale} result="near" />
        {split ? (
          <>
            {/* [cheesecake] red bends less than the rest: a second pass for the fringe, not three */}
            <feDisplacementMap in="SourceGraphic" {...bend} scale={scale * 0.94} />
            <feColorMatrix values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0" result="red" />
            <feColorMatrix in="near" values="0 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 1 0" />
            <feBlend in2="red" mode="screen" />
          </>
        ) : null}
      </filter>
    </svg>
  );
}

/** The panel under the sidebar, a panel on the right, or the message box, as the look wants it. */
export function GlassPane({ part, look }: { part: LookPane; look?: Look }) {
  const active = useWallpaper((state) => state.looks.find(({ id }) => id === state.activeId));
  const shown = look ?? active;
  return shown === undefined ? null : <Pane part={part} look={shown} />;
}

function Pane({ part, look }: { part: LookPane; look: Look }) {
  const { style, solid } = paneOf(look, part);
  const isGlass = style === "glass" || style === "frost";
  const pane = useRef<HTMLDivElement>(null);
  const [lens, setLens] = useState<Lens | null>(null);
  const [light, setLight] = useState<ReturnType<typeof rimLight>>(null);
  const [readyTiles, setReadyTiles] = useState<Lens["tiles"] | null>(null);
  const name = useId();
  const shownLens = isGlass ? lens : null;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the lens is fitted to the pane's measured size
  useEffect(() => {
    const element = pane.current;
    if (!isGlass || element === null) return;
    const fit = () => {
      const width = element.offsetWidth;
      const height = element.offsetHeight;
      if (width < 24 || height < 24) return;
      const radius = Number.parseFloat(getComputedStyle(element).borderTopLeftRadius) || 0;
      const round = Math.min(radius, width / 2, height / 2);
      const rim = Math.min(RIM, Math.floor(Math.min(width, height) / 3));
      const made = bendTiles(round, rim);
      // [cheesecake] the browser takes a new filter only under a new name, so the name has the size
      setLens(made === null ? null : { width, height, ...made, scale: bendScale(rim) });
      setLight(rimLight(round, Math.min(2, Math.ceil(window.devicePixelRatio * 2) / 2)));
    };
    // [cheesecake] calls at once too, after the layout; measuring here would force one early
    return observeResize(element, fit);
  }, [isGlass]);

  const tiles = shownLens?.tiles;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a filter used before its pictures are loaded draws nothing
  useEffect(() => {
    if (tiles === undefined) return;
    let left = false;
    const loaded = tiles.map(({ image }) => {
      const picture = new Image();
      picture.src = image;
      return picture.decode();
    });
    void Promise.all(loaded)
      .then(() => requestAnimationFrame(() => !left && setReadyTiles(tiles)))
      .catch(() => {});
    return () => {
      left = true;
    };
  }, [tiles]);

  const id = `look-lens-${name}-${shownLens?.width}x${shownLens?.height}`;
  const bends = tiles !== undefined && readyTiles === tiles;
  const blur = { dark: "", blur: "blur(22px) ", glass: "blur(1.5px) ", frost: "blur(18px) " }[
    style
  ];
  const color = { dark: "", blur: "saturate(1.2)", glass: "saturate(1.5)", frost: "saturate(1.6)" };
  const backdrop = `${blur}${bends ? `url("#${id}") ` : ""}${color[style]}`;
  const tint = (share: number) =>
    `color-mix(in srgb, var(--look-panel, #0c0e0f) ${Math.round(share * 100)}%, transparent)`;
  // [cheesecake] clear at the rim, where the glass bends; the rest of the tint lies under the text
  const edge = style === "glass" ? solid ** 2.2 : solid;
  const middle = edge < 1 ? (solid - edge) / (1 - edge) : 0;
  return (
    <>
      {shownLens === null ? null : (
        <LensFilter id={id} lens={shownLens} split={style === "glass"} />
      )}
      <div
        ref={pane}
        aria-hidden
        data-look-pane={style}
        data-look-part={part}
        style={{
          background: tint(edge),
          backdropFilter: backdrop === "" ? undefined : `var(--glass-backdrop-filter, ${backdrop})`,
        }}
      >
        {style !== "glass" ? null : (
          <div data-look-tint="" style={{ "--tint": tint(middle) } as CSSProperties} />
        )}
        {!isGlass || light === null ? null : (
          <div
            data-look-rim=""
            style={{ borderWidth: light.size, borderImage: `url("${light.image}") ${light.slice}` }}
          />
        )}
      </div>
    </>
  );
}
