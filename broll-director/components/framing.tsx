"use client";

import { useId } from "react";
import type { ShotSpec } from "@/lib/schema";

/**
 * A storyboard framing diagram drawn from the shot's own parameters:
 * shot size, subject position on the thirds, camera height, light direction
 * and camera movement. It is a schematic — clearly labelled as such — not
 * a photograph or an AI image.
 */

type Props = Pick<ShotSpec, "shotSize" | "subjectPosition" | "cameraHeight" | "lightDirection" | "cameraMovement"> & {
  className?: string;
  showLabel?: boolean;
};

const CX = { "left-third": 30, center: 45, "right-third": 60 } as const;

export function FramingDiagram({ shotSize, subjectPosition, cameraHeight, lightDirection, cameraMovement, className, showLabel = true }: Props) {
  const id = useId().replace(/:/g, "");
  const cx = CX[subjectPosition] ?? 45;
  const horizon = cameraHeight === "low" ? 118 : cameraHeight === "high" ? 46 : cameraHeight === "overhead" ? -10 : 82;
  const rotate = cameraHeight === "dutch" ? -9 : 0;

  // Gradient direction for the subject's light.
  const grad = {
    front: { x1: 0.5, y1: 0, x2: 0.5, y2: 1, a: 0.9, b: 0.55 },
    "side-left": { x1: 0, y1: 0.5, x2: 1, y2: 0.5, a: 0.95, b: 0.12 },
    "side-right": { x1: 1, y1: 0.5, x2: 0, y2: 0.5, a: 0.95, b: 0.12 },
    back: { x1: 0.5, y1: 0, x2: 0.5, y2: 1, a: 0.16, b: 0.06 },
    top: { x1: 0.5, y1: 0, x2: 0.5, y2: 1, a: 0.95, b: 0.08 },
    practical: { x1: 1, y1: 0.2, x2: 0, y2: 0.9, a: 0.85, b: 0.1 },
    window: { x1: 0, y1: 0.2, x2: 1, y2: 0.8, a: 0.95, b: 0.15 },
  }[lightDirection] ?? { x1: 0.5, y1: 0, x2: 0.5, y2: 1, a: 0.8, b: 0.4 };

  const fill = `url(#subj-${id})`;
  const rim = lightDirection === "back";
  const move = movementGlyph(cameraMovement);

  return (
    <svg viewBox="0 0 90 160" className={className} role="img" aria-label={`Framing diagram: ${shotSize}, ${subjectPosition}, ${cameraHeight} camera, ${lightDirection} light`}>
      <defs>
        <linearGradient id={`subj-${id}`} x1={grad.x1} y1={grad.y1} x2={grad.x2} y2={grad.y2}>
          <stop offset="0" stopColor="#fff" stopOpacity={grad.a} />
          <stop offset="1" stopColor="#fff" stopOpacity={grad.b} />
        </linearGradient>
        <radialGradient id={`bg-${id}`} cx="0.5" cy="0.45" r="0.75">
          <stop offset="0" stopColor="#1d1d1d" />
          <stop offset="1" stopColor="#070707" />
        </radialGradient>
        <radialGradient id={`lamp-${id}`} cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#fff" stopOpacity="0.55" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
        <clipPath id={`clip-${id}`}>
          <rect width="90" height="160" />
        </clipPath>
      </defs>
      <rect width="90" height="160" fill={`url(#bg-${id})`} />
      <g clipPath={`url(#clip-${id})`}>
        <g transform={rotate ? `rotate(${rotate} 45 80)` : undefined}>
          {/* Environment */}
          {cameraHeight === "overhead" ? (
            <g stroke="#fff" strokeOpacity="0.07" strokeWidth="0.5">
              {Array.from({ length: 9 }, (_, i) => (
                <line key={`v${i}`} x1={i * 11 + 1} y1={-20} x2={i * 11 + 1} y2={180} />
              ))}
              {Array.from({ length: 16 }, (_, i) => (
                <line key={`h${i}`} x1={-20} y1={i * 11 + 1} x2={110} y2={i * 11 + 1} />
              ))}
            </g>
          ) : (
            <>
              <rect x="-20" y={horizon} width="130" height="200" fill="#fff" fillOpacity="0.035" />
              <line x1="-20" y1={horizon} x2="110" y2={horizon} stroke="#fff" strokeOpacity="0.14" strokeWidth="0.5" />
            </>
          )}
          {lightDirection === "window" ? (
            <g>
              <rect x={cx > 45 ? 6 : 64} y="22" width="20" height="44" fill="#fff" fillOpacity="0.1" stroke="#fff" strokeOpacity="0.25" strokeWidth="0.5" />
              <line x1={cx > 45 ? 16 : 74} y1="22" x2={cx > 45 ? 16 : 74} y2="66" stroke="#fff" strokeOpacity="0.25" strokeWidth="0.5" />
            </g>
          ) : null}
          {lightDirection === "practical" ? <circle cx={cx > 45 ? 18 : 72} cy="70" r="22" fill={`url(#lamp-${id})`} /> : null}

          <Subject size={shotSize} cx={cx} fill={fill} rim={rim} />
        </g>
      </g>

      {move ? <g stroke="#fff" strokeOpacity="0.85" strokeWidth="1" fill="none" strokeLinecap="round" strokeLinejoin="round">{move}</g> : null}

      {showLabel ? (
        <g>
          <rect x="4" y="4" width={shotSize.length * 4.2 + 6} height="9" rx="2" fill="#000" fillOpacity="0.55" />
          <text x="7" y="10.6" fontSize="5.6" fontFamily="ui-monospace, monospace" fill="#fff" fillOpacity="0.9" letterSpacing="0.4">
            {shotSize}
          </text>
        </g>
      ) : null}
    </svg>
  );
}

