import { T, useGT } from "gt-react";
import { CopyIcon, FolderOpenIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties } from "react";

import { SettingsSection } from "../../../components/settings/settingsLayout";
import { Button } from "../../../components/ui/button";
import { DraftInput } from "../../../components/ui/draft-input";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "../../../components/ui/select";
import { Switch } from "../../../components/ui/switch";
import { Textarea } from "../../../components/ui/textarea";
import { useTheme } from "../../../hooks/useTheme";
import { useBuiltIn } from "../../builtIns";
import { IMAGE_TYPES, type ImageProblem } from "../../../lib/imageLibrary";
import { cn } from "../../../lib/utils";
import { setMotion, useMotion } from "../../../motion";
import { readLocalApi } from "../../../localApi";
import { isFromFolder } from "./folderFormat";
import { openFolder, saveAsFolder, scanFolders, useFolders } from "./folderWallpapers";
import { LookPicture, useLookImage } from "./LookPicture";
import { LookPreview } from "./LookPreview";
import {
  addLook,
  addScene,
  clampNumber,
  DEFAULT_ACCENT,
  deleteLook,
  deleteScene,
  LOOK_RANGES,
  MAX_WALLPAPER_MB,
  showLook,
  LOOK_PANES,
  PANE_STYLES,
  paneOf,
  RENDERERS,
  SCENE_RATES,
  setKoiDive,
  setOwnPanels,
  setRenderer,
  setSceneRate,
  THEME_IMAGE,
  updateLook,
  updateScene,
  useWallpaper,
  wallpaperImages,
  type Look,
  type LookNumber,
  type LookPane,
  type Renderer,
  type UserScene,
} from "./looks";
import { retryScene } from "./SceneView";

const NO_SCENE = "none";
const NEW_SCENE = "new";
const MAX_NAME = 40;

function LookCard({ look, dark, active }: { look: Look; dark: boolean; active: boolean }) {
  const image = useLookImage(look);
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={() => showLook(look.id)}
      className={cn(
        "relative isolate h-16 w-28 shrink-0 cursor-pointer overflow-hidden rounded-lg border text-left outline-none focus-visible:outline-2 focus-visible:outline-ring",
        active && "ring-2 ring-ring",
      )}
    >
      <LookPicture look={look} image={image ?? null} dark={dark} />
      <span className="absolute inset-x-0 bottom-0 truncate bg-black/55 px-2 py-0.5 text-xs text-white">
        {look.name}
      </span>
    </button>
  );
}

function NumberField({
  look,
  name,
  label,
  asPercent = true,
}: {
  look: Look;
  name: LookNumber;
  label: string;
  asPercent?: boolean;
}) {
  const { min, max } = LOOK_RANGES[name];
  const filled = (look[name] - min) / (max - min);
  const shown = asPercent ? `${Math.round(look[name] * 100)}%` : `${Math.round(look[name])} px`;
  return (
    <label className="grid grid-cols-[6rem_minmax(0,1fr)_3rem] items-center gap-3 text-sm">
      {label}
      <input
        type="range"
        className="settings-slider min-w-0"
        min={min}
        max={max}
        step={(max - min) / 100}
        style={
          {
            "--settings-slider-progress": `${filled * 100}%`,
            "--settings-slider-fill-offset": `${0.5 - filled}rem`,
          } as CSSProperties
        }
        value={look[name]}
        onChange={(event) =>
          updateLook(look.id, { [name]: clampNumber(name, Number(event.currentTarget.value)) })
        }
      />
      <span className="text-right text-xs text-muted-foreground tabular-nums">{shown}</span>
    </label>
  );
}

function ColorField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (color: string) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const frame = useRef(0);
  // [cheesecake] the system's picker reports faster than the screen draws: keep one color a frame
  const pick = (color: string) => {
    setDraft(color);
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      onChange(color);
      setDraft(null);
    });
  };
  return (
    <input
      type="color"
      aria-label={label}
      value={draft ?? value}
      onChange={(event) => pick(event.currentTarget.value)}
      className="h-7 w-12 cursor-pointer rounded-md border bg-transparent p-0.5"
    />
  );
}

