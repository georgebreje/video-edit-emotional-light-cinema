import React from "react";
import { AbsoluteFill, useCurrentFrame } from "remotion";
import { clamp01, r2 } from "../core/math";
import { PALETTE } from "../core/tokens";
import { EnvironmentView } from "../env/views/common";
import { FrontDoorView } from "../env/views/FrontDoorView";
import { LivingRoomView } from "../env/views/LivingRoomView";
import { ActorState, ShotState, evaluateShot, shotAt } from "../scene/evaluate";
import { FilmSpec } from "../scene/spec";
import { CharacterLayer, CharacterLayerView } from "./Character";
import { CAPTION_FONT, Captions } from "./Captions";
import { GroundShadow } from "./Light";
import { shadeFor } from "./lighting";
import { Briefcase } from "./Props";

export const ENV_VIEWS: Record<string, EnvironmentView> = {
  FrontDoor: FrontDoorView,
  LivingRoom: LivingRoomView,
};

const Shadows: React.FC<{ state: ShotState; actors: ActorState[] }> = ({ state, actors }) => (
  <g>
    {actors.map((a) => {
      const j = a.joints;
      const H = a.body.height;
      const g = a.groundY;
      const hipH = g - j.pelvis.y;
      const crouch = clamp01(1 - hipH / (H * 0.5));
      const shade = shadeFor(a, state.env, state.lights);
      const away = Math.sign(j.pelvis.x - shade.key.x) || 1;
      const id = `${state.shot.id}-${a.spec.id}`;
      const feet = (["near", "far"] as const).map((s) => {
        const leg = j.legs[s];
        const lift = g - (leg.ankle.y + a.body.ankleH);
        const op = 0.6 * (1 - clamp01(lift / (a.body.footLen * 0.5)));
        return (
          <GroundShadow
            key={s}
            id={`${id}-foot-${s}`}
            x={leg.ankle.x + j.facing * a.body.footLen * 0.28}
            y={g + 1}
            rx={a.body.footLen * 0.62}
            ry={a.body.footLen * 0.11}
            opacity={op}
          />
        );
      });
      const knees = (["near", "far"] as const).map((s) => {
        const k = j.legs[s].knee;
        const op = 0.55 * (1 - clamp01((g - k.y) / (a.body.thighW[1] * 1.5)));
        return <GroundShadow key={`k${s}`} id={`${id}-knee-${s}`} x={k.x} y={g + 1} rx={a.body.thighW[1] * 0.9} ry={a.body.thighW[1] * 0.2} opacity={op} />;
      });
      return (
        <g key={a.spec.id}>
          <GroundShadow id={`${id}-cast`} x={j.pelvis.x + away * H * 0.28} y={g + 4} rx={H * (0.42 + 0.1 * crouch)} ry={H * 0.03} opacity={0.22 * shade.warmth} />
          <GroundShadow id={`${id}-ao`} x={j.pelvis.x} y={g + 2} rx={H * (0.17 + 0.12 * crouch)} ry={H * 0.022} opacity={0.42} />
          {feet}
          {knees}
        </g>
      );
    })}
    {state.props.map((p) => {
      const lift = state.env.groundY - p.bottom.y;
      const op = 0.6 * (1 - clamp01(lift / 120));
      return (
        <GroundShadow key={p.spec.id} id={`${state.shot.id}-prop-${p.spec.id}`} x={p.bottom.x} y={state.env.groundY + 1} rx={70} ry={8} opacity={op} />
      );
    })}
  </g>
);

const ActorsAndProps: React.FC<{ state: ShotState; actors: ActorState[]; withProps: boolean }> = ({
  state,
  actors,
  withProps,
}) => {
  const layer = (l: CharacterLayer) =>
    actors.map((a) => (
      <CharacterLayerView
        key={`${a.spec.id}-${l}`}
        id={`${state.shot.id}-${a.spec.id}`}
        joints={a.joints}
        layer={l}
        shade={shadeFor(a, state.env, state.lights)}
      />
    ));
  const props = (depth: "near" | "far") =>
    withProps
      ? state.props.filter((p) => p.depth === depth).map((p) => <Briefcase key={p.spec.id} state={p} dim={depth === "far" ? 0.25 : 0} />)
      : null;
  return (
    <g>
      {layer("far")}
      {props("far")}
      {layer("body")}
      {props("near")}
      {layer("near")}
    </g>
  );
};

export const FilmView: React.FC<{ film: FilmSpec; captionTop?: number }> = ({ film, captionTop = 300 }) => {
  const frame = useCurrentFrame();
  const shot = shotAt(film, frame);
  if (!shot) return <AbsoluteFill style={{ backgroundColor: PALETTE.midnight }} />;
  const state = evaluateShot(shot, frame);
  const view = ENV_VIEWS[shot.environment];
  if (!view) throw new Error(`No view for environment ${shot.environment}`);
  const main = state.actors.filter((a) => a.spec.depth !== "background");
  const back = state.actors.filter((a) => a.spec.depth === "background");
  const { zoom, cx, cy } = state.camera;
  const cam = `translate(540 960) scale(${r2(zoom * 1000) / 1000}) translate(${r2(-cx)} ${r2(-cy)})`;
  const backgroundActors = back.length ? (
    <g>
      <Shadows state={state} actors={back} />
      <ActorsAndProps state={state} actors={back} withProps={false} />
    </g>
  ) : undefined;
  return (
    <AbsoluteFill style={{ backgroundColor: PALETTE.midnight }}>
      <svg width={film.width} height={film.height} viewBox={`0 0 ${film.width} ${film.height}`}>
        <g transform={cam}>
          <view.Back state={state} backgroundActors={backgroundActors} />
          <view.FloorLight state={state} />
          <Shadows state={state} actors={main} />
          <ActorsAndProps state={state} actors={main} withProps />
          <view.Front state={state} />
          <view.Atmosphere state={state} />
        </g>
        {state.exposure !== 1 ? (
          <rect width={film.width} height={film.height} fill={PALETTE.midnight} opacity={clamp01(1 - state.exposure)} />
        ) : null}
      </svg>
      <Captions cues={film.captions ?? []} frame={frame} top={film.captionTop ?? captionTop} />
      {film.estimated ? (
        <div
          style={{
            position: "absolute",
            left: 90,
            top: 110,
            fontFamily: CAPTION_FONT,
            fontSize: 34,
            fontStyle: "italic",
            color: PALETTE.ivory,
            opacity: 0.8,
          }}
        >
          animatic · estimated timing, not the voice
        </div>
      ) : null}
    </AbsoluteFill>
  );
};
