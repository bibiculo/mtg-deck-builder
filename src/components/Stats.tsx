import type { CollectionStats, ValueSummary } from '../lib/collection'
import { formatMoney } from '../lib/format'

export function Change({ value, base }: { value: number; base: number }) {
  if (!base) return null
  const pct = (value / base) * 100
  const cls = value > 0.005 ? 'up' : value < -0.005 ? 'down' : ''
  return (
    <span className={`change ${cls}`}>
      {value > 0 ? '▲ +' : value < 0 ? '▼ ' : ''}
      {formatMoney(value)} ({pct > 0 ? '+' : ''}
      {pct.toFixed(1)} %)
    </span>
  )
}

export function Stats({ stats, value, pricesAt, onRefresh, refreshing }: { stats: CollectionStats; value?: ValueSummary; pricesAt?: string; onRefresh?: () => void; refreshing?: boolean }) {
  const n = (v: number) => v.toLocaleString('es-ES')
  return (
    <div className="stats">
      <div className="stat">
        <span className="stat-value">{n(stats.totalCards)}</span>
        <span className="stat-label">cartas en total</span>
      </div>
      <div className="stat">
        <span className="stat-value">{n(stats.uniqueNames)}</span>
        <span className="stat-label">cartas distintas</span>
      </div>
      <div className="stat">
        <span className="stat-value">{n(stats.uniquePrintings)}</span>
        <span className="stat-label">impresiones distintas</span>
      </div>
      {value && value.current > 0 ? (
        <div className="stat value">
          <span className="stat-value">{formatMoney(value.current)}</span>
          <span className="stat-label">valor actual (Cardmarket vía Scryfall{pricesAt ? `, ${pricesAt}` : ''})</span>
          <Change value={value.change} base={value.changeBase} />
          <span className="stat-label">
            pagaste {formatMoney(value.paid)} por ellas
            {value.unpriced > 0 && ` · ${value.unpriced === 1 ? '1 copia' : `${value.unpriced} copias`} sin precio`}
          </span>
          {onRefresh && (
            <button className="small" onClick={onRefresh} disabled={refreshing}>
              {refreshing ? 'Actualizando…' : 'Actualizar precios'}
            </button>
          )}
        </div>
      ) : (
        <div className="stat">
          <span className="stat-value">{formatMoney(stats.purchaseValue, stats.currency)}</span>
          <span className="stat-label">precio de compra</span>
        </div>
      )}
      <div className="stat binders">
        {stats.byBinder.map((b) => (
          <span key={b.name} className="chip">
            {b.name.trim()} · {n(b.quantity)}
          </span>
        ))}
        <span className="stat-label">carpetas</span>
      </div>
    </div>
  )
}
