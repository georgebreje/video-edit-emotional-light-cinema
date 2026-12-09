import React, { useEffect, useState } from "react";
import { continueRender, delayRender } from "remotion";
import { clamp01 } from "../core/math";
import { CAPTION, PALETTE } from "../core/tokens";
import { CaptionCue } from "../scene/spec";

export const CAPTION_FONT = '"EB Garamond", Georgia, "Times New Roman", serif';

/** Block rendering until the bundled serif is ready, so no frame renders with a fallback font. */
const useFontReady = () => {
  const [handle] = useState(() => delayRender("Loading EB Garamond"));
  useEffect(() => {
    Promise.all([
      document.fonts.load(`400 ${CAPTION.fontSizePx}px "EB Garamond"`),
      document.fonts.load(`italic 400 ${CAPTION.fontSizePx}px "EB Garamond"`),
    ])
      .then(() => {
        // Evidence for the render report: did the bundled serif actually load?
        const ok = document.fonts.check(`400 ${CAPTION.fontSizePx}px "EB Garamond"`);
        console.log(`[font] EB Garamond loaded=${ok}`);
        continueRender(handle);
      })
      .catch((err) => {
        // Fallback serif will be used; the render report must disclose it.
        console.warn("EB Garamond failed to load, using fallback", err);
        continueRender(handle);
      });
  }, [handle]);
};

/**
 * Editorial phrase captions: ivory serif, selective amber emphasis, soft contrast shadow.
 * Placed inside the conservative safe area (x 90..900). No bouncing, no all-caps karaoke.
 */
export const Captions: React.FC<{ cues: readonly CaptionCue[]; frame: number; top: number }> = ({ cues, frame, top }) => {
  useFontReady();
  const cue = cues.find((c) => frame >= c.startFrame && frame < c.endFrame);
  if (!cue) return null;
  const fade = 7;
  const a = Math.min(clamp01((frame - cue.startFrame) / fade), clamp01((cue.endFrame - frame) / fade));
  const m = CAPTION.safeMarginsPx;
  return (
    <div
      style={{
        position: "absolute",
        left: m.left,
        width: 1080 - m.left - m.right,
        top,
        textAlign: "center",
        fontFamily: CAPTION_FONT,
        fontSize: CAPTION.fontSizePx,
        lineHeight: 1.28,
        letterSpacing: 0.2,
        color: PALETTE.ivory,
        opacity: a,
        transform: `translateY(${(1 - a) * 6}px)`,
        textShadow: `0 2px 14px rgba(10,22,29,0.85), 0 0 2px rgba(10,22,29,0.6)`,
      }}
    >
      {cue.lines.slice(0, CAPTION.maxLines).map((line, i) => (
        <div key={i}>
          {line.map((w, k) => (
            <span
              key={k}
              style={w.emphasis ? { color: PALETTE.light, fontStyle: "italic" } : undefined}
            >
              {k > 0 ? " " : ""}
              {w.text}
            </span>
          ))}
        </div>
      ))}
    </div>
  );
};
