import { useEffect, useMemo, useState } from 'react'
import { fetchCardsById, fetchCardsByName, searchCards } from '../lib/scryfall'
import { normName } from '../lib/analysis'
import { formatMoney } from '../lib/format'
import { addWish, listWishes, priceDrops, refreshWishPrices, removeWish, wishTotal, type WishItem } from '../lib/wishlist'
import type { CardData, OwnedCard } from '../lib/types'
import { Spinner } from '../components/CardBits'

function Delta({ w }: { w: WishItem }) {
  if (w.price == null || w.priceAdded == null) return <span className="muted">—</span>
  const d = w.price - w.priceAdded
  if (Math.abs(d) < 0.005) return <span className="change">=</span>
  return <span className={`change ${d < 0 ? 'up' : 'down'}`}>{d < 0 ? `▼ ${formatMoney(d)}` : `▲ +${formatMoney(d)}`}</span>
}

/** Lista de deseos: lo que quieres comprar, cuánto cuesta en total y qué ha bajado de precio. */
export function WishlistPage({ owned }: { owned: OwnedCard[] }) {
  const [items, setItems] = useState<WishItem[]>(listWishes)
  const [name, setName] = useState('')
  const [results, setResults] = useState<CardData[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sort, setSort] = useState<'added' | 'price' | 'drop'>('added')
  const ownedNames = useMemo(() => new Set(owned.map((o) => normName(o.name))), [owned])

  useEffect(() => {
    const on = () => setItems(listWishes())
    window.addEventListener('wishlist-change', on)
    return () => window.removeEventListener('wishlist-change', on)
  }, [])

  const drops = priceDrops(items)
  const sorted = [...items]
  if (sort === 'price') sorted.sort((a, b) => (b.price ?? 0) - (a.price ?? 0))
  if (sort === 'drop') sorted.sort((a, b) => ((a.price ?? 0) - (a.priceAdded ?? 0)) - ((b.price ?? 0) - (b.priceAdded ?? 0)))
  const checked = localStorage.getItem('wishlist-checked')

  async function search() {
    const q = name.trim()
    if (!q) return
    setBusy(true)
    setError(null)
    setResults(null)
    try {
      const exact = await fetchCardsByName([q])
      if (exact.cards[0]) {
        setItems(addWish(exact.cards[0]))
        setName('')
      } else {
        const found = await searchCards(`game:paper ${q}`)
        setResults(found.slice(0, 12))
        if (!found.length) setError('No encontré esa carta. Escribe el nombre en inglés.')
      }
    } catch {
      setError('Scryfall no responde ahora mismo. Prueba en un momento.')
    } finally {
      setBusy(false)
    }
  }

  async function refresh() {
    setBusy(true)
    setError(null)
    try {
      setItems(await refreshWishPrices(fetchCardsById))
    } catch {
      setError('Scryfall no responde ahora mismo. Prueba en un momento.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section>
      <h2>Lista de deseos</h2>
      <p className="muted">
        Apunta las cartas que quieres comprar. Te digo cuánto cuesta todo y te aviso cuando alguna baje de precio respecto a cuando la apuntaste (miro los precios una vez al día al abrir la web).
      </p>

      {drops.length > 0 && (
        <div className="alert ok">
          <strong>🔔 {drops.length === 1 ? 'Ha bajado 1 carta' : `Han bajado ${drops.length} cartas`}:</strong>{' '}
          {drops.map((w) => `${w.name} (${formatMoney(w.priceAdded!)} → ${formatMoney(w.price!)})`).join(', ')}
        </div>
      )}

      <form
        className="actions"
        onSubmit={(e) => {
          e.preventDefault()
          search()
        }}
      >
        <input type="search" placeholder="Nombre de la carta (en inglés)" value={name} onChange={(e) => setName(e.target.value)} />
        <button type="submit" className="primary" disabled={busy || !name.trim()}>
          Añadir
        </button>
        <button type="button" onClick={refresh} disabled={busy || !items.length}>
          Actualizar precios
        </button>
        <a className="button" href="#/compras">
          Pegar una lista entera
        </a>
      </form>
      {busy && <Spinner text="Consultando Scryfall…" />}
      {error && <p className="alert warn">{error}</p>}
      {results && results.length > 0 && (
        <div className="suggest-results">
          <p className="muted small">¿Cuál de estas?</p>
          <div className="actions">
            {results.map((c) => (
              <button
                key={c.id}
                onClick={() => {
                  setItems(addWish(c))
                  setResults(null)
                  setName('')
                }}
              >
                {c.name}
              </button>
            ))}
          </div>
        </div>
      )}

      {items.length === 0 ? (
        <p className="muted">Aún no tienes cartas en la lista. También puedes añadirlas con el botón ♡ en las mejoras de un comandante.</p>
      ) : (
        <>
          <div className="stats">
            <div className="stat">
              <span className="stat-value">{items.length}</span>
              <span className="stat-label">cartas</span>
            </div>
            <div className="stat">
              <span className="stat-value">{formatMoney(wishTotal(items))}</span>
              <span className="stat-label">cuesta todo hoy{checked ? ` (mirado el ${new Date(checked).toLocaleDateString('es-ES')})` : ''}</span>
            </div>
            <div className="stat">
              <span className="stat-value">{formatMoney(items.reduce((a, w) => a + (w.priceAdded ?? 0), 0))}</span>
              <span className="stat-label">costaba cuando las apuntaste</span>
            </div>
          </div>
          <div className="actions">
            <select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
              <option value="added">Ordenar: últimas añadidas</option>
              <option value="price">Ordenar: más caras</option>
              <option value="drop">Ordenar: las que más han bajado</option>
            </select>
            <button onClick={() => navigator.clipboard.writeText(items.map((w) => `1 ${w.name}`).join('\n'))}>Copiar lista</button>
          </div>
          <table className="cards">
            <thead>
              <tr>
                <th>Carta</th>
                <th className="num">Al apuntarla</th>
                <th className="num">Hoy</th>
                <th className="num">Cambio</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {sorted.map((w) => (
                <tr key={w.name}>
                  <td>
                    <span className="card-name">
                      {w.image && <img className="thumb" src={w.image} alt="" loading="lazy" />}
                      {w.scryfallUri ? (
                        <a href={w.scryfallUri} target="_blank" rel="noreferrer">
                          {w.name}
                        </a>
                      ) : (
                        w.name
                      )}
                      {ownedNames.has(normName(w.name)) && <span className="tag tag-cmd">ya la tienes</span>}
                    </span>
                    <span className="muted small"> · apuntada el {new Date(w.addedAt).toLocaleDateString('es-ES')}</span>
                  </td>
                  <td className="num">{w.priceAdded != null ? formatMoney(w.priceAdded) : '—'}</td>
                  <td className="num">{w.price != null ? formatMoney(w.price) : '—'}</td>
                  <td className="num">
                    <Delta w={w} />
                  </td>
                  <td>
                    <button className="icon" title="Quitar de la lista" onClick={() => setItems(removeWish(w.name))}>
                      ✕
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </section>
  )
}

