import { FATHER_HEIGHT } from "../rig/bodies";

export interface PropDims {
  width: number;
  height: number;
  handleH: number;
  /** Distance from the grip point (top of handle, where the hand closes) to the prop bottom. */
  gripToBottom: number;
}

/** Real-world-ish proportions relative to the father's height (≈ 40×28 cm case for a 180 cm adult). */
export const PROP_DIMS: Record<string, PropDims> = {
  briefcase: (() => {
    const width = FATHER_HEIGHT * 0.22;
    const height = FATHER_HEIGHT * 0.15;
    const handleH = FATHER_HEIGHT * 0.032;
    return { width, height, handleH, gripToBottom: height + handleH * 0.85 };
  })(),
};

export const propDims = (kind: string): PropDims => {
  const d = PROP_DIMS[kind];
  if (!d) throw new Error(`Unknown prop kind '${kind}'`);
  return d;
};
