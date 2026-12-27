/** Settings: the user's own pictures as mascots of the two song games. */
import { T, useGT } from "gt-react";
import { ImagePlusIcon, XIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Button } from "../../../components/ui/button";
import { Switch } from "../../../components/ui/switch";
import type { FolderTarget } from "../wallpaper/folderWallpapers";
import {
  changeMascot,
  figureOf,
  loadMascots,
  type Mascot,
  type Mood,
  MOODS,
  NO_MASCOT,
  shrink,
  useMascots,
} from "./mascots";
import type { SongGame } from "./store";

/** The picture as the game shows it, without its background. */
function Figure({ url, cut }: { url: string; cut: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- draws into the canvas element once the picture is decoded
  useEffect(() => {
    let left = false;
    void figureOf(url, cut).then(
      (figure) => {
        const element = canvas.current;
        if (left || !element || !figure) return;
        element.width = figure.width;
        element.height = figure.height;
        element.getContext("2d")!.drawImage(figure, 0, 0);
      },
      () => {},
    );
    return () => {
      left = true;
    };
  }, [url, cut]);
  return <canvas ref={canvas} aria-hidden className="size-full object-contain" />;
}

function Slot({
  name,
  url,
  borrowed,
  cut,
  busy,
  onPick,
  onRemove,
}: {
  name: string;
  url: string | undefined;
  /** Shown faintly while the mood has no picture of its own. */
  borrowed: string | undefined;
  cut: boolean;
  busy: boolean;
  onPick: (file: File) => void;
  onRemove: () => void;
}) {
  const gt = useGT();
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const picture = url ?? borrowed;
  return (
    <div className="flex w-18 flex-col items-center gap-1">
      <div
        className="group/slot relative"
        onDragOver={(event) => {
          event.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(event) => {
          event.preventDefault();
          setOver(false);
          const file = event.dataTransfer.files[0];
          if (file && !busy) onPick(file);
        }}
      >
        <button
          type="button"
          disabled={busy}
          aria-label={url ? gt`Change the picture: ${{ name }}` : gt`Add a picture: ${{ name }}`}
          className={`grid size-18 cursor-pointer place-items-center overflow-hidden rounded-xl border p-1.5 transition-transform outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring active:scale-96 motion-reduce:transition-none ${
            url ? "border-border" : "border-dashed border-border"
          } ${over ? "bg-accent" : "bg-muted/30 hover:bg-accent/60"}`}
          onClick={() => input.current?.click()}
        >
          {picture ? (
            <span className={`size-full ${url ? "" : "opacity-30"}`}>
              <Figure url={picture} cut={cut} />
            </span>
          ) : (
            <ImagePlusIcon aria-hidden className="size-4 text-muted-foreground" />
          )}
        </button>
        {url && (
          <button
            type="button"
            disabled={busy}
            aria-label={gt`Remove the picture: ${{ name }}`}
            className="absolute -end-1.5 -top-1.5 grid size-5 cursor-pointer place-items-center rounded-full border border-border bg-background text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            onClick={onRemove}
          >
            <XIcon aria-hidden className="size-3" />
          </button>
        )}
      </div>
      <span className="text-center text-xs text-muted-foreground">{name}</span>
      <input
        ref={input}
        type="file"
        accept="image/*"
        tabIndex={-1}
        aria-hidden
        className="sr-only"
        onChange={(event) => {
          const file = event.target.files?.[0];
          // lets the same file be picked again
          event.target.value = "";
          if (file) onPick(file);
        }}
      />
    </div>
  );
}

export default function MascotSettings({ target }: { target: FolderTarget }) {
  const gt = useGT();
  const [game, setGame] = useState<SongGame>("taiko");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const mascot = useMascots((state) => state.mascots[game]);
  const { pictures, cut } = mascot;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the pictures are files on the computer
  useEffect(() => {
    void loadMascots(target).catch(() => {});
  }, [target]);

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setProblem(null);
    try {
      await work();
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
    }
    setBusy(false);
  };
  const change = (next: (mascot: Mascot) => Mascot) =>
    void run(() => changeMascot(target, game, next));
  const pick = (mood: Mood, file: File) =>
    void run(async () => {
      const url = await shrink(file).catch(() => null);
      if (url === null) throw new Error(gt`This file is not a picture that can be shown.`);
      await changeMascot(target, game, (now) => ({
        ...now,
        pictures: { ...now.pictures, [mood]: url },
      }));
    });

  const games = { taiko: gt`Drum game`, chunithm: gt`Lane game` };
  const moods = {
    idle: gt({ context: "a mascot's usual mood" })`Usual`,
    miss: gt({ context: "a mascot's mood after a missed note" })`Miss`,
    combo: gt({ context: "a mascot's mood during many hits in a row" })`Combo`,
    clear: gt({ context: "a mascot's mood when the song was cleared" })`Cleared`,
    fail: gt({ context: "a mascot's mood when the song was not cleared" })`Not cleared`,
  };
  const some = Object.keys(pictures).length > 0;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex min-h-7 flex-wrap items-center gap-x-3 gap-y-1">
        <span className="min-w-32 flex-1 text-muted-foreground">
          <T>Mascot pictures</T>
        </span>
        <div role="group" aria-label={gt`Game`} className="flex gap-1">
          {(["taiko", "chunithm"] as const).map((each) => (
            <Button
              key={each}
              size="xs"
              variant={game === each ? "outline" : "ghost"}
              aria-pressed={game === each}
              onClick={() => setGame(each)}
            >
              {games[each]}
            </Button>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap gap-3">
        {MOODS.map((mood) => (
          <Slot
            key={mood}
            name={moods[mood]}
            url={pictures[mood]}
            borrowed={pictures.idle}
            cut={cut}
            busy={busy}
            onPick={(file) => pick(mood, file)}
            onRemove={() =>
              change((now) => {
                // [cheesecake] copy then delete: the React Compiler cannot take a computed rest
                const rest = { ...now.pictures };
                delete rest[mood];
                return { ...now, pictures: rest };
              })
            }
          />
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        <T>
          One picture is enough: the game stretches it into every move. The others are optional.
        </T>
      </p>
      {problem !== null && (
        <p role="alert" className="text-xs text-destructive">
          {problem}
        </p>
      )}
      {some && (
        <div className="flex min-h-7 flex-wrap items-center gap-3">
          <label className="flex flex-1 items-center gap-2 text-muted-foreground">
            <Switch
              checked={cut}
              disabled={busy}
              onCheckedChange={(next) => change((now) => ({ ...now, cut: next }))}
            />
            <T>Remove a plain background</T>
          </label>
          <Button size="xs" variant="ghost" disabled={busy} onClick={() => change(() => NO_MASCOT)}>
            <T>Use the usual mascot</T>
          </Button>
        </div>
      )}
    </div>
  );
}
