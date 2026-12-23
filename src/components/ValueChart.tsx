import { useState } from 'react'
import type { ValuePoint } from '../lib/history'
import { formatMoney } from '../lib/format'

const W = 640
const H = 220
const PAD = { l: 64, r: 110, t: 16, b: 28 }

const fmtDate = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })

/** Gráfica del valor de la colección (con precios de cada día) frente a lo que pagaste. */
export function ValueChart({ history }: { history: ValuePoint[] }) {
  const [hover, setHover] = useState<number | null>(null)
  if (history.length === 0) return null
  const xs = history.map((h) => new Date(h.date + 'T12:00:00').getTime())
  const x0 = Math.min(...xs)
  const x1 = Math.max(...xs)
  const vals = history.flatMap((h) => [h.current, h.paid])
  let lo = Math.min(...vals)
  let hi = Math.max(...vals)
  const span = hi - lo || hi * 0.1 || 1
  lo = Math.max(0, lo - span * 0.15)
  hi = hi + span * 0.15
  const x = (t: number) => (x1 === x0 ? PAD.l + (W - PAD.l - PAD.r) / 2 : PAD.l + ((t - x0) / (x1 - x0)) * (W - PAD.l - PAD.r))
  const y = (v: number) => PAD.t + (1 - (v - lo) / (hi - lo)) * (H - PAD.t - PAD.b)
  const line = (k: 'current' | 'paid') => history.map((h, i) => `${i ? 'L' : 'M'}${x(xs[i]).toFixed(1)},${y(h[k]).toFixed(1)}`).join(' ')
  const ticks = [lo, (lo + hi) / 2, hi]
  const last = history[history.length - 1]
  const h = hover != null ? history[hover] : null

  return (
    <div className="value-chart">
      <h2 className="sub">Valor de tu colección por días</h2>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label="Valor de la colección en cada actualización de precios"
        onMouseLeave={() => setHover(null)}
        onMouseMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect()
          const mx = ((e.clientX - r.left) / r.width) * W
          let best = 0
          for (let i = 1; i < xs.length; i++) if (Math.abs(x(xs[i]) - mx) < Math.abs(x(xs[best]) - mx)) best = i
          setHover(best)
        }}
      >
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD.l} x2={W - PAD.r} y1={y(t)} y2={y(t)} className="grid-line" />
            <text x={PAD.l - 8} y={y(t) + 4} textAnchor="end" className="axis">
              {formatMoney(t).replace(/,\d\d\s/, ' ')}
            </text>
          </g>
        ))}
        <text x={x(xs[0])} y={H - 8} textAnchor={history.length > 1 ? 'start' : 'middle'} className="axis">
          {fmtDate(history[0].date)}
        </text>
        {history.length > 1 && (
          <text x={x(x1)} y={H - 8} textAnchor="end" className="axis">
            {fmtDate(last.date)}
          </text>
        )}
        <path d={line('paid')} className="paid-line" />
        <path d={line('current')} className="value-line" />
        {history.map((p, i) => (
          <circle key={p.date} cx={x(xs[i])} cy={y(p.current)} r={hover === i ? 5.5 : 4} className="value-dot" />
        ))}
        <text x={x(x1) + 10} y={y(last.current) + 4} className="label">
          Valor hoy
        </text>
        <text x={x(x1) + 10} y={y(last.paid) + (Math.abs(y(last.paid) - y(last.current)) < 14 ? 18 : 4)} className="label muted-label">
          Lo que pagaste
        </text>
        {h && hover != null && <line x1={x(xs[hover])} x2={x(xs[hover])} y1={PAD.t} y2={H - PAD.b} className="crosshair" />}
      </svg>
      {h ? (
        <p className="chart-tip">
          <strong>{fmtDate(h.date)}</strong> · valor {formatMoney(h.current)} · pagaste {formatMoney(h.paid)}
        </p>
      ) : (
        <p className="chart-tip muted">
          {history.length === 1
            ? 'Cada vez que pulses «Actualizar precios» (un día distinto) se añadirá un punto y verás cómo cambia.'
            : 'Pasa el ratón (o el dedo) por la gráfica para ver cada día.'}
        </p>
      )}
    </div>
  )
}
