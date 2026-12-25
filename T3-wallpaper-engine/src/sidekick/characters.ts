/** Who can sit beside the chat: the built-in characters and the user's own from the Scratch folder. */
import { create } from "zustand";

import {
  listFolders,
  openFolder,
  readText,
  useFolders,
  type FolderTarget,
} from "../wallpaper/folderWallpapers";

export const CHARACTERS_FOLDER = "sidekicks";
const MOST_CHARACTERS = 30;
const MAX_ART = 20_000;

export const HAIRS = ["twintails", "short", "long", "drills"] as const;
export const EXTRAS = ["none", "ribbon", "glasses", "ears", "headphones", "clips"] as const;

export interface Look {
  readonly hair: (typeof HAIRS)[number];
  readonly hairColor: string;
  readonly extra: (typeof EXTRAS)[number];
  /** The color of a pilot suit, or `null` for none. */
  readonly suitColor: string | null;
}

/** Text art of the user's own. `idle` stands in for the missing ones. */
export interface Art {
  readonly idle: string;
  readonly talk: string;
  readonly blink: string;
}

export interface Voicevox {
  readonly style: number;
  readonly name: string;
}

export interface Character {
  readonly id: string;
  readonly name: string;
  /** Written into the prompt, so the words fit the voice. */
  readonly personality: string;
  /** Lines the character could say. A small model copies the manner from these best. */
  readonly examples: readonly string[];
  /** A Kokoro voice. */
  readonly voice: string;
  /** The VOICEVOX voice for Japanese. Its makers ask to be named wherever it is heard. */
  readonly voicevox: Voicevox;
  readonly speed: number;
  /** 0 to 2, where 1 leaves the voice as it is. */
  readonly pitch: number;
  readonly look: Look;
  readonly art: Art | null;
}

export const BUILT_IN: readonly Character[] = [
  {
    id: "hikari",
    name: "Hikari",
    personality:
      "Loud, sunny and always excited. Cheers the user on, treats every result as a victory or an adventure, and talks fast in short bursts.",
    examples: [
      "Yatta! All sixteen tests pass, we did it! Now run the migration and let's gooo!",
      "Ehehe, sugoi! The crash is gone! Ganbatte, just one file left!",
    ],
    voice: "af_bella",
    voicevox: { style: 8, name: "春日部つむぎ" },
    speed: 1.15,
    pitch: 1.5,
    look: {
      hair: "twintails",
      hairColor: "#ff7eb6",
      extra: "ribbon",
      suitColor: null,
    },
    art: null,
  },
  {
    id: "shizuku",
    name: "Shizuku",
    personality:
      "Quiet, calm and very smart, with dry humor. Speaks softly in few, exact words, states the facts first, then one deadpan remark. Uses '...' for pauses.",
    examples: [
      "...Sixteen tests pass. The migration is still yours to run. ...Please do not forget it. Again.",
      "...The clock was the problem. It is fixed now. ...Time is not your friend, it seems.",
    ],
    voice: "af_nicole",
    voicevox: { style: 14, name: "冥鳴ひまり" },
    speed: 1,
    pitch: 1.1,
    look: {
      hair: "short",
      hairColor: "#6f9cff",
      extra: "glasses",
      suitColor: null,
    },
    art: null,
  },
  {
    id: "asuka",
    name: "Asuka",
    personality:
      "A fiery ace pilot and a classic tsundere: proud, competitive, quick to snap, secretly caring. Always scolds first, then explains everything properly, and never admits to helping on purpose. Uses 'baka', 'anta baka?!', 'hmph' and a German word now and then.",
    examples: [
      "Anta baka?! Your test read the real clock, so of course it broke! It's fixed now, sixteen pass. Run the migration, and don't get the wrong idea, I'm not doing this for you!",
      "Hmph! The build works again. N-not that I was worried or anything, baka! Now delete the old file before I lose my patience!",
    ],
    voice: "af_sarah",
    voicevox: { style: 6, name: "四国めたん" },
    speed: 1.1,
    pitch: 1.3,
    look: {
      hair: "long",
      hairColor: "#ff7a1f",
      extra: "clips",
      suitColor: "#e01f2d",
    },
    art: null,
  },
  {
    id: "mochi",
    name: "Mochi",
    personality:
      "A lazy, playful cat girl. Easily distracted, compares code to naps, fish and boxes, and ends sentences with 'nya' often.",
    examples: [
      "Nyaa, the bug is gone, all sixteen tests are purring! You still have to run the migration, nya. Then nap time?",
      "Mrrp, one file fell off the table, nya. Put it back and the build works again!",
    ],
    voice: "af_heart",
    voicevox: { style: 3, name: "ずんだもん" },
    speed: 1.05,
    pitch: 1.7,
    look: {
      hair: "short",
      hairColor: "#f3d9a4",
      extra: "ears",
      suitColor: null,
    },
    art: null,
  },
  {
    id: "seraphina",
    name: "Seraphina",
    personality:
      "A grand noble lady with a refined manner. Addresses the user as a loyal attendant, finds common errors beneath her, and laughs 'Ohohoho!' when something goes well.",
    examples: [
      "Ohohoho! Sixteen tests bow before me! Now, my dear attendant, see to the migration at once.",
      "How dreadfully common, a missing file. Fetch it, attendant, and the build shall be restored.",
    ],
    voice: "bf_emma",
    voicevox: { style: 20, name: "もち子さん" },
    speed: 1,
    pitch: 1.2,
    look: {
      hair: "drills",
      hairColor: "#ffd45e",
      extra: "ribbon",
      suitColor: null,
    },
    art: null,
  },
];

