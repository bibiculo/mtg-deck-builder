import { useEffect, useMemo, useState } from 'react'
import { useApp } from '../lib/app-data'
import { currentPrice, topMovers, valueByBinder, type GroupValue, type Mover } from '../lib/collection'
import { isBuilt } from '../lib/allocation'
import { formatMoney } from '../lib/format'
import { loadPriceSnapshot, type PriceSnapshot } from '../lib/storage'

function Movers({ title, list }: { title: string; list: Mover[] }) {
  return (
    <div>
      <h4>{title}</h4>
      {list.length === 0 ? (
        <p className="muted small">Ninguna.</p>
      ) : (
        <ol className="movers">
          {list.map((m, i) => (
            <li key={i}>
              <span>
                {m.entry.name} <span className="muted small">{m.entry.setCode.toUpperCase()}{m.entry.finish !== 'normal' && ` ${m.entry.finish}`}</span>
              </span>
              <span className="num">
                {formatMoney(m.from)} → {formatMoney(m.to)} <span className={`change ${m.diff > 0 ? 'up' : 'down'}`}>{m.diff > 0 ? '+' : ''}{formatMoney(m.diff)}</span>
              </span>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}

function Groups({ title, list }: { title: string; list: (GroupValue & { href?: string })[] }) {
  const max = Math.max(...list.map((g) => g.current), 0.01)
  return (
    <div>
      <h4>{title}</h4>
      <ul className="value-bars">
        {list.map((g) => (
          <li key={g.href ?? g.name}>
            <span>
              {g.href ? <a href={g.href}>{g.name}</a> : g.name} <span className="muted small">{g.copies.toLocaleString('es-ES')} copias</span>
            </span>
            <span className="num">{formatMoney(g.current)}</span>
            <span className="bar" aria-hidden="true"><span style={{ width: `${(g.current / max) * 100}%` }} /></span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Valor por carpeta y por mazo, y las cartas que más han subido y bajado. */
export function ValuePanel() {
  const { entries, cards, decks, alloc, pricesAt } = useApp()
  const [snap, setSnap] = useState<PriceSnapshot | null>(null)
  const [since, setSince] = useState<'paid' | 'last'>('paid')
  useEffect(() => {
    loadPriceSnapshot().then(setSnap).catch(() => undefined)
  }, [pricesAt, cards])

  const byBinder = useMemo(() => valueByBinder(entries, cards), [entries, cards])
  const byDeck = useMemo(() => {
    const m = new Map<string, GroupValue & { href: string }>()
    for (const d of decks.filter(isBuilt)) m.set(d.id, { name: d.name, href: `#/mazo/${d.id}`, copies: 0, current: 0, change: 0, changeBase: 0 })
    for (const e of entries)
      for (const u of alloc.byEntry.get(e.uid ?? '') ?? []) {
        const g = m.get(u.deckId)
        if (!g) continue
        g.copies += u.qty
        g.current += (currentPrice(e, cards.get(e.scryfallId)) ?? 0) * u.qty
      }
    return [...m.values()].sort((a, b) => b.current - a.current)
  }, [decks, entries, alloc, cards])
  const movers = useMemo(
    () =>
      topMovers(entries, cards, (e) => {
        if (since === 'paid') return e.purchasePrice
        const p = snap?.prices[e.scryfallId]
        return p ? (e.finish === 'normal' ? (p[0] ?? p[1]) : (p[1] ?? p[0])) : null
      }),
    [entries, cards, since, snap],
  )

  return (
    <details className="panel value-panel">
      <summary>Valor por carpeta y mazo, subidas y bajadas</summary>
      <p className="muted small">Precios de Cardmarket en euros, a través de Scryfall{pricesAt && `, del ${pricesAt}`}. Son orientativos: no tienen en cuenta el estado ni el idioma.</p>
      <div className="two-cols">
        <Groups title="Por carpeta" list={byBinder} />
        {byDeck.length > 0 ? (
          <Groups title="Por mazo montado (solo lo que ya tienes)" list={byDeck} />
        ) : (
          <div>
            <h4>Por mazo</h4>
            <p className="muted small">Guarda un mazo y verás aquí cuánto valen sus cartas.</p>
          </div>
        )}
      </div>
      <div className="actions">
        <label>
          Comparar con{' '}
          <select value={since} onChange={(e) => setSince(e.target.value as typeof since)}>
            <option value="paid">lo que pagaste</option>
            <option value="last" disabled={!snap}>{snap?.date ? `la actualización anterior (${snap.date})` : 'la actualización anterior'}</option>
          </select>
        </label>
      </div>
      <div className="two-cols">
        <Movers title="Las que más han subido" list={movers.up} />
        <Movers title="Las que más han bajado" list={movers.down} />
      </div>
    </details>
  )
}

