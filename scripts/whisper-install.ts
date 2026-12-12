// npm run whisper:install -- [--model medium.en]
// ONE-TIME NETWORK DOWNLOAD (owner permission required): whisper.cpp 1.5.5 Windows binary + one ggml model,
// into .cache/whisper/ (gitignored). After this, transcription runs fully offline.
import { DEFAULT_WHISPER_MODEL, WHISPER_DIR, installWhisper, whisperStatus } from "./lib/asr";
import { parseArgs } from "./lib/episode";

const main = async () => {
  const args = parseArgs();
  const model = typeof args.flags.model === "string" ? args.flags.model : DEFAULT_WHISPER_MODEL;
  const before = await whisperStatus(model);
  if (before.exeExists && before.modelExists) {
    console.log(`already installed: ${before.exe}, ${before.modelFile}`);
    return;
  }
  console.log(`downloading into ${WHISPER_DIR} (model ${model})…`);
  await installWhisper(model);
  const after = await whisperStatus(model);
  console.log(after.exeExists && after.modelExists ? `installed: ${after.exe}, ${after.modelFile}` : "install incomplete");
  if (!(after.exeExists && after.modelExists)) process.exit(1);
};
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
