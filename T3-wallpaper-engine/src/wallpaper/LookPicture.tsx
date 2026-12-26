import { cn } from "../../../lib/utils";
import { isFromFolder } from "./folderFormat";
import { useFolders } from "./folderWallpapers";
import { THEME_IMAGE, wallpaperImages, type Look } from "./looks";

/** The CSS picture of a look: `undefined` while it loads, `null` without one. */
export function useLookImage(look: Look | null): string | null | undefined {
  const image = look?.image;
  const inFolder = image !== undefined && isFromFolder(image);
  const own = image === THEME_IMAGE || inFolder ? undefined : image;
  const url = wallpaperImages.useImageUrl(own);
  const folderUrl = useFolders((state) => (inFolder ? state.pictures[image] : undefined));
  if (inFolder) return folderUrl === undefined ? undefined : `url("${folderUrl}")`;
  if (look?.image === THEME_IMAGE) return "var(--theme-background-image, none)";
  return url ? `url("${url}")` : url;
}

/** A look's picture and colors, filling its container. */
export function LookPicture({
  look,
  image,
  dark,
}: {
  look: Look;
  image: string | null;
  dark: boolean;
}) {
  const base = `color-mix(in oklab, ${look.tone} ${14 + look.strength * 26}%, ${dark ? "#08090a" : "#f7f7f5"})`;
  const position = `${look.x}% ${look.y}%`;
  return (
    <div aria-hidden className="absolute inset-0 overflow-hidden" style={{ background: base }}>
      {image === null ? null : (
        <div className="absolute inset-0 isolate" style={{ opacity: 1 - look.faint }}>
          <div
            // [cheesecake] negative inset hides the soft edge that blur leaves
            className={cn("absolute", look.blur > 0 ? "-inset-10" : "inset-0")}
            style={{
              backgroundImage: image,
              backgroundPosition: position,
              backgroundRepeat: "no-repeat",
              backgroundSize: "cover",
              // Pixel-art themes ask for hard pixels; a photo must stay smooth.
              imageRendering: look.image === THEME_IMAGE ? undefined : "auto",
              filter: look.blur > 0 ? `blur(${look.blur}px)` : undefined,
              transform: `scale(${look.zoom})`,
              transformOrigin: position,
            }}
          />
          <div
            className="absolute inset-0 mix-blend-color"
            style={{ background: look.tone, opacity: look.strength }}
          />
        </div>
      )}
      <div className="absolute inset-0" style={{ background: base, opacity: look.dim * 0.4 }} />
      <div
        className="absolute inset-0"
        style={{ background: dark ? "#000" : "#fff", opacity: look.dim }}
      />
    </div>
  );
}

/** A fade in the middle of the window, over the picture and its scene, so text there reads well. */
export function LookShade({ look, dark }: { look: Look; dark: boolean }) {
  const color = dark ? "#050607" : "#fbfbfa";
  return look.shade === 0 ? null : (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-0"
      style={{
        opacity: look.shade,
        // [cheesecake] the text column sits right of centre, beside the sidebar
        background: `linear-gradient(90deg in oklab, transparent 14%, ${color} 40%, ${color} 76%, transparent)`,
      }}
    />
  );
}