function PictureField({ look }: { look: Look }) {
  const gt = useGT();
  const input = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<ImageProblem | "storage" | null>(null);
  const open = useRef(true);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the page can close while the file is still being read
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);
  const pick = async (file: File) => {
    const saved = await wallpaperImages.save(file).catch(() => ({ problem: "storage" as const }));
    if ("id" in saved) updateLook(look.id, { image: saved.id, x: 50, y: 50, zoom: 1 });
    if (open.current) setProblem("problem" in saved ? saved.problem : null);
  };
  const messages = {
    type: gt`Use a PNG, JPEG, GIF or WebP file.`,
    size: gt`This picture is larger than ${{ megabytes: MAX_WALLPAPER_MB }} MB.`,
    broken: gt`This picture cannot be read.`,
    storage: gt`This picture could not be saved.`,
  };
  return (
    <div className="flex flex-col gap-1">
      <input
        ref={input}
        type="file"
        aria-label={gt`Wallpaper file`}
        accept={IMAGE_TYPES.join(",")}
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void pick(file);
        }}
      />
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={() => input.current?.click()}>
          <T>Choose picture</T>
        </Button>
        {look.image === THEME_IMAGE ? null : (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => updateLook(look.id, { image: THEME_IMAGE })}
          >
            <T>Use the theme's picture</T>
          </Button>
        )}
        {look.image === undefined ? null : (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => updateLook(look.id, { image: undefined })}
          >
            <T>No picture</T>
          </Button>
        )}
      </div>
      {problem === null ? null : (
        <p role="alert" className="text-sm text-error-foreground">
          {messages[problem]}
        </p>
      )}
    </div>
  );
}

