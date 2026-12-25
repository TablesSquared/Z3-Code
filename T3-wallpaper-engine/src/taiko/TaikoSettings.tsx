/** The controls of the hidden game outside its stage. In the main bundle, so kept small. */
import { T, useGT } from "gt-react";
import { Maximize2Icon, Minimize2Icon, SkullIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "../components/ui/button";
import { Switch } from "../components/ui/switch";
import { FilmStyleControl } from "../badApple/FilmStyleControl";
import { closeFilm } from "../badApple/store";
import { saveMusic } from "../music/store";
import { closeSidekick } from "../sidekick/store";
import { useFolders } from "../wallpaper/folderWallpapers";
import { setTaikoEnabled, setTaikoEvil, setTaikoStyle, setTaikoWide, useTaikoStore } from "./store";

export function TaikoStyleControl() {
  const gt = useGT();
  const style = useTaikoStore((state) => state.style);
  const names = {
    ascii: gt({ context: "drawing style made of colored dots" })`ASCII`,
    blocks: gt({ context: "drawing style made of square pixels" })`Blocks`,
  };
  return (
    <div role="group" aria-label={gt`Game drawing style`} className="flex gap-1">
      {(["ascii", "blocks"] as const).map((each) => (
        <Button
          key={each}
          size="xs"
          variant={style === each ? "outline" : "ghost"}
          aria-pressed={style === each}
          onClick={() => setTaikoStyle(each)}
        >
          {names[each]}
        </Button>
      ))}
    </div>
  );
}

export function TaikoWidthControl() {
  const gt = useGT();
  const wide = useTaikoStore((state) => state.wide);
  const label = wide ? gt`Match the message box width` : gt`Use the full width`;
  return (
    <Button
      size="icon-sm"
      variant="ghost"
      aria-label={label}
      title={label}
      onClick={() => setTaikoWide(!wide)}
    >
      {wide ? <Minimize2Icon aria-hidden /> : <Maximize2Icon aria-hidden />}
    </Button>
  );
}

export function TaikoEvilControl() {
  const gt = useGT();
  const evil = useTaikoStore((state) => state.evil);
  return (
    <Button
      size="icon-sm"
      variant={evil ? "destructive" : "ghost"}
      aria-label={gt`Evil mode`}
      aria-pressed={evil}
      title={gt`Evil mode: replies only show as you hit notes`}
      onClick={() => setTaikoEvil(!evil)}
    >
      <SkullIcon aria-hidden />
    </Button>
  );
}

function FoldersControl() {
  const target = useFolders((state) => state.target);
  const [problem, setProblem] = useState<string | null>(null);
  if (target === null) return null;
  const openSprites = async () => (await import("./sheets")).openSprites(target);
  const openSaves = async () => (await import("./saves")).openSaves(target);
  const openSounds = async () => (await import("./kit")).openSounds(target);
  const show = (open: () => Promise<void>) =>
    void open().then(
      () => setProblem(null),
      (error: unknown) => setProblem(error instanceof Error ? error.message : String(error)),
    );
  return (
    <div className="flex items-center gap-2 text-sm">
      <span className="flex-1">
        <T>Sprites, sounds and saved scores</T>
      </span>
      {problem !== null && (
        <span role="alert" className="text-xs text-destructive">
          {problem}
        </span>
      )}
      <Button size="xs" variant="outline" onClick={() => show(openSprites)}>
        <T>Open sprites folder</T>
      </Button>
      <Button size="xs" variant="outline" onClick={() => show(openSounds)}>
        <T>Open sounds folder</T>
      </Button>
      <Button size="xs" variant="outline" onClick={() => show(openSaves)}>
        <T>Open saves folder</T>
      </Button>
    </div>
  );
}

export function TaikoSetting() {
  const gt = useGT();
  const enabled = useTaikoStore((state) => state.enabled);
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-3 text-sm">
        <span className="flex-1">
          <T>Games and extras</T>
        </span>
        <TaikoStyleControl />
        <Switch
          aria-label={gt`Games and extras`}
          checked={enabled}
          onCheckedChange={(on) => {
            setTaikoEnabled(on);
            if (on) return;
            closeFilm();
            closeSidekick();
            saveMusic({ open: false });
          }}
        />
      </div>
      {enabled && (
        <>
          <div className="flex items-center gap-3 text-sm">
            <span className="flex-1">
              <T>Bad Apple!!</T>
            </span>
            <FilmStyleControl />
          </div>
          <FoldersControl />
        </>
      )}
      <p className="text-xs text-muted-foreground">
        <T>
          Adds /taiko, /chunithm, /lilyfall, /doom, /bad-apple, /sidekick and /spotify to the
          message box.
        </T>
      </p>
    </div>
  );
}