const text = (value: unknown, most: number): string | null =>
  typeof value === "string" && value.trim() !== "" ? value.trim().slice(0, most) : null;
const between = (value: unknown, min: number, max: number, other: number) =>
  typeof value === "number" && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : other;
const color = (value: unknown, other: string) =>
  typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value : other;
const oneOf = <T extends string>(list: readonly T[], value: unknown, other: T): T =>
  list.find((each) => each === value) ?? other;
const record = (value: unknown): Record<string, unknown> =>
  typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};

/** `null` for a file that is no JSON. What is missing or wrong comes from Hikari. */
export function parseCharacter(folder: string, raw: string, art: Art | null): Character | null {
  let saved: Record<string, unknown>;
  try {
    saved = record(JSON.parse(raw));
  } catch {
    return null;
  }
  const base = BUILT_IN[0]!;
  const look = record(saved.look);
  const voicevox = record(saved.voicevox);
  return {
    id: `folder:${folder}`,
    name: text(saved.name, 40) ?? folder,
    personality: text(saved.personality, 1500) ?? base.personality,
    examples: (Array.isArray(saved.examples) ? saved.examples : [])
      .slice(0, 4)
      .flatMap((each) => text(each, 300) ?? []),
    voice: text(saved.voice, 40) ?? base.voice,
    voicevox: {
      style: Math.round(between(voicevox.style, 0, 10_000, base.voicevox.style)),
      name: text(voicevox.name, 40) ?? base.voicevox.name,
    },
    speed: between(saved.speed, 0.7, 1.5, 1),
    pitch: between(saved.pitch, 0, 2, 1.2),
    look: {
      hair: oneOf(HAIRS, look.hair, base.look.hair),
      hairColor: color(look.hairColor, base.look.hairColor),
      extra: oneOf(EXTRAS, look.extra, "none"),
      suitColor: typeof look.suitColor === "string" ? color(look.suitColor, "#e01f2d") : null,
    },
    art,
  };
}

export const useCharacters = create<{ readonly list: readonly Character[] }>(() => ({
  list: BUILT_IN,
}));

/** Reads the folder again; characters that cannot be read are left out. */
export async function scanCharacters(target: FolderTarget): Promise<void> {
  const folders = (await listFolders(target, CHARACTERS_FOLDER)) ?? [];
  const own = await Promise.all(
    folders.slice(0, MOST_CHARACTERS).map(async (folder) => {
      const read = (file: string) => readText(target, `${CHARACTERS_FOLDER}/${folder}/${file}`);
      const [settings, idle, talk, blink] = await Promise.all([
        read("character.json"),
        read("idle.txt"),
        read("talk.txt"),
        read("blink.txt"),
      ]);
      if (settings === null) return null;
      const cut = (art: string | null) => art?.slice(0, MAX_ART) ?? idle!.slice(0, MAX_ART);
      const art = idle ? { idle: cut(idle), talk: cut(talk), blink: cut(blink) } : null;
      return parseCharacter(folder, settings, art);
    }),
  );
  if (useFolders.getState().target !== target) return;
  useCharacters.setState({ list: [...BUILT_IN, ...own.filter((each) => each !== null)] });
}

