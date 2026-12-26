/** Keeps RVC loaded for the lifetime of the sidekick window. */
import { squashAtomCommandFailure, runAtomCommand } from "@t3tools/client-runtime/state/runtime";

import { randomUUID } from "../../../lib/utils";
import { appAtomRegistry } from "../../../rpc/atomRegistry";
import { terminalEnvironment } from "../../../state/terminal";
import { readBytes, readText, writeText, type FolderTarget } from "../wallpaper/folderWallpapers";

const ROOT = "sidekicks/rvc";
const TEMP = `${ROOT}/.t3`;
const CONFIG = `${ROOT}/config.json`;
const OUTPUT = `${TEMP}/output.wav`;
const STATUS = `${TEMP}/status.json`;
const START_TIMEOUT_MS = 180_000;
const CONVERT_TIMEOUT_MS = 180_000;
const LOOK_MS = 250;

interface Settings {
  readonly model: string;
  readonly index?: string;
  readonly indexRate?: number;
  readonly pitch?: number;
  readonly f0Method?: "rmvpe" | "pm";
  readonly python?: string;
}

interface WorkerStatus {
  readonly state: "loading" | "ready" | "done" | "failed";
  readonly id?: string;
  readonly error?: string;
}

const WORKER = String.raw`import base64, json, os, pathlib, sys, time, traceback
root = pathlib.Path(__file__).resolve().parent.parent
temp = root / ".t3"
temp.mkdir(parents=True, exist_ok=True)
status_path = temp / "status.json"
def status(value):
    pending = temp / "status.pending"
    pending.write_text(json.dumps(value), encoding="utf-8")
    pending.replace(status_path)
status({"state": "loading"})
try:
    os.chdir(root)
    os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")
    os.environ.setdefault("index_root", str(root / "logs"))
    os.environ.setdefault("outside_index_root", str(root / "assets" / "indices"))
    os.environ.setdefault("rmvpe_root", str(root / "assets" / "rmvpe"))
    config_data = json.loads((root / "config.json").read_text(encoding="utf-8"))
    model_value = config_data.get("model")
    model = (root / model_value).resolve() if isinstance(model_value, str) and model_value else None
    if model is None or not model.is_file():
        models = sorted((root / "assets" / "weights").glob("*.pth"))
        if len(models) != 1:
            raise FileNotFoundError("Put one .pth model in assets/weights, or set model in config.json")
        model = models[0]
    if root not in model.parents or model.suffix.lower() != ".pth":
        raise ValueError("The RVC model must be a .pth file inside sidekicks/rvc")
    index_value = config_data.get("index")
    index = (root / index_value).resolve() if isinstance(index_value, str) and index_value else None
    if index is not None and root not in index.parents:
        raise ValueError("The RVC index must stay inside sidekicks/rvc")
    if index is not None and not index.is_file():
        raise FileNotFoundError("RVC index was not found: " + str(index_value))
    index_rate = float(config_data.get("indexRate", 0)) if index is not None else 0.0
    if not 0 <= index_rate <= 1:
        raise ValueError("RVC indexRate must be between 0 and 1")
    pitch = int(config_data.get("pitch", 0))
    if not -24 <= pitch <= 24:
        raise ValueError("RVC pitch must be from -24 to 24")
    f0_method = config_data.get("f0Method", "rmvpe")
    if f0_method not in ("rmvpe", "pm"):
        raise ValueError("RVC f0Method must be rmvpe or pm")
    speaker_id = int(config_data.get("speakerId", 0))
    os.environ["weight_root"] = str(model.parent)
    saved_argv = sys.argv[:]
    sys.argv = [sys.argv[0]]
    from configs.config import Config
    from infer.vc.modules import VC
    import soundfile as sf
    rvc_config = Config()
    sys.argv = saved_argv
    converter = VC(rvc_config)
    converter.get_vc(model.name)
    (temp / "request.json").unlink(missing_ok=True)
    for stale in temp.glob("input-*.wav*"):
        stale.unlink(missing_ok=True)
    status({"state": "ready"})
    last_id = None
    while True:
        try:
            request = json.loads((temp / "request.json").read_text(encoding="utf-8"))
            request_id = request.get("id")
            if isinstance(request_id, str) and request_id and request_id != last_id:
                last_id = request_id
                source = temp / ("input-" + request_id + ".wav")
                output = temp / "output.wav"
                try:
                    input_path = temp / ("input-" + request_id + ".wav.b64")
                    source.write_bytes(base64.b64decode(input_path.read_bytes(), validate=True))
                    message, result = converter.vc_single(speaker_id, str(source), pitch, f0_method, str(index) if index else "", index_rate, 0, 1.0, 0.33)
                    if not result or result[0] is None or result[1] is None:
                        raise RuntimeError(message)
                    sf.write(str(output), result[1], result[0])
                    status({"state": "done", "id": request_id})
                except Exception:
                    status({"state": "done", "id": request_id, "error": traceback.format_exc()[-4000:]})
                finally:
                    source.unlink(missing_ok=True)
                    (temp / ("input-" + request_id + ".wav.b64")).unlink(missing_ok=True)
        except Exception:
            pass
        time.sleep(0.15)
except Exception:
    status({"state": "failed", "error": traceback.format_exc()[-4000:]})
    raise
`;

