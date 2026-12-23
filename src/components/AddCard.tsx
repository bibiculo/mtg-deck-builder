import { useState } from 'react'
import { englishVersion, fetchPrints } from '../lib/scryfall'
import { blankEntry, CONDITIONS, LANGUAGES } from '../lib/importers'
import { applyCard } from '../lib/resolve'
import { formatMoney } from '../lib/format'
import { currentPrice } from '../lib/collection'
import type { CardData, CollectionEntry } from '../lib/types'
import { CardSearch } from './CardSearch'
import { Spinner } from './CardBits'

export const FINISH_LABEL: Record<string, string> = { normal: 'Normal', foil: 'Foil', etched: 'Etched' }
/** Acabados que existen de una impresión (Scryfall llama «nonfoil» al normal). */
export const finishesOf = (c?: CardData) => (c?.finishes?.length ? c.finishes.map((f) => (f === 'nonfoil' ? 'normal' : f)).filter((f) => f in FINISH_LABEL) : ['normal', 'foil', 'etched'])

export const printLabel = (p: CardData) => `${p.setName ?? p.set} (${p.set?.toUpperCase()}) ${p.collectorNumber}`

/** Alta manual de una carta: buscarla, elegir edición y cantidad. */
export function AddCard({ binders, onAdd }: { binders: string[]; onAdd: (e: CollectionEntry, card: CardData) => void }) {
  const [card, setCard] = useState<CardData | null>(null)
  const [prints, setPrints] = useState<CardData[] | null>(null)
  const [printId, setPrintId] = useState('')
  const [qty, setQty] = useState(1)
  const [finish, setFinish] = useState('normal')
  const [language, setLanguage] = useState('en')
  const [condition, setCondition] = useState('near_mint')
  const [binder, setBinder] = useState('')
  const [paid, setPaid] = useState('')
  const [error, setError] = useState<string | null>(null)

  const print = prints?.find((p) => p.id === printId) ?? card

  async function choose(c: CardData) {
    setError(null)
    setPrints(null)
    setCard(c)
    if (c.lang === 'es') setLanguage('es')
    try {
      const [en, list] = [await englishVersion(c), await fetchPrints(c)]
      const all = list.length ? list : [en]
      const first = all.find((p) => p.priceEur != null) ?? all[0]
      setCard(en)
      setPrints(all)
      setPrintId(first.id)
      setFinish(finishesOf(first)[0] ?? 'normal')
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  function add() {
    if (!print) return
    const price = paid.trim() ? Number(paid.replace(',', '.')) : null
    const base = blankEntry({
      name: print.name, quantity: qty, finish, language, condition, binderName: binder.trim(), purchasePrice: Number.isFinite(price) ? price : null, purchaseCurrency: 'EUR', added: new Date().toISOString(),
    })
    onAdd(applyCard(base, print, 'id'), print)
    setCard(null)
    setPrints(null)
    setQty(1)
    setPaid('')
  }

  const price = print ? currentPrice(blankEntry({ name: '', finish }), print) : null
  return (
    <div className="add-card">
      <CardSearch label="Buscar una carta para añadir" placeholder="Nombre de la carta, en inglés o en español" onPick={choose} />
      {error && <div className="alert error" role="alert">{error}</div>}
      {card && !prints && !error && <Spinner text={`Buscando las ediciones de ${card.name}…`} />}
      {card && prints && (
        <form
          className="add-form"
          onSubmit={(e) => {
            e.preventDefault()
            add()
          }}
        >
          {print?.imageSmall && <img src={print.imageSmall} alt={print.name} width={146} height={204} />}
          <div className="fields">
            <strong className="wide">{card.name}</strong>
            <label className="wide">
              Edición ({prints.length})
              <select
                value={printId}
                onChange={(e) => {
                  setPrintId(e.target.value)
                  const f = finishesOf(prints.find((p) => p.id === e.target.value))
                  if (!f.includes(finish)) setFinish(f[0])
                }}
              >
                {prints.map((p) => (
                  <option key={p.id} value={p.id}>
                    {printLabel(p)}
                    {(p.priceEur ?? p.priceEurFoil) != null ? ` · ${formatMoney((p.priceEur ?? p.priceEurFoil)!)}` : ''}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Cantidad
              <input type="number" min={1} max={999} value={qty} onChange={(e) => setQty(Math.max(1, Math.floor(Number(e.target.value)) || 1))} />
            </label>
            <label>
              Acabado
              <select value={finish} onChange={(e) => setFinish(e.target.value)}>
                {finishesOf(print ?? undefined).map((f) => (
                  <option key={f} value={f}>{FINISH_LABEL[f]}</option>
                ))}
              </select>
            </label>
            <label>
              Idioma
              <select value={language} onChange={(e) => setLanguage(e.target.value)}>
                {LANGUAGES.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </label>
            <label>
              Estado
              <select value={condition} onChange={(e) => setCondition(e.target.value)}>
                {CONDITIONS.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </label>
            <label>
              Lo que pagaste (€)
              <input type="text" inputMode="decimal" value={paid} onChange={(e) => setPaid(e.target.value)} placeholder="opcional" />
            </label>
            <label>
              Carpeta
              <input type="text" list="binder-list" value={binder} onChange={(e) => setBinder(e.target.value)} placeholder="opcional" />
            </label>
            <datalist id="binder-list">{binders.map((b) => <option key={b} value={b.trim()} />)}</datalist>
            <div className="actions wide">
              <button type="submit" className="primary">Añadir a mi colección</button>
              <button type="button" onClick={() => setCard(null)}>Cancelar</button>
              <span className="muted">{price != null ? `Hoy vale ${formatMoney(price)}` : 'Sin precio en Cardmarket'}</span>
            </div>
          </div>
        </form>
      )}
    </div>
  )
}
