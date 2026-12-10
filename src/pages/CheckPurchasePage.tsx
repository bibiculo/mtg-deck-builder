import { useMemo, useState } from 'react'
import { parseDecklist } from '../lib/decklist'
import { normName } from '../lib/analysis'
import { fetchCardsByName } from '../lib/scryfall'
import { formatMoney } from '../lib/format'
import { cardPrice, listWishes, addWish } from '../lib/wishlist'
import type { CardData, OwnedCard } from '../lib/types'
import { CardName, Spinner } from '../components/CardBits'
import { WishButton } from '../components/WishButton'

const BASIC = /^(Plains|Island|Swamp|Mountain|Forest|Wastes)$/

/** Pega una lista de cartas (de una tienda, un sobre, un mazo...) y te dice cuáles ya tienes. */
export function CheckPurchasePage({ owned }: { owned: OwnedCard[] }) {
  const [text, setText] = useState(() => localStorage.getItem('check-text') ?? '')
  const [checked, setChecked] = useState(() => !!localStorage.getItem('check-text'))
  const [prices, setPrices] = useState<Map<string, CardData>>(new Map())
  const [loading, setLoading] = useState(false)
  const [notFound, setNotFound] = useState<string[]>([])
  const [, bump] = useState(0)
  const byName = useMemo(() => new Map(owned.map((o) => [normName(o.name), o])), [owned])

  const rows = useMemo(() => {
    if (!checked) return []
    const merged = new Map<string, number>()
    for (const l of parseDecklist(text)) merged.set(l.name, (merged.get(l.name) ?? 0) + l.quantity)
    return [...merged].map(([name, want]) => {
      const o = byName.get(normName(name))
      const have = o?.quantity ?? 0
      return { name, want, have, o, basic: BASIC.test(name) }
    })
  }, [text, checked, byName])

  const missing = rows.filter((r) => !r.basic && r.have < r.want)
  const haveAll = rows.filter((r) => r.basic || r.have >= r.want)
  const missingTotal = missing.reduce((a, r) => {
    const c = r.o?.card ?? prices.get(normName(r.name))
    return a + (c ? (cardPrice(c) ?? 0) : 0) * (r.want - r.have)
  }, 0)

  async function check() {
    localStorage.setItem('check-text', text)
    setChecked(true)
    const merged = [...new Set(parseDecklist(text).map((l) => l.name))]
    const need = merged.filter((n) => !BASIC.test(n) && !byName.get(normName(n))?.card)
    if (!need.length) return
    setLoading(true)
    try {
      const r = await fetchCardsByName(need)
      setPrices(new Map(r.cards.map((c) => [normName(c.name), c])))
      setNotFound(r.notFound)
    } catch {
      setNotFound([])
    } finally {
      setLoading(false)
    }
  }

  const missingText = missing.map((r) => `${r.want - r.have} ${r.name}`).join('\n')

  return (
    <section>
      <h2>Comprobar una compra</h2>
      <p className="muted">
        Pega la lista de cartas que vas a comprar (o la de un mazo, un sobre, una lista de una tienda…). Te digo cuáles ya tienes, cuántas copias y en qué carpeta.
      </p>
      <textarea
        className="decklist"
        rows={8}
        placeholder={'1 Sol Ring\n1 Arcane Signet\n4 Lightning Bolt'}
        value={text}
        onChange={(e) => {
          setText(e.target.value)
          setChecked(false)
        }}
      />
      <div className="actions">
        <button className="primary" onClick={check} disabled={!text.trim()}>
          Comprobar
        </button>
        {checked && (
          <button
            onClick={() => {
              setText('')
              setChecked(false)
              localStorage.removeItem('check-text')
            }}
          >
            Vaciar
          </button>
        )}
      </div>

      {checked && rows.length > 0 && (
        <>
          <div className="stats">
            <div className="stat">
              <span className="stat-value">{haveAll.length}</span>
              <span className="stat-label">ya las tienes</span>
            </div>
            <div className="stat">
              <span className="stat-value">{missing.length}</span>
              <span className="stat-label">te faltan</span>
            </div>
            <div className="stat">
              <span className="stat-value">{loading ? '…' : formatMoney(missingTotal)}</span>
              <span className="stat-label">cuesta lo que te falta (aprox., Cardmarket)</span>
            </div>
          </div>
          {missing.length > 0 && (
            <div className="actions">
              <button onClick={() => navigator.clipboard.writeText(missingText)}>Copiar solo las que me faltan</button>
              <button
                onClick={() => {
                  let items = listWishes()
                  for (const r of missing) {
                    const c = r.o?.card ?? prices.get(normName(r.name))
                    if (c) items = addWish(c, items)
                  }
                  bump((n) => n + 1)
                }}
              >
                ♡ Añadir las que me faltan a deseos
              </button>
            </div>
          )}
          {loading && <Spinner text="Buscando precios en Scryfall…" />}
          {notFound.length > 0 && <p className="alert warn">No encontré estas cartas: {notFound.join(', ')}. Revisa que el nombre esté en inglés.</p>}
          <table className="cards">
            <thead>
              <tr>
                <th>Quieres</th>
                <th>Carta</th>
                <th>¿La tienes?</th>
                <th>Dónde</th>
                <th className="num">Precio</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {[...missing, ...haveAll].map((r) => {
                const c = r.o?.card ?? prices.get(normName(r.name))
                const ok = r.basic || r.have >= r.want
                return (
                  <tr key={r.name} className={ok ? 'row-have' : 'row-missing'}>
                    <td className="num">{r.want}</td>
                    <td>
                      <CardName card={c} name={r.name} />
                    </td>
                    <td>
                      {r.basic ? (
                        <span className="tag">básica</span>
                      ) : ok ? (
                        <span className="have-yes">✓ Sí, tienes {r.have}</span>
                      ) : r.have > 0 ? (
                        <span className="have-part">Tienes {r.have}, te faltan {r.want - r.have}</span>
                      ) : (
                        <span className="have-no">✗ No la tienes</span>
                      )}
                    </td>
                    <td className="muted small">
                      {r.o
                        ? r.o.entries
                            .map((e) => `${e.quantity}× ${e.binderName.trim()} (${e.setCode.toUpperCase()}${e.finish !== 'normal' ? ', foil' : ''})`)
                            .join(' · ')
                        : '—'}
                    </td>
                    <td className="num">{c && cardPrice(c) != null ? formatMoney(cardPrice(c)!) : '—'}</td>
                    <td>{!ok && c && <WishButton card={c} />}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </>
      )}
      {checked && rows.length === 0 && <p className="muted">No he reconocido ninguna carta en la lista.</p>}
    </section>
  )
}
