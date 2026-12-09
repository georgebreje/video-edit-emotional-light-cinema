// Render PNG stills of a composition at given frames (for visual inspection).
// Usage: tsx scripts/stills.ts <compositionId> <outDir> <frame> [frame...] [--scale=0.5]
import path from "node:path";
import fs from "node:fs";
import { bundle } from "@remotion/bundler";
import { renderStill, selectComposition } from "@remotion/renderer";

const args = process.argv.slice(2);
const scaleArg = args.find((a) => a.startsWith("--scale="));
const scale = scaleArg ? Number(scaleArg.split("=")[1]) : 0.5;
const [id, outDir, ...framesRaw] = args.filter((a) => !a.startsWith("--"));
if (!id || !outDir || framesRaw.length === 0) {
  console.error("usage: tsx scripts/stills.ts <compositionId> <outDir> <frame...> [--scale=0.5]");
  process.exit(2);
}
const frames = framesRaw.map(Number);

const main = async () => {
  const serveUrl = await bundle({ entryPoint: path.resolve("src/index.ts") });
  const composition = await selectComposition({ serveUrl, id });
  fs.mkdirSync(outDir, { recursive: true });
  for (const frame of frames) {
    const output = path.join(outDir, `${id}-f${String(frame).padStart(4, "0")}.png`);
    await renderStill({
      serveUrl,
      composition,
      frame,
      output,
      scale,
      overwrite: true,
      onBrowserLog: (log) => {
        if (log.text.startsWith("[font]") || log.type === "warning" || log.type === "error") {
          console.log(`  browser ${log.type}: ${log.text}`);
        }
      },
    });
    console.log(output);
  }
};
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
