const MAX_TEXT = 220;
const LINE = 30;
const MAX_IMAGE_BYTES = 40_000_000;
const IMAGE_SIDE = 1024;

export type Copied = { readonly image: ImageBitmap } | { readonly text: string };

/** A picture no wider or higher than `side`; the full-size one is let go at once. */
export async function smallBitmap(blob: Blob, side: number): Promise<ImageBitmap> {
  const full = await createImageBitmap(blob);
  const scale = side / Math.max(full.width, full.height);
  if (scale >= 1) return full;
  const small = await createImageBitmap(full, {
    resizeWidth: Math.max(1, Math.round(full.width * scale)),
    resizeHeight: Math.max(1, Math.round(full.height * scale)),
    resizeQuality: "medium",
  });
  full.close();
  return small;
}

/** What the user copied last, or `null` if that is nothing, not a picture or text, or not allowed. */
export async function readCopied(): Promise<Copied | null> {
  try {
    for (const item of await navigator.clipboard.read()) {
      const type = item.types.find((each) => each.startsWith("image/"));
      if (type !== undefined) {
        const blob = await item.getType(type);
        return blob.size > MAX_IMAGE_BYTES ? null : { image: await smallBitmap(blob, IMAGE_SIDE) };
      }
      if (item.types.includes("text/plain")) {
        const text = (await (await item.getType("text/plain")).text()).trim();
        if (text !== "") return { text };
      }
    }
  } catch {
    // Without permission, or over plain HTTP, there is nothing to paste.
  }
  return null;
}

/** Breaks text into short lines, at spaces where it can. */
export function wrapText(text: string): string[] {
  const cut = text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)}…` : text;
  const lines: string[] = [];
  for (const row of cut.split(/\r?\n/)) {
    let line = "";
    for (const word of row.split(/\s+/)) {
      for (let rest = word; rest !== "";) {
        const joined = line === "" ? rest : `${line} ${rest}`;
        if (joined.length <= LINE) {
          line = joined;
          rest = "";
        } else if (line === "") {
          lines.push(rest.slice(0, LINE));
          rest = rest.slice(LINE);
        } else {
          lines.push(line);
          line = "";
        }
      }
    }
    if (line !== "") lines.push(line);
  }
  return lines;
}
