import { useMemo, useState } from 'react'
import type { CardData, CollectionEntry, OwnedCard } from '../lib/types'
import { formatMoney } from '../lib/format'
import { currentPrice } from '../lib/manabox'

const COLORS = [
  { key: 'W', label: 'Blanco' },
  { key: 'U', label: 'Azul' },
  { key: 'B', label: 'Negro' },
  { key: 'R', label: 'Rojo' },
  { key: 'G', label: 'Verde' },
] as const

const RARITY_LABEL: Record<string, string> = {
  common: 'Común',
  uncommon: 'Infrecuente',
  rare: 'Rara',
  mythic: 'Mítica',
  special: 'Especial',
  bonus: 'Bonus',
}

const PAGE_SIZE = 60

type SortKey = 'name' | 'quantity' | 'price' | 'value' | 'gain' | 'gainPct' | 'loss' | 'edhrec'

interface Row {
  c: OwnedCard
  entries: CollectionEntry[]
  quantity: number
  /** Precio de compra medio por copia (ManaBox). */
  paidUnit: number | null
  /** Precio actual medio por copia (Scryfall, según foil/normal). */
  nowUnit: number | null
  /** Valor actual de todas las copias. */
  nowTotal: number
  /** Subida/bajada total respecto a lo pagado (solo copias con ambos precios). */
  change: number
  changeBase: number
}

function toRow(c: OwnedCard, entries: CollectionEntry[], prices: Map<string, CardData>): Row {
  let qty = 0, paid = 0, paidQty = 0, now = 0, nowQty = 0, change = 0, changeBase = 0
  for (const e of entries) {
    qty += e.quantity
    if (e.purchasePrice != null) {
      paid += e.purchasePrice * e.quantity
      paidQty += e.quantity
    }
    const p = currentPrice(e, prices.get(e.scryfallId))
    if (p != null) {
      now += p * e.quantity
      nowQty += e.quantity
      if (e.purchasePrice != null) {
        change += (p - e.purchasePrice) * e.quantity
        changeBase += e.purchasePrice * e.quantity
      }
    }
  }
  return {
    c,
    entries,
    quantity: qty,
    paidUnit: paidQty ? paid / paidQty : null,
    nowUnit: nowQty ? now / nowQty : null,
    nowTotal: now,
    change,
    changeBase,
  }
}

function ChangeCell({ change, base, currency }: { change: number; base: number; currency: string }) {
  if (!base) return <span className="muted">—</span>
  const pct = (change / base) * 100
  const cls = change > 0.005 ? 'up' : change < -0.005 ? 'down' : ''
  return (
    <span className={`change ${cls}`} title={`${pct > 0 ? '+' : ''}${pct.toFixed(1)} % respecto a lo que pagaste`}>
      {change > 0.005 ? '▲ +' : change < -0.005 ? '▼ ' : ''}
      {formatMoney(change, currency)}
    </span>
  )
}

interface Props {
  cards: OwnedCard[]
  prices: Map<string, CardData>
  binders: string[]
  enriched: boolean
  currency: string
}

