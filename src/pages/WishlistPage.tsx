import { useEffect, useMemo, useState } from 'react'
import { Spinner } from '../components/CardBits'
import { CardSearch } from '../components/CardSearch'
import { useApp } from '../lib/app-data'
import { formatDate, formatMoney } from '../lib/format'
import { toNumber } from '../lib/importers'
import { normName } from '../lib/names'
import { englishVersion, fetchCardsById } from '../lib/scryfall'
import { cardmarketSearch, toStoreText } from '../lib/shopping'
import { copyText, toast } from '../lib/toast'
import { addWish, isWished, listWishes, refreshWishPrices, removeWish, saveWishes, updateWish, wishAlerts, wishTotal, type WishItem } from '../lib/wishlist'
import type { CardData } from '../lib/types'

function Delta({ w }: { w: WishItem }) {
  if (w.price == null || w.priceAdded == null) return <span className="muted">—</span>
  const d = w.price - w.priceAdded
  if (Math.abs(d) < 0.005) return <span className="muted">igual</span>
  return <span className={`change ${d < 0 ? 'up' : 'down'}`}>{d < 0 ? `▼ ${formatMoney(d)}` : `▲ +${formatMoney(d)}`}</span>
}

/** Lista de deseos: lo que quieres comprar, cuánto cuesta en total y avisos de precio. */
export function WishlistPage() {
  const { owned } = useApp()
  const [items, setItems] = useState<WishItem[]>(listWishes)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sort, setSort] = useState<'added' | 'price' | 'drop'>('added')
  const ownedNames = useMemo(() => new Set(owned.map((o) => normName(o.name))), [owned])

  useEffect(() => {
    const on = () => setItems(listWishes())
    window.addEventListener('wishlist-change', on)
    return () => window.removeEventListener('wishlist-change', on)
  }, [])

  const alerts = wishAlerts(items)
  const sorted = [...items]
  if (sort === 'price') sorted.sort((a, b) => (b.price ?? 0) - (a.price ?? 0))
  if (sort === 'drop') sorted.sort((a, b) => (a.price ?? 0) - (a.priceAdded ?? 0) - ((b.price ?? 0) - (b.priceAdded ?? 0)))
  const checked = localStorage.getItem('wishlist-checked')

  async function add(c: CardData) {
    const en = await englishVersion(c).catch(() => c)
    if (isWished(en.name)) return toast(`${en.name} ya estaba en tus deseos`)
    addWish(en)
    toast(`${en.name} añadida a deseos`)
  }

  async function refresh() {
    setBusy(true)
    setError(null)
    try {
      setItems(await refreshWishPrices(fetchCardsById))
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section>
      <h1>Lista de deseos</h1>
      <p className="muted">Apunta lo que quieres comprar y, si quieres, el precio al que te interesa. Al abrir la web miro los precios (una vez al día) y te aviso. No llegan avisos con la web cerrada.</p>

      {alerts.length > 0 && (
        <div className="alert ok">
          <span>
            <strong>{alerts.length === 1 ? 'Buen momento para 1 carta' : `Buen momento para ${alerts.length} cartas`}:</strong>{' '}
            {alerts.map((w) => `${w.name} a ${formatMoney(w.price!)}${w.target != null ? ` (querías ${formatMoney(w.target)} o menos)` : ` (antes ${formatMoney(w.priceAdded!)})`}`).join(', ')}
          </span>
        </div>
      )}

      <div className="wish-add">
        <CardSearch label="Añadir una carta a deseos" placeholder="Nombre de la carta, en inglés o en español" onPick={add} />
        <a className="button" href="#/compras">Pegar una lista entera</a>
      </div>
      {busy && <Spinner text="Consultando Scryfall…" />}
      {error && <p className="alert warn" role="alert">{error}</p>}

      {items.length === 0 ? (
        <p className="muted">Aún no tienes cartas en la lista. También puedes añadirlas con el botón ♡ en las mejoras de un comandante.</p>
      ) : (
        <>
          <div className="stats">
            <div className="stat">
              <span className="stat-value">{items.reduce((a, w) => a + (w.qty ?? 1), 0)}</span>
              <span className="stat-label">cartas</span>
            </div>
            <div className="stat">
              <span className="stat-value">{formatMoney(wishTotal(items))}</span>
              <span className="stat-label">cuesta todo hoy{checked ? ` (Cardmarket, ${formatDate(checked)})` : ' (Cardmarket)'}</span>
              {items.some((w) => w.price == null) && <span className="stat-label warn-text">No incluye {items.filter((w) => w.price == null).length} sin precio</span>}
            </div>
            <div className="stat">
              <span className="stat-value">{formatMoney(items.reduce((a, w) => a + (w.priceAdded ?? 0) * (w.qty ?? 1), 0))}</span>
              <span className="stat-label">costaba cuando las apuntaste</span>
            </div>
          </div>
          <div className="actions">
            <select aria-label="Ordenar deseos" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
              <option value="added">Ordenar: últimas añadidas</option>
              <option value="price">Ordenar: más caras</option>
              <option value="drop">Ordenar: las que más han bajado</option>
            </select>
            <button onClick={refresh} disabled={busy}>Actualizar precios</button>
            <button onClick={() => copyText(toStoreText(items.map((w) => ({ name: w.name, qty: w.qty ?? 1 }))), 'Lista copiada')}>Copiar lista</button>
          </div>
          <table className="cards stack">
            <thead>
              <tr>
                <th>Carta</th>
                <th>Cantidad</th>
                <th className="num">Al apuntarla</th>
                <th className="num">Hoy</th>
                <th className="num">Cambio</th>
                <th>Avísame a (€)</th>
                <th><span className="sr">Acciones</span></th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((w) => (
                <tr key={w.name}>
                  <td className="cell-main">
                    <span className="card-name">
                      {w.image && <img className="thumb" src={w.image.replace('/normal/', '/small/')} alt="" width={28} height={39} loading="lazy" />}
                      {w.scryfallUri ? <a href={w.scryfallUri} target="_blank" rel="noreferrer">{w.name}</a> : w.name}
                      {ownedNames.has(normName(w.name)) && <span className="tag tag-cmd">ya la tienes</span>}
                    </span>
                  </td>
                  <td data-label="Cantidad">
                    <input type="number" className="short" min={1} max={99} aria-label={`Cantidad de ${w.name}`} value={w.qty ?? 1} onChange={(e) => updateWish(w.name, { qty: Math.max(1, Math.floor(Number(e.target.value)) || 1) })} />
                  </td>
                  <td className="num" data-label="Al apuntarla">{w.priceAdded != null ? formatMoney(w.priceAdded) : '—'}</td>
                  <td className="num" data-label="Hoy">{w.price != null ? formatMoney(w.price) : '—'}</td>
                  <td className="num" data-label="Cambio"><Delta w={w} /></td>
                  <td data-label="Avísame a (€)">
                    <input
                      type="text"
                      inputMode="decimal"
                      className="short"
                      aria-label={`Avisarme cuando ${w.name} cueste esto o menos`}
                      defaultValue={w.target != null ? String(w.target).replace('.', ',') : ''}
                      placeholder="si baja"
                      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                      onBlur={(e) => {
                        const n = toNumber(e.target.value) ?? undefined
                        if (n !== w.target) updateWish(w.name, { target: n })
                      }}
                    />
                  </td>
                  <td className="row-actions">
                    <a className="button small" href={cardmarketSearch(w.name)} target="_blank" rel="noreferrer" aria-label={`Buscar ${w.name} en Cardmarket`}>Comprar ↗</a>
                    <button
                      className="icon"
                      aria-label={`Quitar ${w.name} de deseos`}
                      onClick={() => {
                        const before = items
                        removeWish(w.name)
                        toast(`${w.name} quitada de deseos`, { label: 'Deshacer', run: () => saveWishes(before) })
                      }}
                    >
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