function Subject({ size, cx, fill, rim }: { size: ShotSpec["shotSize"]; cx: number; fill: string; rim: boolean }) {
  const stroke = rim ? { stroke: "#fff", strokeOpacity: 0.7, strokeWidth: 0.8 } : {};
  const person = (r: number, hy: number, bodyH: number, shoulder: number) => (
    <g {...stroke}>
      <circle cx={cx} cy={hy} r={r} fill={fill} />
      <path
        d={`M ${cx - shoulder} ${hy + r * 1.25 + bodyH} L ${cx - shoulder} ${hy + r * 2.1} Q ${cx - shoulder} ${hy + r * 1.25} ${cx - shoulder * 0.45} ${hy + r * 1.2} L ${cx + shoulder * 0.45} ${hy + r * 1.2} Q ${cx + shoulder} ${hy + r * 1.25} ${cx + shoulder} ${hy + r * 2.1} L ${cx + shoulder} ${hy + r * 1.25 + bodyH} Z`}
        fill={fill}
      />
    </g>
  );

  switch (size) {
    case "ECU":
      return (
        <g {...stroke}>
          <ellipse cx={cx} cy="80" rx="70" ry="88" fill={fill} fillOpacity="0.5" />
          <path d={`M ${cx - 32} 74 Q ${cx - 21} 64 ${cx - 10} 74 Q ${cx - 21} 82 ${cx - 32} 74 Z`} fill="#0a0a0a" />
          <path d={`M ${cx + 10} 74 Q ${cx + 21} 64 ${cx + 32} 74 Q ${cx + 21} 82 ${cx + 10} 74 Z`} fill="#0a0a0a" />
          <circle cx={cx - 21} cy="73.5" r="3" fill="#fff" fillOpacity="0.8" />
          <circle cx={cx + 21} cy="73.5" r="3" fill="#fff" fillOpacity="0.8" />
        </g>
      );
    case "CU":
      return person(27, 66, 80, 46);
    case "MCU":
      return person(15, 56, 80, 30);
    case "MS":
      return person(10.5, 50, 90, 21);
    case "MWS":
      return person(7, 56, 80, 14);
    case "WS":
      return (
        <g>
          {person(4.2, 92, 40, 8)}
          <rect x={cx - 6} y="132" width="12" height="2" fill="#fff" fillOpacity="0.15" />
        </g>
      );
    case "EWS":
      return person(1.6, 116, 14, 3);
    case "OTS": {
      const fg = cx >= 45 ? 6 : 84;
      return (
        <g>
          {person(9, 58, 70, 18)}
          <ellipse cx={fg} cy="150" rx="34" ry="46" fill="#000" stroke="#fff" strokeOpacity="0.12" strokeWidth="0.5" />
          <circle cx={fg} cy="92" r="18" fill="#000" stroke="#fff" strokeOpacity="0.12" strokeWidth="0.5" />
        </g>
      );
    }
    case "POV":
      return (
        <g>
          <rect x={cx - 14} y="62" width="28" height="40" rx="3" fill={fill} />
          <path d="M 8 165 L 26 118 Q 30 110 38 112 L 40 124 L 22 168 Z" fill="#fff" fillOpacity="0.28" />
          <path d="M 82 165 L 64 118 Q 60 110 52 112 L 50 124 L 68 168 Z" fill="#fff" fillOpacity="0.28" />
        </g>
      );
    case "INSERT":
    default:
      return (
        <g {...stroke}>
          <rect x={cx - 20} y="58" width="40" height="40" rx="5" fill={fill} />
          <path d={`M ${cx + 34} 140 Q ${cx + 18} 108 ${cx + 10} 96 Q ${cx + 6} 90 ${cx + 12} 88 Q ${cx + 22} 94 ${cx + 40} 118 Z`} fill="#fff" fillOpacity="0.22" />
        </g>
      );
  }
}

