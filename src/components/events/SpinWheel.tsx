import { useId } from 'react';
import { displaySpinSegmentLabel, type SpinSegment } from '@/lib/rewardsStore';

interface Props {
  segments: SpinSegment[];
  angle: number;
  spinning: boolean;
  size?: number;
  durationMs?: number;
}

/** Realistic casino-style prize wheel: metal rim, running bulbs, glossy sheen, weighted hub. */
export default function SpinWheel({ segments, angle, spinning, size = 280, durationMs = 5200 }: Props) {
  const uid = useId().replace(/[:]/g, '');
  const count = Math.max(segments.length, 1);
  const segDeg = 360 / count;
  const toRad = (d: number) => ((d - 90) * Math.PI) / 180;
  const bulbs = Array.from({ length: Math.max(count * 2, 12) });

  return (
    <div className="relative mx-auto select-none" style={{ width: size, height: size }}>
      {/* Pointer */}
      <div className="absolute left-1/2 -translate-x-1/2 -top-1 z-20">
        <svg width="34" height="42" viewBox="0 0 34 42">
          <defs>
            <linearGradient id={`ptr${uid}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#fef3c7" />
              <stop offset="45%" stopColor="#f59e0b" />
              <stop offset="100%" stopColor="#b45309" />
            </linearGradient>
          </defs>
          <path d="M17 40 L3 10 A15 15 0 0 1 31 10 Z" fill={`url(#ptr${uid})`} stroke="#78350f" strokeWidth="1.5" strokeLinejoin="round" />
          <circle cx="17" cy="12" r="4" fill="#fffbeb" stroke="#92400e" strokeWidth="1" />
        </svg>
      </div>

      {/* Outer rim with bulbs */}
      <div
        className="absolute inset-0 rounded-full"
        style={{
          background: 'conic-gradient(from 0deg, #4b5563, #e5e7eb, #6b7280, #f3f4f6, #4b5563)',
          boxShadow: '0 18px 40px -12px rgba(0,0,0,.55), inset 0 0 0 2px rgba(255,255,255,.35)',
        }}
      >
        {bulbs.map((_, i) => {
          const a = (360 / bulbs.length) * i;
          return (
            <span
              key={i}
              className="absolute rounded-full"
              style={{
                width: 7,
                height: 7,
                left: '50%',
                top: '50%',
                transform: `rotate(${a}deg) translateY(-${size / 2 - 10}px)`,
                transformOrigin: '0 0',
                marginLeft: -3.5,
                marginTop: -3.5,
                background: 'radial-gradient(circle at 30% 30%, #fffbe6, #fbbf24)',
                boxShadow: '0 0 6px 2px rgba(251,191,36,.8)',
                animation: spinning ? `wheelBulb 700ms ${i * 60}ms infinite` : undefined,
              }}
            />
          );
        })}
      </div>

      {/* Wheel face */}
      <div className="absolute rounded-full overflow-hidden" style={{ inset: 16 }}>
        <svg
          viewBox="0 0 100 100"
          className="w-full h-full"
          style={{
            transform: `rotate(${angle}deg)`,
            transition: `transform ${spinning ? durationMs : 0}ms cubic-bezier(.13,.86,.16,1)`,
          }}
        >
          <defs>
            <radialGradient id={`gloss${uid}`} cx="35%" cy="25%" r="75%">
              <stop offset="0%" stopColor="#fff" stopOpacity=".45" />
              <stop offset="55%" stopColor="#fff" stopOpacity=".05" />
              <stop offset="100%" stopColor="#000" stopOpacity=".28" />
            </radialGradient>
            <radialGradient id={`hub${uid}`} cx="35%" cy="30%" r="70%">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="55%" stopColor="#e5e7eb" />
              <stop offset="100%" stopColor="#9ca3af" />
            </radialGradient>
          </defs>

          {segments.map((seg, i) => {
            const start = i * segDeg;
            const end = start + segDeg;
            const x1 = 50 + 50 * Math.cos(toRad(start));
            const y1 = 50 + 50 * Math.sin(toRad(start));
            const x2 = 50 + 50 * Math.cos(toRad(end));
            const y2 = 50 + 50 * Math.sin(toRad(end));
            const large = segDeg > 180 ? 1 : 0;
            const mid = start + segDeg / 2;
            const tx = 50 + 31 * Math.cos(toRad(mid));
            const ty = 50 + 31 * Math.sin(toRad(mid));
            return (
              <g key={i}>
                <path
                  d={`M50,50 L${x1},${y1} A50,50 0 ${large} 1 ${x2},${y2} Z`}
                  fill={seg.color}
                  stroke="rgba(255,255,255,.9)"
                  strokeWidth={0.7}
                />
                <text
                  x={tx}
                  y={ty}
                  fill="#fff"
                  fontSize={4.4}
                  fontWeight={800}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  transform={`rotate(${mid}, ${tx}, ${ty})`}
                  style={{ paintOrder: 'stroke', stroke: 'rgba(0,0,0,.35)', strokeWidth: 0.8 }}
                >
                  {displaySpinSegmentLabel(seg)}
                </text>
              </g>
            );
          })}

          <circle cx="50" cy="50" r="50" fill={`url(#gloss${uid})`} pointerEvents="none" />
          <circle cx="50" cy="50" r="11" fill={`url(#hub${uid})`} stroke="rgba(0,0,0,.35)" strokeWidth="0.8" />
          <circle cx="50" cy="50" r="3.2" fill="#374151" />
        </svg>
      </div>
    </div>
  );
}