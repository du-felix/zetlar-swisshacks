// Bespoke SVG data-viz — hand-built so nothing reads as a default chart library.
import type { ReactNode } from "react";

export function AreaSpark({
  values,
  color = "#16d9a6",
  height = 56,
  className,
}: {
  values: number[];
  color?: string;
  height?: number;
  className?: string;
}) {
  const w = 100;
  const max = Math.max(...values);
  const min = Math.min(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => {
    const x = (i / (values.length - 1)) * w;
    const y = height - 6 - ((v - min) / span) * (height - 14);
    return [x, y] as const;
  });
  const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  const area = `${line} L${w} ${height} L0 ${height} Z`;
  const id = `g${color.replace("#", "")}`;
  return (
    <svg viewBox={`0 0 ${w} ${height}`} preserveAspectRatio="none" className={className} style={{ width: "100%", height }}>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.32" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill={`url(#${id})`} />
      <path d={line} fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      <circle cx={pts[pts.length - 1][0]} cy={pts[pts.length - 1][1]} r="2.6" fill={color} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export function Donut({
  value,
  size = 120,
  stroke = 12,
  color = "#16d9a6",
  track = "rgba(40,64,106,0.5)",
  children,
}: {
  value: number; // 0..1
  size?: number;
  stroke?: number;
  color?: string;
  track?: string;
  children?: ReactNode;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative grid place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={track} strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - value)}
          style={{ transition: "stroke-dashoffset 900ms cubic-bezier(.2,.8,.2,1)" }}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">{children}</div>
    </div>
  );
}

export function LossCurve({
  points,
  className,
}: {
  points: { day: number; cumulative: number }[];
  className?: string;
}) {
  const w = 300;
  const h = 120;
  const maxDay = Math.max(...points.map((p) => p.day)) || 1;
  const pts = points.map((p) => [
    (p.day / maxDay) * w,
    h - 10 - p.cumulative * (h - 24),
  ] as const);
  const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  const area = `${line} L${w} ${h} L0 ${h} Z`;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className={className} style={{ width: "100%", height: h }}>
      <defs>
        <linearGradient id="loss" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ff7a59" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#ff7a59" stopOpacity="0" />
        </linearGradient>
      </defs>
      {[0.25, 0.5, 0.75].map((g) => (
        <line key={g} x1="0" x2={w} y1={h * g} y2={h * g} stroke="rgba(40,64,106,0.35)" strokeWidth="1" />
      ))}
      <path d={area} fill="url(#loss)" />
      <path d={line} fill="none" stroke="#ff7a59" strokeWidth="2" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/** The capital-recycling loop — deployed → repaid → redeployed, ~6×/yr. */
export function RecyclingLoop({ turns = 6.1, size = 188 }: { turns?: number; size?: number }) {
  const s = size;
  const cx = s / 2;
  const cy = s / 2;
  const r = s / 2 - 16;
  return (
    <svg width={s} height={s} viewBox={`0 0 ${s} ${s}`}>
      <defs>
        <linearGradient id="loopgrad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#16d9a6" />
          <stop offset="100%" stopColor="#3da8ff" />
        </linearGradient>
        <marker id="arrow" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M0 0 L10 5 L0 10 z" fill="#16d9a6" />
        </marker>
      </defs>
      <circle cx={cx} cy={cy} r={r} fill="none" stroke="rgba(40,64,106,0.5)" strokeWidth="2" />
      <circle
        cx={cx} cy={cy} r={r} fill="none" stroke="url(#loopgrad)" strokeWidth="3"
        strokeLinecap="round" className="z-flow" markerEnd="url(#arrow)"
        transform={`rotate(-90 ${cx} ${cy})`}
      />
      {[0, 120, 240].map((deg) => {
        const a = ((deg - 90) * Math.PI) / 180;
        return <circle key={deg} cx={cx + r * Math.cos(a)} cy={cy + r * Math.sin(a)} r="4.5" fill="#0a1528" stroke="#16d9a6" strokeWidth="2" />;
      })}
      <text x={cx} y={cy - 6} textAnchor="middle" className="fill-white font-mono" style={{ fontSize: 30, fontVariantNumeric: "tabular-nums" }}>
        {turns.toFixed(1)}×
      </text>
      <text x={cx} y={cy + 16} textAnchor="middle" className="fill-[#6e8098]" style={{ fontSize: 10, letterSpacing: 2, textTransform: "uppercase" }}>
        recycled / yr
      </text>
    </svg>
  );
}