function movementGlyph(movement: string) {
  const m = movement.toLowerCase();
  if (/rack/.test(m)) {
    return (
      <g>
        <circle cx="80" cy="12" r="4.5" />
        <circle cx="80" cy="12" r="1.6" />
      </g>
    );
  }
  if (/pull[- ]?(out|back)|dolly out|zoom out/.test(m)) {
    return (
      <g>
        <path d="M 30 70 L 20 60 M 20 60 L 20 65 M 20 60 L 25 60" />
        <path d="M 60 70 L 70 60 M 70 60 L 70 65 M 70 60 L 65 60" />
        <path d="M 30 100 L 20 110 M 20 110 L 20 105 M 20 110 L 25 110" />
        <path d="M 60 100 L 70 110 M 70 110 L 70 105 M 70 110 L 65 110" />
      </g>
    );
  }
  if (/push|dolly in|creep|zoom in|punch/.test(m)) {
    return (
      <g>
        <path d="M 14 46 L 24 56 M 24 56 L 24 51 M 24 56 L 19 56" />
        <path d="M 76 46 L 66 56 M 66 56 L 66 51 M 66 56 L 71 56" />
        <path d="M 14 124 L 24 114 M 24 114 L 24 119 M 24 114 L 19 114" />
        <path d="M 76 124 L 66 114 M 66 114 L 66 119 M 66 114 L 71 114" />
      </g>
    );
  }
  if (/orbit|arc/.test(m)) {
    return (
      <g>
        <path d="M 22 140 Q 45 154 68 140" />
        <path d="M 68 140 L 62 139 M 68 140 L 66 134" />
      </g>
    );
  }
  if (/tilt|descend|rise|crane/.test(m)) {
    return (
      <g>
        <path d="M 82 60 L 82 100" />
        <path d="M 82 60 L 79 65 M 82 60 L 85 65" />
      </g>
    );
  }
  if (/pan|slide|track|follow|whip|truck/.test(m)) {
    return (
      <g>
        <path d="M 25 150 L 65 150" />
        <path d="M 65 150 L 60 147 M 65 150 L 60 153" />
      </g>
    );
  }
  if (/handheld/.test(m)) {
    return <path d="M 25 150 q 5 -4 10 0 t 10 0 t 10 0 t 10 0" />;
  }
  return null;
}
