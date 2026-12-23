import { useMemo, useState } from 'react'
import { CardName, Spinner } from '../components/CardBits'
import { WishButton } from '../components/WishButton'
import { useApp } from '../lib/app-data'
import { parseDecklist } from '../lib/decklist'
import { count, formatMoney } from '../lib/format'
import { BASIC_NAME, normName } from '../lib/names'
import { copyText, toast } from '../lib/toast'
import { useDeckCards } from '../lib/useDeckCards'
import { addWish, cardPrice, isWished, listWishes } from '../lib/wishlist'

/** Pega una lista de cartas (de una tienda, un sobre, un mazo...) y te dice cuáles ya tienes. */
export function CheckPurchasePage() {
  const { owned, collection, decks, alloc } = useApp()
  const [text, setText] = useState(() => localStorage.getItem('check-text') ?? '')
  const [checked, setChecked] = useState(() => localStorage.getItem('check-text') ?? '')
  const lines = useMemo(() => {
    const m = new Map<string, number>()
    for (const l of parseDecklist(checked)) m.set(l.name, (m.get(l.name) ?? 0) + l.quantity)
    return [...m].map(([name, want]) => ({ name, want }))
  }, [checked])
  const data = useDeckCards(useMemo(() => lines.map((l) => l.name), [lines]), owned)
  const byName = useMemo(() => new Map(owned.map((o) => [normName(o.name), o])), [owned])

  const rows = useMemo(() => {
    // Una misma carta puede venir en español y en inglés: se juntan una vez reconocidas.
    const m = new Map<string, { name: string; typed: string; want: number; card: ReturnType<typeof data.get> }>()
    for (const l of lines) {
      const card = data.get(l.name)
      const k = normName(card?.name ?? l.name)
      const prev = m.get(k)
      if (prev) prev.want += l.want
      else m.set(k, { name: card?.name ?? l.name, typed: l.name, want: l.want, card })
    }
    return [...m.values()].map((r) => {
      const o = byName.get(normName(r.name))
      const basic = BASIC_NAME.test(r.name)
      const known = basic || !!r.card
      return { ...r, o: known ? o : undefined, have: known ? (o?.quantity ?? 0) : 0, basic, known }
    })
  }, [lines, data, byName])

  const unknown = data.loading ? [] : rows.filter((r) => !r.known)
  const missing = rows.filter((r) => r.known && !r.basic && r.have < r.want)
  const haveAll = rows.filter((r) => r.known && (r.basic || r.have >= r.want))
  const total = missing.reduce((a, r) => a + (r.card ? (cardPrice(r.card) ?? 0) : 0) * (r.want - r.have), 0)
  const unpriced = missing.filter((r) => r.card && cardPrice(r.card) == null).length
  const excluded = [unknown.length > 0 && count(unknown.length, 'no reconocida', 'no reconocidas'), unpriced > 0 && `${unpriced} sin precio`].filter(Boolean).join(' ni ')

  function wishAll() {
    let items = listWishes(), n = 0
    for (const r of missing)
      if (r.card && !isWished(r.card.name, items)) {
        items = addWish(r.card, items, r.want - r.have)
        n++
      }
    const already = missing.length - n
    toast(n ? `${count(n, 'carta añadida', 'cartas añadidas')} a deseos${already ? `; ${already} ya ${already === 1 ? 'estaba' : 'estaban'}` : ''}` : 'Ya estaban todas en deseos', {
      label: 'Ver deseos',
      run: () => {
        window.location.hash = '#/deseos'
      },
    })
  }

  return (
    <section>
      <h1>Comprobar una compra</h1>
      <p className="muted">Pega las cartas que vas a comprar, en inglés o en español. Te digo cuáles ya tienes, cuántas y dónde.</p>
      {!collection && (
        <div className="alert info">
          <span>Aún no has metido tu colección, así que todo saldrá como que te falta.</span>
          <a href="#/importar">Importarla</a>
        </div>
      )}
      <textarea className="decklist" aria-label="Lista de cartas que quieres comprar" rows={8} placeholder={'1 Sol Ring\n1 Arcane Signet\n4 Lightning Bolt'} value={text} onChange={(e) => setText(e.target.value)} />
      <div className="actions">
        <button
          className="primary"
          disabled={!text.trim()}
          onClick={() => {
            localStorage.setItem('check-text', text)
            setChecked(text)
          }}
        >
          Comprobar
        </button>
        {checked && (
          <button
            onClick={() => {
              setText('')
              setChecked('')
              localStorage.removeItem('check-text')
            }}
          >
            Vaciar
          </button>
        )}
      </div>
      {data.loading && <Spinner text="Buscando las cartas en Scryfall…" />}
      {data.error && (
        <div className="alert error" role="alert">
          <span>{data.error}</span>
          <button onClick={data.retry}>Reintentar</button>
        </div>
      )}

      {rows.length > 0 && !data.loading && !data.error && (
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
            {unknown.length > 0 && (
              <div className="stat">
                <span className="stat-value">{unknown.length}</span>
                <span className="stat-label">no reconocidas</span>
              </div>
            )}
            <div className="stat">
              <span className="stat-value">{formatMoney(total)}</span>
              <span className="stat-label">cuesta lo que te falta (aprox., Cardmarket)</span>
              {excluded && <span className="stat-label warn-text">No incluye {excluded}</span>}
            </div>
          </div>
          {unknown.length > 0 && (
            <div className="alert warn">
              <span>
                No sé qué carta es: <strong>{unknown.map((u) => u.typed).join(', ')}</strong>. Revisa cómo está escrita; no la he contado ni como que te falta ni en el total.
              </span>
            </div>
          )}
          {missing.length > 0 && (
            <div className="actions">
              <button onClick={wishAll}>Añadir las que me faltan a deseos</button>
              <button onClick={() => copyText(missing.map((r) => `${r.want - r.have} ${r.name}`).join('\n'), 'Copiadas las que te faltan')}>Copiar las que me faltan</button>
            </div>
          )}
          <table className="cards stack">
            <thead>
              <tr>
                <th className="num">Quieres</th>
                <th>Carta</th>
                <th>¿La tienes?</th>
                <th>Dónde</th>
                <th className="num">Precio</th>
                <th><span className="sr">Deseos</span></th>
              </tr>
            </thead>
            <tbody>
              {[...unknown, ...missing, ...haveAll].map((r) => {
                const ok = r.basic || r.have >= r.want
                const uses = alloc.usedBy(r.name)
                const price = r.card ? cardPrice(r.card) : null
                return (
                  <tr key={r.typed} className={!r.known ? '' : ok ? 'row-have' : 'row-missing'}>
                    <td className="num" data-label="Quieres">{r.want}</td>
                    <td className="cell-main">
                      <CardName card={r.card} name={r.name} />
                      {normName(r.typed) !== normName(r.name) && <span className="muted small"> ({r.typed})</span>}
                    </td>
                    <td data-label="¿La tienes?">
                      {!r.known ? (
                        <span className="tag tag-warn">no reconocida</span>
                      ) : r.basic ? (
                        <span className="tag">básica</span>
                      ) : ok ? (
                        <span className="have-yes">✓ Sí, tienes {r.have}</span>
                      ) : r.have > 0 ? (
                        <span className="have-part">Tienes {r.have}, te faltan {r.want - r.have}</span>
                      ) : (
                        <span className="have-no">✗ No la tienes</span>
                      )}
                    </td>
                    <td className="muted small" data-label="Dónde">
                      {[
                        ...(r.o ? [...new Set(r.o.entries.map((e) => e.binderName.trim() || 'sin carpeta'))].map((b) => `${b} (${r.o!.entries.filter((e) => (e.binderName.trim() || 'sin carpeta') === b).reduce((a, e) => a + e.quantity, 0)})`) : []),
                        ...uses.map((u) => `en ${decks.find((d) => d.id === u.deckId)?.name}`),
                      ].join(' · ') || '—'}
                    </td>
                    <td className="num" data-label="Precio">{price != null ? formatMoney(price) : '—'}</td>
                    <td className="row-actions">{!ok && r.card && <WishButton card={r.card} />}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </>
      )}
      {checked && rows.length === 0 && <p className="muted">No veo ninguna carta en la lista. Pon una por línea.</p>}
    </section>
  )
}