function record(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
}

function checkedPath(value: unknown, name: string, optional = false): string | null {
  if (optional && (value === undefined || value === null || value === "")) return null;
  if (
    typeof value !== "string" ||
    value.trim() === "" ||
    value.startsWith("/") ||
    value.includes(":") ||
    value.split(/[\\/]/).includes("..") ||
    !/^[\w./\\ -]+$/.test(value)
  ) {
    throw new Error(`RVC config has an invalid ${name} path.`);
  }
  return value.replaceAll("\\", "/");
}

function settingsFrom(raw: string | null): Settings {
  if (raw === null) {
    throw new Error(
      "RVC is not set up yet. Put the RVC WebUI files in Scratch/sidekicks/rvc and add config.json.",
    );
  }
  let parsed: Record<string, unknown>;
  try {
    parsed = record(JSON.parse(raw));
  } catch {
    throw new Error("RVC config.json is not valid JSON.");
  }
  const model = checkedPath(parsed.model, "model");
  const index = checkedPath(parsed.index, "index", true);
  const python = checkedPath(parsed.python ?? "runtime/python.exe", "python");
  const indexRate = parsed.indexRate ?? 0;
  const pitch = parsed.pitch ?? 0;
  const f0Method = parsed.f0Method ?? "rmvpe";
  if (
    typeof indexRate !== "number" ||
    !Number.isFinite(indexRate) ||
    indexRate < 0 ||
    indexRate > 1
  ) {
    throw new Error("RVC indexRate must be between 0 and 1.");
  }
  if (typeof pitch !== "number" || !Number.isInteger(pitch) || pitch < -24 || pitch > 24) {
    throw new Error("RVC pitch must be a whole number from -24 to 24.");
  }
  if (f0Method !== "rmvpe" && f0Method !== "pm") {
    throw new Error('RVC f0Method must be "rmvpe" or "pm".');
  }
  return {
    model: model!,
    ...(index === null ? {} : { index }),
    indexRate,
    pitch,
    f0Method,
    python: python!,
  };
}

function quote(value: string, windows: boolean): string {
  return windows ? `'${value.replaceAll("'", "''")}'` : `'${value.replaceAll("'", "'\\''")}'`;
}

function encodeBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunk) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunk));
  }
  return btoa(binary);
}

function statusFrom(raw: string | null): WorkerStatus | null {
  if (raw === null) return null;
  try {
    const value = record(JSON.parse(raw));
    if (
      value.state === "loading" ||
      value.state === "ready" ||
      value.state === "done" ||
      value.state === "failed"
    ) {
      return {
        state: value.state,
        ...(typeof value.id === "string" ? { id: value.id } : {}),
        ...(typeof value.error === "string" ? { error: value.error } : {}),
      };
    }
  } catch {
    return null;
  }
  return null;
}

export class RvcWorker {
  private target: FolderTarget | null = null;

  private terminal: { readonly threadId: string; readonly terminalId: string } | null = null;

  private starting: Promise<void> | null = null;

  private stopping: Promise<void> | null = null;

