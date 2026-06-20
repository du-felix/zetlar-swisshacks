import { useId } from "react";
import { cn } from "@/lib/utils";
import type { CycleStage, StageKey } from "../lib/cycle";

interface FlywheelProps {
  stages: CycleStage[];
  activeKey: StageKey | null;
  onSelect: (key: StageKey) => void;
  centerTop: string;     // e.g. "♻ 6.1× / yr"
  centerBottom: string;  // e.g. "$1.25M recycled"
}

const CX = 200;
const CY = 200;
const R = 142;

function nodePos(i: number, total: number) {
  // Start at top (-90°) and go clockwise.
  const a = -Math.PI / 2 + (i / total) * 2 * Math.PI;
  return { x: CX + R * Math.cos(a), y: CY + R * Math.sin(a) };
}

// SVG arc command tracing the (short, clockwise) ring segment from one node to the next.
function arcPath(from: number, to: number, total: number) {
  const a = nodePos(from, total);
  const b = nodePos(to, total);
  return `M ${a.x.toFixed(2)} ${a.y.toFixed(2)} A ${R} ${R} 0 0 1 ${b.x.toFixed(2)} ${b.y.toFixed(2)}`;
}

export function Flywheel({ stages, activeKey, onSelect, centerTop, centerBottom }: FlywheelProps) {
  const total = stages.length;
  const gid = useId();
  const activeIdx = activeKey ? stages.findIndex((s) => s.key === activeKey) : -1;

  return (
    <svg viewBox="0 0 400 400" className="mx-auto w-full max-w-[460px]" role="img" aria-label="Capital cycle">
      <defs>
        <radialGradient id={`${gid}-center`} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="var(--color-z-mint)" stopOpacity="0.18" />
          <stop offset="100%" stopColor="var(--color-z-mint)" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* The ring track — always flowing via the z-flow keyframe (animated dashes). */}
      <circle cx={CX} cy={CY} r={R} fill="none" stroke="var(--color-z-line)" strokeWidth={2} />
      <circle
        cx={CX} cy={CY} r={R} fill="none"
        stroke="var(--color-z-blue)" strokeWidth={2.5}
        strokeLinecap="round" strokeDasharray="2 14" className="z-flow"
        style={{ opacity: 0.65 }}
      />

      {/* Center aura + recycling readout */}
      <circle cx={CX} cy={CY} r={92} fill={`url(#${gid}-center)`} />
      <text x={CX} y={CY - 6} textAnchor="middle" className="fill-[var(--color-z-ink)]"
        style={{ fontSize: 19, fontWeight: 700 }}>{centerTop}</text>
      <text x={CX} y={CY + 16} textAnchor="middle" className="fill-[var(--color-z-muted)]"
        style={{ fontSize: 12.5 }}>{centerBottom}</text>

      {/* Traveling money token — glides along the ring into the active stage during Play.
          Keyed by activeKey so the <animateMotion> remounts and replays on each step. */}
      {activeIdx > 0 && (
        <g key={`token-${activeKey}`}>
          <animateMotion dur="0.6s" fill="freeze" path={arcPath(activeIdx - 1, activeIdx, total)} />
          <circle r={11} fill="var(--color-z-mint)" opacity={0.18} />
          <circle r={5.5} fill="var(--color-z-mint)" stroke="var(--color-z-surface)" strokeWidth={1.5} />
        </g>
      )}

      {/* Nodes */}
      {stages.map((s, i) => {
        const { x, y } = nodePos(i, total);
        const isActive = s.key === activeKey;
        const reached = s.active;
        const fill = isActive ? "var(--color-z-mint)" : reached ? "var(--color-z-surface)" : "var(--color-z-base)";
        const ring = isActive ? "var(--color-z-mint)" : reached ? "var(--color-z-blue)" : "var(--color-z-line)";
        const labelColor = reached ? "var(--color-z-ink)" : "var(--color-z-muted)";
        // Push the label outward so it doesn't overlap the bubble.
        const lx = CX + (R + 30) * Math.cos(-Math.PI / 2 + (i / total) * 2 * Math.PI);
        const ly = CY + (R + 30) * Math.sin(-Math.PI / 2 + (i / total) * 2 * Math.PI);
        return (
          <g key={s.key} className="cursor-pointer" onClick={() => onSelect(s.key)}>
            <circle cx={x} cy={y} r={isActive ? 16 : 12} fill={fill} stroke={ring} strokeWidth={2.5}
              className={cn(isActive && "z-pop")} />
            <text x={x} y={y + 4} textAnchor="middle" style={{ fontSize: 11, fontWeight: 700 }}
              fill={isActive ? "var(--color-z-surface)" : ring}>{i + 1}</text>
            <text x={lx} y={ly} textAnchor="middle" style={{ fontSize: 11, fontWeight: 600 }} fill={labelColor}>
              {s.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
