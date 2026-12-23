import { useMemo, useState } from 'react'
import { CardName, Spinner } from '../components/CardBits'
import { useApp } from '../lib/app-data'
import { isBuilt } from '../lib/allocation'
import { count, formatDate, formatMoney } from '../lib/format'
import { normName } from '../lib/names'
import { cheapestPrints } from '../lib/scryfall'
import { cardmarketSearch, shoppingList, toStoreText } from '../lib/shopping'
import { copyText } from '../lib/toast'
import { toNumber } from '../lib/importers'
import type { CardData } from '../lib/types'
import { useDeckCards } from '../lib/useDeckCards'
import { listWishes } from '../lib/wishlist'

/** Todo lo que falta para tus mazos y deseos, en una sola lista. */
export function ShoppingPage() {
  const { decks, entries, owned } = useApp()
  const [selected, setSelected] = useState<Set<string>>(() => {
    const built = decks.filter(isBuilt)
    return new Set((built.length ? built : decks).map((d) => d.id))
  })
  const [withWishes, setWithWishes] = useState(true)
  const [min, setMin] = useState('')
  const [max, setMax] = useState('')
  const [unlocks, setUnlocks] = useState(1)
  const [sort, setSort] = useState<'decks' | 'price' | 'name'>('decks')
  const [cheap, setCheap] = useState<Map<string, CardData> | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const wishes = useMemo(() => (withWishes ? listWishes() : []), [withWishes])

  const items = useMemo(() => shoppingList(decks, entries, wishes, selected), [decks, entries, wishes, selected])
  const names = useMemo(() => items.map((i) => i.name), [items])
  const data = useDeckCards(names, owned)

  const lo = toNumber(min), hi = toNumber(max)
  const rows = items
    .map((i) => {
      const card = cheap?.get(normName(i.name)) ?? data.get(i.name)
      const price = card?.priceEur ?? card?.priceEurFoil ?? null
      return { ...i, card, price }
    })
    .filter((r) => (lo == null || (r.price != null && r.price >= lo)) && (hi == null || (r.price != null && r.price <= hi)) && (unlocks <= 1 || r.decks.length >= unlocks))
    .sort((a, b) => (sort === 'name' ? a.name.localeCompare(b.name) : sort === 'price' ? (b.price ?? -1) - (a.price ?? -1) : b.decks.length - a.decks.length || (b.price ?? -1) - (a.price ?? -1)))
  const known = rows.filter((r) => r.card)
  const unknown = data.loading ? [] : rows.filter((r) => !r.card)
  const total = known.reduce((a, r) => a + (r.price ?? 0) * r.qty, 0)
  const unpriced = known.filter((r) => r.price == null).length
  const copies = known.reduce((a, r) => a + r.qty, 0)

  async function findCheapest() {
    setBusy(true)
    setError(null)
    try {
      setCheap(await cheapestPrints(items.map((i) => i.name)))
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section>
      <h1>Lista de compra</h1>
      <p className="muted">Lo que falta para tener montados a la vez los mazos que elijas, más tus deseos. Ya he descontado las copias que tienes y las que están en otro mazo.</p>
      {decks.length === 0 && items.length === 0 ? (
        <div className="empty-state">
          <p>Guarda un mazo o apunta algún deseo, y aquí saldrá qué comprar y cuánto cuesta.</p>
          <div className="actions">
            <a className="button primary" href="#/">Elegir un comandante</a>
            <a className="button" href="#/deseos">Apuntar deseos</a>
          </div>
        </div>
      ) : (
        <>
          <fieldset className="pick">
            <legend>Comprar para</legend>
            {decks.map((d) => (
              <label key={d.id} className="check">
                <input
                  type="checkbox"
                  checked={selected.has(d.id)}
                  onChange={(e) => {
                    const next = new Set(selected)
                    if (e.target.checked) next.add(d.id)
                    else next.delete(d.id)
                    setSelected(next)
                  }}
                />
                {d.name}
                {!isBuilt(d) && <span className="muted small">(idea)</span>}
              </label>
            ))}
            <label className="check">
              <input type="checkbox" checked={withWishes} onChange={(e) => setWithWishes(e.target.checked)} />
              Mis deseos
            </label>
          </fieldset>
          <div className="filters">
            <label>Solo de más de <input type="text" inputMode="decimal" className="short" value={min} onChange={(e) => setMin(e.target.value)} placeholder="0" /> €</label>
            <label>y de menos de <input type="text" inputMode="decimal" className="short" value={max} onChange={(e) => setMax(e.target.value)} placeholder="sin tope" /> €</label>
            <label>
              Que sirvan{' '}
              <select value={unlocks} onChange={(e) => setUnlocks(Number(e.target.value))}>
                <option value={1}>para lo que sea</option>
                {[2, 3, 4].map((n) => <option key={n} value={n} disabled={decks.length < n}>para {n} mazos o más</option>)}
              </select>
            </label>
            <label>
              Ordenar{' '}
              <select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
                <option value="decks">por mazos que ayuda</option>
                <option value="price">por precio</option>
                <option value="name">por nombre</option>
              </select>
            </label>
          </div>

          <div className="stats">
            <div className="stat">
              <span className="stat-value">{copies}</span>
              <span className="stat-label">{copies === 1 ? 'carta' : 'cartas'} por comprar</span>
            </div>
            <div className="stat">
              <span className="stat-value">{data.loading ? '…' : formatMoney(total)}</span>
              <span className="stat-label">
                Cardmarket vía Scryfall, {formatDate(Date.now())}
                {cheap ? ', edición más barata' : ''}
              </span>
              {(unpriced > 0 || unknown.length > 0) && (
                <span className="stat-label">
                  No incluye {[unpriced > 0 && `${unpriced} sin precio`, unknown.length > 0 && count(unknown.length, 'no reconocida', 'no reconocidas')].filter(Boolean).join(' ni ')}
                </span>
              )}
            </div>
          </div>
          {data.loading && <Spinner text="Buscando precios en Scryfall…" />}
          {(error || data.error) && (
            <div className="alert error" role="alert">
              <span>{error || data.error}</span>
              {data.error && <button onClick={data.retry}>Reintentar</button>}
            </div>
          )}
          {known.length > 0 ? (
            <>
              <div className="actions">
                <button className="primary" onClick={() => copyText(toStoreText(known), 'Copiada. En Cardmarket: Wants → tu lista → Add Decklist, y pega')}>
                  Copiar para Cardmarket
                </button>
                <button onClick={() => copyText(toStoreText(known, true), 'Lista copiada para la tienda')}>Copiar para otra tienda</button>
                <button onClick={findCheapest} disabled={busy}>{busy ? 'Buscando…' : 'Usar la edición más barata'}</button>
                <a className="button" href="https://www.cardmarket.com/es/Magic/Wants" target="_blank" rel="noreferrer">Abrir mis Wants</a>
              </div>
              <table className="cards stack">
                <thead>
                  <tr><th className="num">Cant.</th><th>Carta</th><th>Para</th><th className="num">Precio</th><th className="num">Total</th><th><span className="sr">Comprar</span></th></tr>
                </thead>
                <tbody>
                  {known.map((r) => (
                    <tr key={r.name}>
                      <td className="num" data-label="Cantidad">{r.qty}</td>
                      <td className="cell-main">
                        <CardName card={r.card} /> <span className="muted small">{r.card?.setName}</span>
                      </td>
                      <td data-label="Para" className="small">
                        {r.decks.map((d, i) => <span key={d.id}>{i > 0 && ', '}<a href={`#/mazo/${d.id}`}>{d.name}</a></span>)}
                        {r.wished && `${r.decks.length ? ', ' : ''}deseos`}
                      </td>
                      <td className="num" data-label="Precio">{r.price != null ? formatMoney(r.price) : 'sin precio'}</td>
                      <td className="num" data-label="Total">{r.price != null ? formatMoney(r.price * r.qty) : '—'}</td>
                      <td className="row-actions">
                        <a className="button small" href={r.card?.cardmarketUrl ?? cardmarketSearch(r.name)} target="_blank" rel="noreferrer" aria-label={`Comprar ${r.name} en Cardmarket`}>Comprar ↗</a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          ) : (
            !data.loading && !data.error && <p className="muted">{items.length ? 'Ninguna carta pasa los filtros.' : !selected.size && !wishes.length ? 'Marca arriba al menos un mazo.' : 'No te falta nada para lo que has elegido.'}</p>
          )}
          {unknown.length > 0 && !data.error && <p className="alert warn">No reconozco estas cartas y no las he contado: {unknown.map((u) => u.name).join(', ')}.</p>}
        </>
      )}
    </section>
  )
}