export function CollectionView({ cards, prices, binders, enriched, currency }: Props) {
  const [query, setQuery] = useState('')
  const [set, setSet] = useState('')
  const [binder, setBinder] = useState('')
  const [rarity, setRarity] = useState('')
  const [foilOnly, setFoilOnly] = useState(false)
  const [colors, setColors] = useState<string[]>([])
  const [commandersOnly, setCommandersOnly] = useState(false)
  const [sort, setSort] = useState<SortKey>('name')
  const [view, setView] = useState<'list' | 'grid'>('list')
  const [page, setPage] = useState(0)

  const sets = useMemo(() => {
    const m = new Map<string, { code: string; name: string; qty: number }>()
    for (const c of cards)
      for (const e of c.entries) {
        const s = m.get(e.setCode) ?? { code: e.setCode, name: e.setName || e.setCode.toUpperCase(), qty: 0 }
        s.qty += e.quantity
        m.set(e.setCode, s)
      }
    return [...m.values()].sort((a, b) => a.name.localeCompare(b.name, 'es'))
  }, [cards])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = cards.filter((c) => {
      if (set && !c.entries.some((e) => e.setCode === set)) return false
      if (q && !c.name.toLowerCase().includes(q) && !c.card?.typeLine.toLowerCase().includes(q)) return false
      if (binder && !c.binders.includes(binder)) return false
      if (rarity && c.rarity !== rarity) return false
      if (foilOnly && !c.entries.some((e) => e.finish !== 'normal')) return false
      if (commandersOnly && !c.card?.canBeCommander) return false
      if (colors.length > 0) {
        // "Cabe en estos colores": la identidad de color de la carta está dentro de la selección.
        if (!c.card) return false
        if (!c.card.colorIdentity.every((ci) => colors.includes(ci))) return false
      }
      return true
    })
    // Con una edición elegida, cantidades y precios cuentan solo las copias de esa edición.
    const sorted = list.map((c) => toRow(c, set ? c.entries.filter((e) => e.setCode === set) : c.entries, prices))
    const pct = (r: Row) => (r.changeBase ? r.change / r.changeBase : -Infinity)
    if (sort === 'quantity') sorted.sort((a, b) => b.quantity - a.quantity || a.c.name.localeCompare(b.c.name))
    if (sort === 'price') sorted.sort((a, b) => (b.paidUnit ?? 0) - (a.paidUnit ?? 0))
    if (sort === 'value') sorted.sort((a, b) => b.nowTotal - a.nowTotal)
    if (sort === 'gain') sorted.sort((a, b) => b.change - a.change)
    if (sort === 'gainPct') sorted.sort((a, b) => pct(b) - pct(a) || b.change - a.change)
    if (sort === 'loss') sorted.sort((a, b) => a.change - b.change)
    if (sort === 'edhrec')
      sorted.sort((a, b) => (a.c.card?.edhrecRank ?? Infinity) - (b.c.card?.edhrecRank ?? Infinity))
    return sorted
  }, [cards, prices, set, query, binder, rarity, foilOnly, colors, commandersOnly, sort])

  const totals = useMemo(() => {
    let now = 0, change = 0, base = 0, qty = 0
    for (const r of filtered) {
      now += r.nowTotal
      change += r.change
      base += r.changeBase
      qty += r.quantity
    }
    return { now, change, base, qty }
  }, [filtered])
  const hasPrices = enriched && totals.now > 0

  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const current = Math.min(page, pages - 1)
  const visible = filtered.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE)
  const reset = <T,>(set: (v: T) => void) => (v: T) => {
    set(v)
    setPage(0)
  }

  return (
    <section>
      <div className="filters">
        <input
          type="search"
          placeholder="Buscar por nombre o tipo…"
          value={query}
          onChange={(e) => reset(setQuery)(e.target.value)}
        />
        <select value={binder} onChange={(e) => reset(setBinder)(e.target.value)}>
          <option value="">Todas las carpetas</option>
          {binders.map((b) => (
            <option key={b} value={b}>
              {b.trim()}
            </option>
          ))}
        </select>
        <select value={set} onChange={(e) => reset(setSet)(e.target.value)} className="set-select">
          <option value="">Todas las ediciones ({sets.length})</option>
          {sets.map((s) => (
            <option key={s.code} value={s.code}>
              {s.name} ({s.code.toUpperCase()}) · {s.qty}
            </option>
          ))}
        </select>
        <select value={rarity} onChange={(e) => reset(setRarity)(e.target.value)}>
          <option value="">Todas las rarezas</option>
          {Object.entries(RARITY_LABEL).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
          <option value="name">Ordenar: nombre</option>
          <option value="quantity">Ordenar: copias</option>
          <option value="value" disabled={!enriched}>Ordenar: valor actual</option>
          <option value="gain" disabled={!enriched}>Ordenar: lo que más ha subido (€)</option>
          <option value="gainPct" disabled={!enriched}>Ordenar: lo que más ha subido (%)</option>
          <option value="loss" disabled={!enriched}>Ordenar: lo que más ha bajado</option>
          <option value="price">Ordenar: precio de compra</option>
          <option value="edhrec" disabled={!enriched}>
            Ordenar: popularidad EDHREC
          </option>
        </select>
        <label className="check">
          <input type="checkbox" checked={foilOnly} onChange={(e) => reset(setFoilOnly)(e.target.checked)} />
          Solo foil
        </label>
        <div className={`colors${enriched ? '' : ' disabled'}`} title={enriched ? 'Cartas que caben en esta identidad de color' : 'Descarga los datos de Scryfall para filtrar por color'}>
          {COLORS.map((c) => (
            <button
              key={c.key}
              disabled={!enriched}
              className={`pip pip-${c.key}${colors.includes(c.key) ? ' on' : ''}`}
              onClick={() =>
                reset(setColors)(colors.includes(c.key) ? colors.filter((x) => x !== c.key) : [...colors, c.key])
              }
              aria-label={c.label}
            >
              {c.key}
            </button>
          ))}
        </div>
        <label className={`check${enriched ? '' : ' disabled'}`}>
          <input
            type="checkbox"
            disabled={!enriched}
            checked={commandersOnly}
            onChange={(e) => reset(setCommandersOnly)(e.target.checked)}
          />
          Solo posibles comandantes
        </label>
        <div className="view-toggle">
          <button className={view === 'list' ? 'on' : ''} onClick={() => setView('list')}>
            Lista
          </button>
          <button className={view === 'grid' ? 'on' : ''} onClick={() => setView('grid')} disabled={!enriched}>
            Imágenes
          </button>
        </div>
      </div>

      <p className="muted">
        {filtered.length.toLocaleString('es-ES')} cartas distintas
        {filtered.length !== cards.length && ` (de ${cards.length.toLocaleString('es-ES')})`}
        {hasPrices && filtered.length !== cards.length && (
          <>
            {' · '}
            {totals.qty.toLocaleString('es-ES')} copias que valen {formatMoney(totals.now, currency)} hoy{' '}
            <ChangeCell change={totals.change} base={totals.base} currency={currency} />
          </>
        )}
      </p>

      {view === 'grid' && enriched ? (
        <div className="grid">
          {visible.map(({ c, quantity }) => (
            <a key={c.name} className="grid-card" href={c.card?.scryfallUri} target="_blank" rel="noreferrer">
              {c.card?.imageNormal ? <img src={c.card.imageNormal} alt={c.name} loading="lazy" /> : <div className="noimg">{c.name}</div>}
              {quantity > 1 && <span className="qty-badge">×{quantity}</span>}
            </a>
          ))}
        </div>
      ) : (
        <table className="cards">
          <thead>
            <tr>
              <th>Cant.</th>
              <th>Nombre</th>
              <th>Tipo</th>
              <th>Rareza</th>
              <th>Ediciones</th>
              <th>Carpetas</th>
              <th className="num" title="Precio de compra por copia registrado en ManaBox">Compra</th>
              {hasPrices && <th className="num" title="Precio por copia hoy en Scryfall (Cardmarket), según sea foil o normal">Hoy</th>}
              {hasPrices && <th className="num" title="Cuánto ha subido o bajado el total de tus copias desde que las metiste">Subida</th>}
            </tr>
          </thead>
          <tbody>
            {visible.map(({ c, entries, quantity, paidUnit, nowUnit, change, changeBase }) => (
              <tr key={c.name}>
                <td className="num">{quantity}</td>
                <td>
                  <span className="card-name">
                    {c.card?.imageSmall && <img className="thumb" src={c.card.imageSmall} alt="" loading="lazy" />}
                    {c.card?.scryfallUri ? (
                      <a href={c.card.scryfallUri} target="_blank" rel="noreferrer">
                        {c.name}
                      </a>
                    ) : (
                      c.name
                    )}
                    {entries.some((e) => e.finish !== 'normal') && <span className="tag">foil</span>}
                    {c.card?.canBeCommander && <span className="tag tag-cmd">comandante</span>}
                  </span>
                </td>
                <td className="muted">{c.card?.typeLine ?? '—'}</td>
                <td>
                  <span className={`rarity rarity-${c.rarity}`}>{RARITY_LABEL[c.rarity] ?? c.rarity}</span>
                </td>
                <td className="muted" title={[...new Set(entries.map((e) => e.setName))].join(', ')}>
                  {[...new Set(entries.map((e) => e.setCode.toUpperCase()))].join(', ')}
                </td>
                <td className="muted">{c.binders.map((b) => b.trim()).join(', ')}</td>
                <td className="num">{paidUnit != null ? formatMoney(paidUnit, currency) : '—'}</td>
                {hasPrices && <td className="num">{nowUnit != null ? formatMoney(nowUnit, currency) : '—'}</td>}
                {hasPrices && (
                  <td className="num">
                    <ChangeCell change={change} base={changeBase} currency={currency} />
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {pages > 1 && (
        <div className="pager">
          <button disabled={current === 0} onClick={() => setPage(current - 1)}>
            ← Anterior
          </button>
          <span>
            Página {current + 1} de {pages}
          </span>
          <button disabled={current >= pages - 1} onClick={() => setPage(current + 1)}>
            Siguiente →
          </button>
        </div>
      )}
    </section>
  )
}
