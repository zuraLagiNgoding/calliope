// Schematic storyboard frame drawn from scene data: framing from the camera
// angle, figures from the cast, luminance from the lighting preset and an
// overlay for camera movement. It is a diagram of the shot plan, not a render.
import type { CameraAngle, CameraMovement, LightingPreset, Scene } from "../../../shared/domain.ts";

const LIGHT: Record<LightingPreset, { sky: string; ground: string; fig: string }> = {
  day_exterior: { sky: "#5b5d63", ground: "#44464b", fig: "#1d1e21" },
  overcast: { sky: "#4d4f54", ground: "#3d3f43", fig: "#1f2023" },
  golden_hour: { sky: "#625a50", ground: "#48433d", fig: "#1f1c19" },
  night_exterior: { sky: "#1b1c22", ground: "#141519", fig: "#5c5e66" },
  interior_warm: { sky: "#4a4540", ground: "#36322f", fig: "#1b1917" },
  interior_cool: { sky: "#40454c", ground: "#30343a", fig: "#181a1d" },
  low_key: { sky: "#1a1a1c", ground: "#121213", fig: "#6a6a70" },
  high_key: { sky: "#8a8b90", ground: "#77787c", fig: "#2a2b2e" },
  neon: { sky: "#262433", ground: "#1a1924", fig: "#6f6d86" },
  studio: { sky: "#525357", ground: "#525357", fig: "#1e1f22" },
};

/** Figure height relative to frame height, and where the figure's feet sit. */
const FRAMING: Record<CameraAngle, { h: number; base: number; horizon: number | null; tilt?: number }> = {
  wide: { h: 0.34, base: 0.84, horizon: 0.58 },
  medium: { h: 1.15, base: 1.45, horizon: 0.55 },
  close_up: { h: 2.6, base: 2.85, horizon: 0.5 },
  extreme_close_up: { h: 5, base: 5.1, horizon: 0.5 },
  over_the_shoulder: { h: 1.1, base: 1.4, horizon: 0.5 },
  low_angle: { h: 0.9, base: 1.05, horizon: 0.82 },
  high_angle: { h: 0.4, base: 0.78, horizon: 0.18 },
  birds_eye: { h: 0.16, base: 0.6, horizon: null },
  pov: { h: 0.5, base: 0.9, horizon: 0.5 },
  dutch: { h: 0.9, base: 1.25, horizon: 0.55, tilt: -12 },
};

function Figure({ x, base, h, fill }: { x: number; base: number; h: number; fill: string }) {
  const head = h * 0.13;
  const w = h * 0.28;
  const top = base - h;
  return (
    <g fill={fill}>
      <circle cx={x} cy={top + head} r={head} />
      <path d={`M${x - w / 2},${base} L${x - w / 2},${top + head * 2.9} Q${x - w / 2},${top + head * 2.2} ${x},${top + head * 2.2} Q${x + w / 2},${top + head * 2.2} ${x + w / 2},${top + head * 2.9} L${x + w / 2},${base} Z`} />
    </g>
  );
}

