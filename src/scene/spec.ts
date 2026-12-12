// JSON-safe scene description. Narrative data only: no functions, no code.
import { Key } from "../core/math";
import { ActorId } from "../rig/bodies";
import { Facing, Side } from "../rig/pose";

export interface ClipSpec {
  motion: string;
  /** Absolute composition frames, [start, end). */
  start: number;
  end: number;
  params?: Record<string, unknown>;
}

export interface ActorSpec {
  /** Unique key within the shot (used by anchor targets). */
  id: string;
  kind: ActorId;
  x: number;
  facing: Facing;
  /** "main": stands on the front ground line. "background": stands at the back-wall line, behind door panels. */
  depth?: "main" | "background";
  /** Scale for background depth (perspective). */
  depthScale?: number;
  clips: ClipSpec[];
}

export interface PropSpec {
  id: string;
  kind: "briefcase";
  /** Initially held in an actor's hand, or resting on the floor at x. */
  heldBy?: { actor: string; hand: Side };
  restX?: number;
  depth?: "near" | "far";
}

export interface CaptionWord {
  text: string;
  emphasis?: boolean;
}
export interface CaptionCue {
  startFrame: number;
  endFrame: number;
  lines: CaptionWord[][];
}

export interface CameraKey {
  frame: number;
  zoom: number;
  cx: number;
  cy: number;
}

export interface ShotSpec {
  id: string;
  environment: string;
  /** Absolute frames, [start, end). */
  start: number;
  end: number;
  actors: ActorSpec[];
  props?: PropSpec[];
  /** Door open amount (0..1) keyframes per door id from the environment layout. */
  doors?: Record<string, Key[]>;
  /** Intensity multiplier keyframes per light id (default 1). */
  lights?: Record<string, Key[]>;
  camera?: CameraKey[];
  /** Overall exposure multiplier keys (emotional ambience, used sparingly). */
  exposure?: Key[];
}

export interface FilmSpec {
  id: string;
  fps: number;
  width: number;
  height: number;
  durationFrames: number;
  /** True for engine fixtures/benchmarks: never production narration. */
  fixture?: boolean;
  /** True for the ANIMATIC: word times are estimates. Renders a visible label; final render, QA and packaging refuse it. */
  estimated?: boolean;
  shots: ShotSpec[];
  captions?: CaptionCue[];
  /** Caption block top (px). Chosen per episode to stay inside the safe area and clear of the actors. */
  captionTop?: number;
}
