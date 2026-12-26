/** Asks a local model through Ollama: free, without limits, and nothing leaves the computer. */
import type { ScopedThreadRef } from "@t3tools/contracts/environment";

import { appAtomRegistry } from "../../../rpc/atomRegistry";
import { environmentThreadDetails } from "../../../state/threads";
import { openScratch, readText, writeText, type FolderTarget } from "../wallpaper/folderWallpapers";
import { CHARACTERS_FOLDER } from "./characters";
import { curlOf, runUntil } from "./shell";

const DEFAULT_MODEL = "qwen3.5:9b";
const ASK = `${CHARACTERS_FOLDER}/ask.json`;
const ANSWER = `${CHARACTERS_FOLDER}/answer.json`;
/** Loading a model from disk for the first time can take two minutes. */
const TIMEOUT_S = 240;

/** The conversation with its full text; the quieter copies leave the text out. */
export const readConversation = (ref: ScopedThreadRef) =>
  appAtomRegistry.get(environmentThreadDetails.threadAtom(ref))?.projection.visibleTurnItems ?? [];

interface Answer {
  readonly error?: string;
  readonly message?: { readonly content?: string };
}

/** `null` while the file is empty or half written. */
function parseAnswer(raw: string | null): Answer | null {
  try {
    return raw ? (JSON.parse(raw) as Answer) : null;
  } catch {
    return null;
  }
}

export async function askModel(
  target: FolderTarget,
  prompt: string,
  signal: AbortSignal,
): Promise<string> {
  await openScratch(target);
  const model = (await readText(target, `${CHARACTERS_FOLDER}/model.txt`))?.trim() || DEFAULT_MODEL;
  await writeText(
    target,
    ASK,
    JSON.stringify({
      model,
      stream: false,
      think: false,
      // [cheesecake] it fills most of the graphics memory, so it does not stay long after the last question
      keep_alive: "2m",
      // [cheesecake] with this context the model just fits an 8 GB graphics card, so it is quick
      options: { num_ctx: 4096, num_predict: 420, temperature: 0.7 },
      messages: [{ role: "user", content: prompt }],
    }),
  );
  await writeText(target, ANSWER, "");
  const answer = await runUntil(
    target,
    [
      // listing the models starts Ollama when it is not running
      "ollama list",
      `${curlOf(target)} -s --max-time ${TIMEOUT_S} -o ${ANSWER} --data-binary "@${ASK}" http://127.0.0.1:11434/api/chat`,
    ],
    async () => parseAnswer(await readText(target, ANSWER)),
    TIMEOUT_S,
    signal,
  );
  if (answer?.error !== undefined) throw new Error(`Ollama: ${answer.error}`);
  if (answer?.message?.content) return answer.message.content;
  throw new Error(`Ollama did not answer. Is it installed, with the model ${model}?`);
}