function Movement({ m, W, H }: { m: CameraMovement; W: number; H: number }) {
  const s = { stroke: "#e8e8ea", strokeWidth: 1.4, fill: "none", strokeLinecap: "round" as const, strokeLinejoin: "round" as const, opacity: 0.85 };
  const arrow = (x1: number, y1: number, x2: number, y2: number) => {
    const a = Math.atan2(y2 - y1, x2 - x1);
    const k = 5;
    return (
      <g {...s}>
        <path d={`M${x1},${y1} L${x2},${y2}`} />
        <path d={`M${x2 - k * Math.cos(a - 0.5)},${y2 - k * Math.sin(a - 0.5)} L${x2},${y2} L${x2 - k * Math.cos(a + 0.5)},${y2 - k * Math.sin(a + 0.5)}`} />
      </g>
    );
  };
  const cx = W / 2;
  const cy = H / 2;
  switch (m) {
    case "static":
      return null;
    case "pan_left":
    case "truck_left":
      return arrow(cx + 22, 10, cx - 22, 10);
    case "pan_right":
    case "truck_right":
    case "follow":
      return arrow(cx - 22, 10, cx + 22, 10);
    case "tilt_up":
    case "crane_up":
      return arrow(W - 10, cy + 16, W - 10, cy - 16);
    case "tilt_down":
    case "crane_down":
      return arrow(W - 10, cy - 16, W - 10, cy + 16);
    case "dolly_in":
      return (
        <g>
          {arrow(10, 10, 22, 18)}
          {arrow(W - 10, 10, W - 22, 18)}
          {arrow(10, H - 10, 22, H - 18)}
          {arrow(W - 10, H - 10, W - 22, H - 18)}
        </g>
      );
    case "dolly_out":
      return (
        <g>
          {arrow(22, 18, 10, 10)}
          {arrow(W - 22, 18, W - 10, 10)}
          {arrow(22, H - 18, 10, H - 10)}
          {arrow(W - 22, H - 18, W - 10, H - 10)}
        </g>
      );
    case "orbit":
      return (
        <g {...s}>
          <ellipse cx={cx} cy={H - 12} rx={30} ry={5} strokeDasharray="3 2" />
          {arrow(cx + 20, H - 8.5, cx + 28, H - 10)}
        </g>
      );
    case "handheld":
      return <path {...s} d={`M${cx - 18},10 l6,-3 l6,5 l6,-5 l6,5 l6,-3`} />;
  }
}

export function ShotDiagram({ scene, aspect }: { scene: Scene; aspect: number }) {
  const H = 90;
  const W = Math.round(H * aspect);
  const L = LIGHT[scene.lighting.preset];
  const F = FRAMING[scene.camera.angle];
  const n = Math.min(scene.characters.length, 4);
  const horizonY = F.horizon === null ? null : F.horizon * H;
  const figH = F.h * H;
  const base = F.base * H;
  const spread = W / (n + 1);
  const closeShot = scene.camera.angle === "close_up" || scene.camera.angle === "extreme_close_up";

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-label={`${scene.camera.angle} shot diagram`}>
      <defs>
        <clipPath id={`clip-${scene.id}`}>
          <rect width={W} height={H} />
        </clipPath>
      </defs>
      <g clipPath={`url(#clip-${scene.id})`}>
        <rect width={W} height={H} fill={horizonY === null ? L.ground : L.sky} />
        <g transform={F.tilt ? `rotate(${F.tilt} ${W / 2} ${H / 2})` : undefined}>
          {horizonY !== null && <rect x={-W} y={horizonY} width={W * 3} height={H * 2} fill={L.ground} />}
          {horizonY !== null && <line x1={-W} x2={W * 2} y1={horizonY} y2={horizonY} stroke={L.fig} strokeOpacity={0.35} strokeWidth={0.6} />}
          {scene.camera.angle === "birds_eye"
            ? Array.from({ length: n }, (_, i) => <circle key={i} cx={spread * (i + 1)} cy={H / 2} r={5} fill={L.fig} />)
            : closeShot
              ? n > 0 && <Figure x={W / 2} base={base} h={figH} fill={L.fig} />
              : Array.from({ length: n }, (_, i) => <Figure key={i} x={spread * (i + 1)} base={base} h={figH * (1 - i * 0.04)} fill={L.fig} />)}
          {scene.camera.angle === "over_the_shoulder" && (
            <g fill={L.fig} opacity={0.95}>
              <circle cx={W * 0.12} cy={H * 0.42} r={H * 0.24} />
              <rect x={-W * 0.1} y={H * 0.62} width={W * 0.5} height={H * 0.6} rx={H * 0.2} />
            </g>
          )}
        </g>
        {/* thirds */}
        <g stroke="#ffffff" strokeOpacity={0.07} strokeWidth={0.5}>
          <line x1={W / 3} x2={W / 3} y1={0} y2={H} />
          <line x1={(2 * W) / 3} x2={(2 * W) / 3} y1={0} y2={H} />
          <line x1={0} x2={W} y1={H / 3} y2={H / 3} />
          <line x1={0} x2={W} y1={(2 * H) / 3} y2={(2 * H) / 3} />
        </g>
        <Movement m={scene.camera.movement} W={W} H={H} />
      </g>
    </svg>
  );
}