const GUIDE = `# Sidekicks

Each folder in here is one character for \`/sidekick\`. T3 Code reads them when you come back to it.
Copy \`Yuki\`, rename it and change its \`character.json\`:

| Setting | Meaning |
|---|---|
| \`name\` | shown in the window |
| \`personality\` | how the character talks, in your own words |
| \`examples\` | up to 4 lines the character could say; these shape the style the most |
| \`voice\` | a Kokoro voice: \`af_heart\`, \`af_bella\`, \`af_nicole\`, \`af_sarah\`, \`af_sky\`, \`af_nova\`, \`bf_emma\`, \`bf_lily\`, \`am_puck\`, \`am_michael\`, \`bm_george\` and more |
| \`voicevox.style\`, \`voicevox.name\` | the VOICEVOX style number and voice name for Japanese; the numbers are at http://127.0.0.1:50021/speakers while VOICEVOX is open |
| \`speed\` | 0.7 to 1.5 |
| \`pitch\` | 0 to 2; 1 is the voice as it is |
| \`look.hair\` | ${HAIRS.map((each) => `\`${each}\``).join(", ")} |
| \`look.extra\` | ${EXTRAS.map((each) => `\`${each}\``).join(", ")} |
| \`look.hairColor\`, \`look.suitColor\` (optional) | like \`#ff7eb6\` |

\`model.txt\` names the Ollama model that writes the words. It must be downloaded: \`ollama pull <name>\`.
\`ask.json\` and \`answer.json\` hold the last question and answer, and are written again each time.

To draw the character yourself, put text art in \`idle.txt\`, and if you like \`talk.txt\` (mouth open)
and \`blink.txt\` (eyes shut) beside \`character.json\`. All three should be the same size.
`;

const EXAMPLE = {
  name: "Yuki",
  personality:
    "A sleepy snow spirit. Gentle and slow, sees everything as weather, and yawns a lot.",
  examples: [
    "Fuwaa... the storm in your tests is over, all sixteen are calm. Only the migration still drifts.",
  ],
  voice: "af_sky",
  speed: 0.95,
  pitch: 1.3,
  look: {
    hair: "long",
    hairColor: "#dfeaff",
    extra: "none",
  },
};

const RVC_GUIDE = `# Local RVC voice conversion

RVC needs both an inference runtime and a compatible voice model. A \`.pth\` model by itself cannot render audio.

1. Put the contents of the RVC-Project Retrieval-based-Voice-Conversion-WebUI installation in this folder so its \`infer/\` and \`configs/\` folders are here. The runtime Python must be available as \`runtime/python.exe\`, or set \`python\` in \`config.json\` to \`python\` if an installed Python with RVC dependencies is on PATH.
2. Put one compatible voice model (a \`.pth\` file) in \`assets/weights/\`. If there is one model there, T3 finds it automatically. If there are several, set \`model\` in \`config.json\`. Put its matching \`.index\` in \`assets/indices/\` when the model creator provides one.
3. The starter config works with the \`.pth\` alone. If you add an index, set \`index\` and change \`indexRate\` in \`config.json\`.
4. In the character menu, turn on **RVC voice conversion**. Kokoro must be installed with **Get AI voices**. Conversion runs locally on the environment machine. RVC loads on the first converted line and stays loaded while the character window is open; turn it off or close the window to release it. Reopen the window after changing the model or config.

Only use models whose creator permits your intended use. A model can be mislabeled or incompatible; prefer a trusted source and check its terms before downloading.

T3 runs the RVC project's Python inference code in a persistent local worker. Keep this folder private: voice models can carry their own usage restrictions.
`;

const RVC_CONFIG = `${JSON.stringify(
  {
    model: "assets/weights/voice.pth",
    indexRate: 0,
    pitch: 0,
    f0Method: "rmvpe",
    python: "runtime/python.exe",
  },
  null,
  2,
)}\n`;

export const openCharacters = (target: FolderTarget): Promise<void> =>
  openFolder(target, CHARACTERS_FOLDER, {
    "model.txt": "qwen3.5:9b\n",
    "README.md": GUIDE,
    "Yuki/character.json": `${JSON.stringify(EXAMPLE, null, 2)}\n`,
    "rvc/README.md": RVC_GUIDE,
    "rvc/config.json": RVC_CONFIG,
  });

export async function openCharacterFolder(
  target: FolderTarget,
  character: Character,
): Promise<void> {
  const folder = character.id.startsWith("folder:") ? character.id.slice("folder:".length) : null;
  if (folder === null) return openCharacters(target);
  const available = await listFolders(target, CHARACTERS_FOLDER);
  if (!available?.includes(folder)) throw new Error("That character folder could not be found.");
  return openFolder(target, `${CHARACTERS_FOLDER}/${folder}`, {});
}
