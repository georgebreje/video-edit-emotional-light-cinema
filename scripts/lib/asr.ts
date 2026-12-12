// Speech-recognition adapters that return real word timings.
//  - whisper: local whisper.cpp through @remotion/install-whisper-cpp (default; no network once installed).
//  - fixture:<file.json>: word timings recorded with a FIXTURE voice, for engine tests only.
// Optional ElevenLabs forced alignment is not implemented: it needs the owner's permission and an API key.
import fs from "node:fs";
import path from "node:path";
import { AsrWord } from "../../src/pipeline/align";
import { toWhisperWav } from "./audio";

export const WHISPER_DIR = path.resolve(".cache/whisper");
/** whisper.cpp release used on Windows by @remotion/install-whisper-cpp (prebuilt binary). */
export const WHISPER_CPP_VERSION = "1.5.5";
export const DEFAULT_WHISPER_MODEL = "small.en";

export interface AsrResult {
  provider: string;
  fixture: boolean;
  words: AsrWord[];
  details: Record<string, unknown>;
}

const loadWhisper = async () => import("@remotion/install-whisper-cpp");

export const whisperStatus = async (model: string) => {
  // Same rule as @remotion/install-whisper-cpp (not exported there): releases before 1.7.4 ship main(.exe) at the root.
  const exe = path.join(WHISPER_DIR, "whisper.cpp", process.platform === "win32" ? "main.exe" : "main");
  const modelFile = path.join(WHISPER_DIR, "models", `ggml-${model}.bin`);
  return { exe, exeExists: fs.existsSync(exe), modelFile, modelExists: fs.existsSync(modelFile) };
};

/** Downloads the whisper.cpp binary and a model. Network: run only with the owner's permission (npm run whisper:install). */
export const installWhisper = async (model: string): Promise<void> => {
  const w = await loadWhisper();
  await w.installWhisperCpp({ to: path.join(WHISPER_DIR, "whisper.cpp"), version: WHISPER_CPP_VERSION });
  fs.mkdirSync(path.join(WHISPER_DIR, "models"), { recursive: true });
  await w.downloadWhisperModel({ model: model as Parameters<typeof w.downloadWhisperModel>[0]["model"], folder: path.join(WHISPER_DIR, "models") });
};

const transcribeWhisper = async (audio: string, workDir: string, model: string): Promise<AsrResult> => {
  const st = await whisperStatus(model);
  if (!st.exeExists || !st.modelExists) {
    throw new Error(
      `local Whisper is not installed (${st.exeExists ? "" : "binary "}${st.modelExists ? "" : `model ${model}`} missing under ${WHISPER_DIR}). ` +
        `It needs a one-time download; run "npm run whisper:install -- --model ${model}" after the owner approves it.`,
    );
  }
  const w = await loadWhisper();
  // whisper.cpp runs from its own folder: hand it an absolute path.
  const wav = path.resolve(workDir, "voiceover.16k.wav");
  toWhisperWav(audio, wav);
  const out = await w.transcribe({
    inputPath: wav,
    whisperPath: path.join(WHISPER_DIR, "whisper.cpp"),
    whisperCppVersion: WHISPER_CPP_VERSION,
    model: model as Parameters<typeof w.transcribe>[0]["model"],
    modelFolder: path.join(WHISPER_DIR, "models"),
    tokenLevelTimestamps: true,
    splitOnWord: true,
    language: "en",
    printOutput: false,
  });
  const { captions } = w.toCaptions({ whisperCppOutput: out });
  fs.rmSync(wav, { force: true });
  return {
    provider: `whisper.cpp ${WHISPER_CPP_VERSION} / ${model}`,
    fixture: false,
    words: captions.map((c) => ({ text: c.text, startMs: c.startMs, endMs: c.endMs, confidence: c.confidence })),
    details: { model, language: out.result.language },
  };
};

export const transcribe = async (provider: string, audio: string, workDir: string, model = DEFAULT_WHISPER_MODEL): Promise<AsrResult> => {
  if (provider === "whisper") return transcribeWhisper(audio, workDir, model);
  if (provider.startsWith("fixture:")) {
    const file = provider.slice("fixture:".length);
    const data = JSON.parse(fs.readFileSync(file, "utf8")) as { fixture?: boolean; words: AsrWord[]; source?: string };
    if (data.fixture !== true) throw new Error(`${file} is not marked "fixture": true; fixture timings are for tests only`);
    return { provider: `FIXTURE ${data.source ?? file}`, fixture: true, words: data.words, details: { file } };
  }
  if (provider === "elevenlabs") throw new Error("ElevenLabs forced alignment is not implemented (needs owner permission and an API key)");
  throw new Error(`unknown ASR provider "${provider}" (whisper | fixture:<file.json>)`);
};