/** The code of one of the user's scenes. It runs when Run is pressed, not at every key. */
function SceneEditor({ scene }: { scene: UserScene }) {
  const gt = useGT();
  const [code, setCode] = useState(scene.code);
  const problem = useWallpaper((state) => state.sceneProblem);
  const file = useRef<HTMLInputElement>(null);
  const remove = async () => {
    const confirmed = await readLocalApi()?.dialogs.confirm(
      gt`Delete the scene "${{ name: scene.name }}" and its code?`,
      { variant: "destructive" },
    );
    if (confirmed) deleteScene(scene.id);
  };
  return (
    <div className="flex flex-col gap-2">
      <DraftInput
        aria-label={gt`Scene name`}
        maxLength={MAX_NAME}
        value={scene.name}
        onCommit={(name) => name.trim() && updateScene(scene.id, { name: name.trim() })}
      />
      <Textarea
        aria-label={gt`Scene code`}
        spellCheck={false}
        className="max-h-96 min-h-56"
        style={{ fontFamily: "var(--font-mono)" }}
        value={code}
        onChange={(event) => setCode(event.target.value)}
      />
      {problem === null ? null : (
        <p role="alert" className="text-sm text-error-foreground">
          {problem === "frozen" ? gt`This scene froze, so it is turned off.` : problem}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          onClick={() => {
            if (code === scene.code) retryScene(scene.id);
            else {
              useWallpaper.setState({ sceneProblem: null });
              updateScene(scene.id, { code });
            }
          }}
        >
          <T context="button, runs the typed code">Run</T>
        </Button>
        <Button size="sm" variant="outline" onClick={() => file.current?.click()}>
          <T>Load a .js file</T>
        </Button>
        <Button size="sm" variant="ghost" onClick={() => void remove()}>
          <T>Delete scene</T>
        </Button>
      </div>
      <input
        ref={file}
        type="file"
        aria-label={gt`Scene file`}
        accept=".js,text/javascript"
        className="hidden"
        onChange={(event) => {
          const picked = event.target.files?.[0];
          event.target.value = "";
          if (picked) void picked.text().then(setCode);
        }}
      />
      <p className="text-xs text-muted-foreground">
        <T>
          Scenes run closed off from T3 Code: they can draw and follow the pointer, nothing more.
        </T>
      </p>
    </div>
  );
}

/** How the panels over the picture look: all the same, or each on its own. */
function PanelFields({ look }: { look: Look }) {
  const gt = useGT();
  const [chosenPart, setPart] = useState<LookPane>("sidebar");
  const part = look.ownPanels ? chosenPart : "sidebar";
  const parts = { sidebar: gt`Sidebar`, right: gt`Right side`, box: gt`Message box` };
  const styles = {
    dark: gt({ context: "panel style: a plain tint" })`Plain`,
    blur: gt`Blur`,
    glass: gt`Clear glass`,
    frost: gt`Frosted glass`,
  };
  return (
    <div className="flex flex-col gap-3 rounded-xl border p-3">
      <label className="flex items-center gap-2 text-sm">
        <span className="flex-1">
          <T>All panels match</T>
        </span>
        <Switch
          checked={!look.ownPanels}
          onCheckedChange={(matched) => setOwnPanels(look, !matched)}
        />
      </label>
      {look.ownPanels ? (
        <div role="group" aria-label={gt`Panel to change`} className="flex flex-wrap gap-1">
          {LOOK_PANES.map((each) => (
            <Button
              key={each}
              size="sm"
              variant={part === each ? "outline" : "ghost"}
              aria-pressed={part === each}
              onClick={() => setPart(each)}
            >
              {parts[each]}
            </Button>
          ))}
        </div>
      ) : null}
      <div role="group" aria-label={gt`Panel style`} className="flex flex-wrap gap-1">
        {PANE_STYLES.map((style) => {
          const chosen = paneOf(look, part).style === style;
          return (
            <Button
              key={style}
              size="sm"
              variant={chosen ? "outline" : "ghost"}
              aria-pressed={chosen}
              onClick={() => updateLook(look.id, { [`${part}Style`]: style })}
            >
              {styles[style]}
            </Button>
          );
        })}
      </div>
      <NumberField look={look} name={part} label={gt`Opacity`} />
    </div>
  );
}

const AUTO_RATE = "auto";

function SceneRateField() {
  const gt = useGT();
  const fps = useWallpaper((state) => state.fps);
  const label = (rate: number | null) =>
    rate === null ? gt`Automatic` : gt`${{ rate }} frames a second`;
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-3 text-sm">
        <T>Frame rate</T>
        <Select
          value={fps === null ? AUTO_RATE : String(fps)}
          onValueChange={(value: string | null) =>
            setSceneRate(value === null || value === AUTO_RATE ? null : Number(value))
          }
        >
          <SelectTrigger className="min-w-0 flex-1" aria-label={gt`Frames a second`}>
            <SelectValue>{label(fps)}</SelectValue>
          </SelectTrigger>
          <SelectPopup>
            {[null, ...SCENE_RATES].map((rate) => (
              <SelectItem key={rate ?? AUTO_RATE} value={rate === null ? AUTO_RATE : String(rate)}>
                {label(rate)}
              </SelectItem>
            ))}
          </SelectPopup>
        </Select>
      </div>
      <p className="text-xs text-muted-foreground">
        <T>Automatic slows calm scenes down. A higher rate is smoother and uses more power.</T>
      </p>
    </div>
  );
}

/** The graphics card the browser draws with, or `null` if the processor has to do it. */
function graphicsCard(): string | null {
  const gl = document.createElement("canvas").getContext("webgl2");
  if (gl === null) return null;
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  const name = String(gl.getParameter(info?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER));
  gl.getExtension("WEBGL_lose_context")?.loseContext();
  if (/swiftshader|basic render|llvmpipe/i.test(name)) return null;
  // Chromium on Windows says "ANGLE (Maker, Card (0x1234) Direct3D11 ..., D3D11)"
  return /^ANGLE \([^,]*, (.+?)(?: \(0x| Direct3D| OpenGL|,)/.exec(name)?.[1] ?? name;
}

function RendererField() {
  const gt = useGT();
  const renderer = useWallpaper((state) => state.renderer);
  const [card] = useState(graphicsCard);
  const names: Record<Renderer, string> = {
    auto: gt`Automatic`,
    gpu: gt`Graphics card (GPU)`,
    cpu: gt`Processor (CPU)`,
  };
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-3 text-sm">
        <T>Draw animations with</T>
        <Select
          value={renderer}
          onValueChange={(value: string | null) =>
            setRenderer(RENDERERS.find((each) => each === value) ?? "auto")
          }
        >
          <SelectTrigger className="min-w-0 flex-1" aria-label={gt`Draw animations with`}>
            <SelectValue>{names[renderer]}</SelectValue>
          </SelectTrigger>
          <SelectPopup>
            {RENDERERS.map((each) => (
              <SelectItem key={each} value={each}>
                {names[each]}
              </SelectItem>
            ))}
          </SelectPopup>
        </Select>
      </div>
      <p className="text-xs text-muted-foreground">
        {card === null ? (
          <T>No graphics card is available here, so the processor draws everything.</T>
        ) : (
          gt`For moving wallpapers and the drum game. Graphics card: ${{ card }}.`
        )}
      </p>
    </div>
  );
}

/** Wallpapers from disk: open the folder, read it again, or put the shown look into it. */
function FolderField({ look }: { look: Look | undefined }) {
  const gt = useGT();
  const target = useFolders((state) => state.target);
  const [message, setMessage] = useState<string | null>(null);
  if (target === null) return null;
  const run = (action: () => Promise<string | null>) => {
    void action()
      .catch((error: unknown) => (error instanceof Error ? error.message : String(error)))
      .then(setMessage);
  };
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="outline"
          onClick={() => run(() => openFolder(target).then(() => null))}
        >
          <FolderOpenIcon aria-hidden />
          <T>Open wallpapers folder</T>
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={() =>
            run(async () => {
              const count = await scanFolders();
              return count === null
                ? gt`There is no wallpapers folder yet.`
                : gt`Wallpapers in the folder: ${{ count }}`;
            })
          }
        >
          <T>Read it again</T>
        </Button>
        {look === undefined || look.folder !== undefined ? null : (
          <Button
            size="sm"
            variant="ghost"
            onClick={() =>
              run(async () => {
                const folder = await saveAsFolder(target, look);
                return look.image === undefined || look.image === THEME_IMAGE
                  ? gt`Saved as ${{ folder }}.`
                  : gt`Saved as ${{ folder }}. Put the picture in it as background.png or background.jpg.`;
              })
            }
          >
            <T>Save as folder</T>
          </Button>
        )}
      </div>
      <p className="text-xs text-muted-foreground" role="status">
        {message ?? (
          <T>Paste a wallpaper's folder in there and come back: it is listed here on its own.</T>
        )}
      </p>
    </div>
  );
}

function LookEditor({ look, dark }: { look: Look; dark: boolean }) {
  const gt = useGT();
  const scenes = useWallpaper((state) => state.scenes);
  const scene = scenes.find(({ id }) => id === look.scene);
  const sceneNames: Readonly<Record<string, string>> = {
    [NO_SCENE]: gt`Nothing`,
    snow: gt`Snow`,
    koi: gt`Koi pond`,
    koi2: gt`Koi pond with lily pads`,
    hole: gt`Black hole`,
    ...Object.fromEntries(scenes.map(({ id, name }) => [id, name])),
    [NEW_SCENE]: gt`Write your own…`,
  };
  const pickScene = (id: string | null) => {
    if (id === null) return;
    updateLook(look.id, {
      scene: id === NO_SCENE ? undefined : id === NEW_SCENE ? addScene(gt`My scene`) : id,
    });
  };
  const remove = async () => {
    const confirmed = await readLocalApi()?.dialogs.confirm(
      gt`Delete the look "${{ name: look.name }}"?`,
      { variant: "destructive" },
    );
    if (confirmed) deleteLook(look.id);
  };
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <LookPreview look={look} dark={dark} />
      <div className="flex min-w-0 flex-col gap-3">
        <div className="flex gap-2">
          <DraftInput
            aria-label={gt`Look name`}
            maxLength={MAX_NAME}
            value={look.name}
            onCommit={(name) => name.trim() && updateLook(look.id, { name: name.trim() })}
          />
          <Button
            size="icon"
            variant="ghost"
            aria-label={gt`Copy this look`}
            onClick={() => addLook(gt`${{ name: look.name }} copy`.slice(0, MAX_NAME), look)}
          >
            <CopyIcon aria-hidden />
          </Button>
          {look.folder === undefined ? (
            <Button
              size="icon"
              variant="ghost"
              aria-label={gt`Delete this look`}
              onClick={() => void remove()}
            >
              <Trash2Icon aria-hidden />
            </Button>
          ) : null}
        </div>
        {look.folder === undefined ? (
          <PictureField look={look} />
        ) : (
          <p className="text-xs text-muted-foreground">
            <T>
              This look comes from the wallpapers folder. Change its picture and code there; remove
              its folder to remove it.
            </T>
          </p>
        )}
        {look.image === undefined ? null : (
          <>
            <NumberField look={look} name="zoom" label={gt`Zoom`} />
            <NumberField look={look} name="faint" label={gt`Faint`} />
            <NumberField look={look} name="blur" label={gt`Blur`} asPercent={false} />
          </>
        )}
        <NumberField look={look} name="dim" label={gt`Dim`} />
        <NumberField look={look} name="shade" label={gt`Text fade`} />
        <NumberField look={look} name="strength" label={gt`Tone`} />
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
          <span className="flex items-center gap-2">
            <T>Tone color</T>
            <ColorField
              label={gt`Tone color`}
              value={look.tone}
              onChange={(tone) => updateLook(look.id, { tone })}
            />
          </span>
          <span className="flex items-center gap-2">
            <T>Button color</T>
            <Switch
              aria-label={gt`Use my own button color`}
              checked={look.accent !== undefined}
              onCheckedChange={(checked) =>
                updateLook(look.id, { accent: checked ? DEFAULT_ACCENT : undefined })
              }
            />
            {look.accent === undefined ? null : (
              <ColorField
                label={gt`Button color`}
                value={look.accent}
                onChange={(accent) => updateLook(look.id, { accent })}
              />
            )}
          </span>
        </div>
        <PanelFields look={look} />
        <div className="flex items-center gap-3 text-sm">
          <T>Moving scene</T>
          <Select value={look.scene ?? NO_SCENE} onValueChange={pickScene}>
            <SelectTrigger className="min-w-0 flex-1" aria-label={gt`Moving scene`}>
              <SelectValue>
                {sceneNames[look.scene ?? NO_SCENE] ?? sceneNames[NO_SCENE]}
              </SelectValue>
            </SelectTrigger>
            <SelectPopup>
              {Object.entries(sceneNames).map(([id, name]) => (
                <SelectItem key={id} value={id}>
                  {name}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        </div>
        {look.scene === undefined ? null : <SceneRateField />}
        <RendererField />
        {look.scene === "koi" ? (
          <p className="text-xs text-muted-foreground">
            <T>
              Click open space for the cat's paw, right-click to feed the koi, or hold the right
              button to feed them what you copied. Type /koi in a message box to add one.
            </T>
          </p>
        ) : null}
        {look.scene === "koi2" ? (
          <p className="text-xs text-muted-foreground">
            <T>
              Click a lily pad or the water for ripples, right-click to feed the koi, or hold the
              right button to feed them what you copied. Type /koi in a message box to add one.
            </T>
          </p>
        ) : null}
        {look.scene === "hole" ? (
          <p className="text-xs text-muted-foreground">
            <T>
              Right-click open space to drop something in: the picture or text you copied last, then
              a random planet, in turn. What you copied shows on the screen for a few seconds.
            </T>
          </p>
        ) : null}
        {scene === undefined || isFromFolder(scene.id) ? null : (
          <SceneEditor key={scene.id} scene={scene} />
        )}
      </div>
    </div>
  );
}

function MotionField() {
  const gt = useGT();
  const on = useMotion((state) => state.on);
  return (
    <div className="flex items-center gap-3 text-sm">
      <span className="flex-1">
        <T>Small animations in the sidebar and pages</T>
      </span>
      <Switch
        aria-label={gt`Small animations in the sidebar and pages`}
        checked={on}
        onCheckedChange={setMotion}
      />
    </div>
  );
}

function DiveField() {
  const gt = useGT();
  const on = useWallpaper((state) => state.koiDive);
  return (
    <div className="flex items-center gap-3 text-sm">
      <span className="flex-1">
        <T>Koi dive when you are away</T>
        <span className="block text-xs text-muted-foreground">
          <T>
            They swim down after a minute without input or when you leave the window, and come back
            up with you. Off: they stand still.
          </T>
        </span>
      </span>
      <Switch
        aria-label={gt`Koi dive when you are away`}
        checked={on}
        onCheckedChange={setKoiDive}
      />
    </div>
  );
}

/** Settings → Appearance → Wallpaper: the saved looks and the editor of the one that shows. */
export function WallpaperSettings() {
  const gt = useGT();
  const { looks, activeId } = useWallpaper();
  const dark = useTheme().resolvedTheme === "dark";
  const active = looks.find(({ id }) => id === activeId);
  if (!useBuiltIn("wallpaper")) {
    return (
      <SettingsSection id="appearance-wallpaper" title={gt`Wallpaper`}>
        <div className="flex flex-col gap-5 p-4">
          <p className="text-sm text-muted-foreground">
            <T>Wallpapers are switched off under Mods.</T>
          </p>
          <MotionField />
          <RendererField />
        </div>
      </SettingsSection>
    );
  }
  return (
    <SettingsSection id="appearance-wallpaper" title={gt`Wallpaper`}>
      <div className="flex flex-col gap-5 p-4">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            aria-pressed={activeId === null}
            onClick={() => showLook(null)}
            className={cn(
              "h-16 w-28 shrink-0 cursor-pointer rounded-lg border text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring",
              activeId === null && "ring-2 ring-ring",
            )}
          >
            <T>Theme only</T>
          </button>
          {looks.map((look) => (
            <LookCard key={look.id} look={look} dark={dark} active={look.id === activeId} />
          ))}
          <button
            type="button"
            onClick={() => addLook(gt`New look`)}
            className="flex h-16 w-28 shrink-0 cursor-pointer items-center justify-center gap-1 rounded-lg border border-dashed text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
          >
            <PlusIcon aria-hidden className="size-3.5" />
            <T>New look</T>
          </button>
        </div>
        <MotionField />
        <DiveField />
        <FolderField key={`folder-${activeId}`} look={active} />
        {active === undefined ? (
          <RendererField />
        ) : (
          <LookEditor key={active.id} look={active} dark={dark} />
        )}
      </div>
    </SettingsSection>
  );
}
