import type { CollectionStats } from '../lib/manabox'
import { formatMoney } from '../lib/format'


export function Stats({ stats }: { stats: CollectionStats }) {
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
      <div className="stat">
        <span className="stat-value">{formatMoney(stats.purchaseValue, stats.currency)}</span>
        <span className="stat-label">valor según ManaBox</span>
      </div>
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
