// Local Remotion render of a resolved FilmSpec (the "Episode" composition). No network: the headless shell is cached.
import path from "node:path";
import { bundle } from "@remotion/bundler";
import { renderMedia, renderStill, selectComposition } from "@remotion/renderer";
import { FilmSpec } from "../../src/scene/spec";

export const prepareFilm = async (film: FilmSpec) => {
  const serveUrl = await bundle({ entryPoint: path.resolve("src/index.ts") });
  const inputProps = { film: film as unknown as Record<string, unknown> };
  const composition = await selectComposition({ serveUrl, id: "Episode", inputProps });
  return { serveUrl, inputProps, composition };
};
export type PreparedFilm = Awaited<ReturnType<typeof prepareFilm>>;

/** Silent H.264 yuv420p render; scale 0.5 gives the 540×960 draft. */
export const renderSilent = async (f: PreparedFilm, out: string, scale: number, label: string): Promise<void> => {
  let last = -10;
  await renderMedia({
    serveUrl: f.serveUrl,
    composition: f.composition,
    inputProps: f.inputProps,
    codec: "h264",
    pixelFormat: "yuv420p",
    crf: 18,
    imageFormat: "png",
    scale,
    outputLocation: out,
    overwrite: true,
    muted: true,
    onProgress: ({ progress }) => {
      const pct = Math.floor(progress * 100);
      if (pct >= last + 10) {
        last = pct;
        console.log(`[${label}] ${pct}%`);
      }
    },
  });
};

export const renderFrame = async (f: PreparedFilm, frame: number, out: string): Promise<void> => {
  await renderStill({ serveUrl: f.serveUrl, composition: f.composition, inputProps: f.inputProps, frame, output: out, imageFormat: "png", overwrite: true });
};
