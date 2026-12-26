/**
 * The desktop window cannot read answers from other programs on this computer itself, so T3 Code's
 * machine does it: a question goes into a file in Scratch, a short-lived hidden terminal hands it to
 * the program, and the answer comes back in a file. The command never contains any conversation.
 */
import { squashAtomCommandFailure, runAtomCommand } from "@t3tools/client-runtime/state/runtime";

import { randomUUID } from "../../../lib/utils";
import { appAtomRegistry } from "../../../rpc/atomRegistry";
import { terminalEnvironment } from "../../../state/terminal";
import type { FolderTarget } from "../wallpaper/folderWallpapers";

const LOOK_MS = 300;
const QUIET = { reportFailure: false } as const;

/** PowerShell has an own command named `curl`. */
export const curlOf = ({ root }: FolderTarget) => (root.includes("\\") ? "curl.exe" : "curl");

/** Runs `commands` in Scratch until `look` finds something. `null` when the time is up. */
export async function runUntil<T>(
  target: FolderTarget,
  commands: readonly string[],
  look: () => Promise<T | null>,
  seconds: number,
  signal: AbortSignal,
): Promise<T | null> {
  const { environmentId, root } = target;
  const session = { threadId: "sidekick", terminalId: randomUUID() };
  signal.throwIfAborted();
  const opened = await runAtomCommand(
    appAtomRegistry,
    terminalEnvironment.open,
    { environmentId, input: { ...session, cwd: root, cols: 120, rows: 30 } },
    { label: "Open the sidekick's terminal", ...QUIET },
  );
  if (opened._tag === "Failure") throw squashAtomCommandFailure(opened);
  try {
    const written = await runAtomCommand(
      appAtomRegistry,
      terminalEnvironment.write,
      { environmentId, input: { ...session, data: `${[...commands, "exit"].join("; ")}\r` } },
      { label: "Ask for the sidekick", ...QUIET },
    );
    if (written._tag === "Failure") throw squashAtomCommandFailure(written);
    const until = Date.now() + seconds * 1000;
    while (Date.now() < until) {
      await new Promise((resolve) => setTimeout(resolve, LOOK_MS));
      signal.throwIfAborted();
      const found = await look();
      if (found !== null) return found;
    }
    return null;
  } finally {
    void runAtomCommand(
      appAtomRegistry,
      terminalEnvironment.close,
      { environmentId, input: { ...session, deleteHistory: true } },
      { label: "Close the sidekick's terminal", ...QUIET },
    );
  }
}