  async convert(target: FolderTarget, sourceUrl: string, signal: AbortSignal): Promise<Blob> {
    const stop = () => void this.close();
    signal.addEventListener("abort", stop, { once: true });
    try {
      signal.throwIfAborted();
      const source = await fetch(sourceUrl).catch(() => null);
      if (!source?.ok) throw new Error("Could not read the locally generated voice for RVC.");
      const bytes = new Uint8Array(await source.arrayBuffer());
      if (bytes.length === 0 || bytes.length > 60_000_000) {
        throw new Error("The RVC source audio is empty or too large.");
      }
      await this.ensure(target, signal);
      signal.throwIfAborted();
      const id = randomUUID();
      await writeText(target, `${TEMP}/input-${id}.wav.b64`, encodeBase64(bytes));
      await writeText(target, `${TEMP}/request.json`, JSON.stringify({ id }));
      const deadline = Date.now() + CONVERT_TIMEOUT_MS;
      while (Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, LOOK_MS));
        signal.throwIfAborted();
        const status = statusFrom(await readText(target, STATUS));
        if (status?.state === "failed")
          throw new Error(`RVC could not start: ${status.error ?? "unknown error"}`);
        if (status?.state !== "done" || status.id !== id) continue;
        if (status.error) throw new Error(`RVC could not convert the voice: ${status.error}`);
        const audio = await readBytes(target, OUTPUT);
        if (audio === null || audio.size < 44) throw new Error("RVC returned an invalid WAV file.");
        const declared = new DataView(await audio.slice(4, 8).arrayBuffer()).getUint32(0, true);
        if (audio.size < declared + 8) throw new Error("RVC returned an incomplete WAV file.");
        return audio;
      }
      throw new Error("RVC took too long to convert the character's voice.");
    } catch (error) {
      if (signal.aborted) await this.close();
      throw error;
    } finally {
      signal.removeEventListener("abort", stop);
    }
  }

  close(): Promise<void> {
    if (this.stopping !== null) return this.stopping;
    const terminal = this.terminal;
    const target = this.target;
    this.terminal = null;
    this.target = null;
    if (terminal === null) return Promise.resolve();
    const stopping = runAtomCommand(
      appAtomRegistry,
      terminalEnvironment.close,
      {
        environmentId: target!.environmentId,
        input: { ...terminal, deleteHistory: true },
      },
      { label: "Stop the sidekick RVC worker", reportFailure: false },
    )
      .then(() => {})
      .catch(() => {});
    this.stopping = stopping;
    void stopping.finally(() => {
      if (this.stopping === stopping) this.stopping = null;
    });
    return stopping;
  }

  private async ensure(target: FolderTarget, signal: AbortSignal): Promise<void> {
    if (this.terminal !== null && this.target?.environmentId === target.environmentId) return;
    if (this.starting !== null) await this.starting.catch(() => {});
    if (this.stopping !== null) await this.stopping;
    if (this.terminal !== null && this.target?.environmentId === target.environmentId) return;
    const start = (async () => {
      if (this.terminal !== null) await this.close();
      const settings = settingsFrom(await readText(target, CONFIG));
      await this.start(target, settings, signal);
    })();
    this.starting = start;
    try {
      await start;
    } finally {
      if (this.starting === start) this.starting = null;
    }
  }

  private async start(
    target: FolderTarget,
    settings: Settings,
    signal: AbortSignal,
  ): Promise<void> {
    const windows = target.root.includes("\\");
    const python = settings.python!;
    const invoke = /^[\w.-]+$/.test(python) ? python : quote(python, windows);
    const command = windows
      ? `Set-Location ${quote(ROOT, true)}; & ${invoke} '.t3/worker.py'`
      : `cd ${quote(ROOT, false)} && ${invoke} '.t3/worker.py'`;
    const session = { threadId: "sidekick-rvc", terminalId: randomUUID() };
    await writeText(target, `${TEMP}/worker.py`, WORKER);
    await writeText(target, STATUS, JSON.stringify({ state: "loading" }));
    signal.throwIfAborted();
    const opened = await runAtomCommand(
      appAtomRegistry,
      terminalEnvironment.open,
      {
        environmentId: target.environmentId,
        input: { ...session, cwd: target.root, cols: 120, rows: 30 },
      },
      { label: "Start the sidekick RVC worker", reportFailure: false },
    );
    if (opened._tag === "Failure") throw squashAtomCommandFailure(opened);
    this.terminal = session;
    this.target = target;
    try {
      const written = await runAtomCommand(
        appAtomRegistry,
        terminalEnvironment.write,
        { environmentId: target.environmentId, input: { ...session, data: `${command}\r` } },
        { label: "Start the sidekick RVC worker", reportFailure: false },
      );
      if (written._tag === "Failure") throw squashAtomCommandFailure(written);
      const deadline = Date.now() + START_TIMEOUT_MS;
      while (Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, LOOK_MS));
        signal.throwIfAborted();
        const status = statusFrom(await readText(target, STATUS));
        if (status?.state === "ready") return;
        if (status?.state === "failed") {
          throw new Error(`RVC could not start: ${status.error ?? "unknown error"}`);
        }
      }
      throw new Error("RVC took too long to load its model.");
    } catch (error) {
      await this.close();
      throw error;
    }
  }
}
