import "@fontsource/eb-garamond/400.css";
import "@fontsource/eb-garamond/400-italic.css";
import React from "react";
import { Composition } from "remotion";
import benchmark from "./fixtures/benchmark.film.json";
import { FilmView } from "./render/FilmView";
import { FilmSpec } from "./scene/spec";

const bench = benchmark as unknown as FilmSpec;

const FilmComposition: React.FC<Record<string, unknown>> = (props) => (
  <FilmView film={props.film as FilmSpec} captionTop={(props.captionTop as number | undefined) ?? 300} />
);

export const RemotionRoot: React.FC = () => (
  <>
    {/* Audio-independent visual benchmark (FIXTURE — silent, not narration). */}
    <Composition
      id="Benchmark"
      component={FilmComposition}
      durationInFrames={bench.durationFrames}
      fps={bench.fps}
      width={bench.width}
      height={bench.height}
      defaultProps={{ film: bench as unknown as Record<string, unknown>, captionTop: 300 }}
    />
  </>
);
