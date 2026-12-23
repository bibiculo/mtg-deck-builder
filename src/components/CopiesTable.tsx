import { useState } from 'react'
import { useApp } from '../lib/app-data'
import { currentPrice } from '../lib/collection'
import { isBuilt } from '../lib/allocation'
import { formatMoney } from '../lib/format'
import { CONDITIONS, LANGUAGES, toNumber } from '../lib/importers'
import { newId } from '../lib/names'
import { applyCard } from '../lib/resolve'
import { englishVersion, fetchPrints } from '../lib/scryfall'
import type { CardData, CollectionEntry } from '../lib/types'
import { FINISH_LABEL, finishesOf, printLabel } from './AddCard'
import { CardSearch } from './CardSearch'

const MATCH_NOTE: Record<string, string> = {
  set: 'número supuesto',
  name: 'edición supuesta',
  none: 'no reconocida',
}

/** Campo de precio: se guarda al salir o con Intro. */
function PriceInput({ value, onSave, label }: { value: number | null; onSave: (n: number | null) => void; label: string }) {
  const shown = value != null ? String(value).replace('.', ',') : ''
  return (
    <input
      key={shown}
      type="text"
      inputMode="decimal"
      className="price-input"
      aria-label={label}
      defaultValue={shown}
      placeholder="—"
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      onBlur={(e) => {
        const n = toNumber(e.target.value)
        if (n !== value) onSave(n)
      }}
    />
  )
}

function CopyRow({ e, showName }: { e: CollectionEntry; showName: boolean }) {
  const { cards, updateEntries, decks, alloc } = useApp()
  const [prints, setPrints] = useState<CardData[] | null>(null)
  const [fixing, setFixing] = useState(false)
  const card = cards.get(e.scryfallId)
  const now = currentPrice(e, card)
  const who = `${e.name}, ${e.setCode.toUpperCase()} ${e.collectorNumber}`
  const built = decks.filter(isBuilt)
  const uses = alloc.byEntry.get(e.uid ?? '') ?? []
  const free = e.quantity - uses.reduce((a, u) => a + u.qty, 0)

  const patch = (p: Partial<CollectionEntry>) => updateEntries((list) => list.map((x) => (x.uid === e.uid ? { ...x, ...p } : x)))
  const remove = () => updateEntries((list) => list.filter((x) => x.uid !== e.uid), `${e.name} borrada de tu colección`)
  const quantity = (n: number) => (n <= 0 ? remove() : patch({ quantity: n }))
  /** Separa una copia en su propia fila, para poder moverla o asignarla sola. */
  const split = () =>
    updateEntries((list) => list.flatMap((x) => (x.uid === e.uid ? [{ ...x, quantity: x.quantity - 1 }, { ...x, quantity: 1, uid: newId() }] : [x])), 'Copia separada en su propia fila')
  const pickPrint = (c: CardData) => {
    const fin = finishesOf(c)
    updateEntries((list) => list.map((x) => (x.uid === e.uid ? applyCard({ ...x, finish: fin.includes(x.finish) ? x.finish : fin[0] }, c, 'id') : x)), undefined, [c])
  }

  return (
    <tr className={e.match === 'none' ? 'row-missing' : ''}>
      <td data-label="Copias">
        <span className="stepper">
          <button className="icon" aria-label={`Quitar una copia de ${who}`} onClick={() => quantity(e.quantity - 1)}>−</button>
          <span className="num">{e.quantity}</span>
          <button className="icon" aria-label={`Añadir una copia de ${who}`} onClick={() => quantity(e.quantity + 1)}>+</button>
        </span>
      </td>
      <td data-label="Edición" className="cell-main">
        {showName && (
          <strong>
            {card ? (
              <a href={card.scryfallUri} target="_blank" rel="noreferrer">
                {e.name}
              </a>
            ) : (
              e.name
            )}
          </strong>
        )}
        {e.match === 'none' || fixing ? (
          <>
            {e.match === 'none' && <span className="tag tag-warn">no reconocida</span>}
            {fixing ? (
              <CardSearch
                label={`Qué carta es ${e.name}`}
                placeholder="Busca la carta correcta"
                onPick={async (c) => {
                  const en = await englishVersion(c).catch(() => c)
                  updateEntries((list) => list.map((x) => (x.uid === e.uid ? applyCard(x, en, 'name') : x)), `${e.name} es ahora ${en.name}`, [en])
                  setFixing(false)
                }}
              />
            ) : (
              <button className="small" onClick={() => setFixing(true)}>
                Decir cuál es
              </button>
            )}
          </>
        ) : prints ? (
          <select aria-label={`Edición de ${e.name}`} value={e.scryfallId} onChange={(ev) => { const p = prints.find((x) => x.id === ev.target.value); if (p) pickPrint(p) }}>
            {!prints.some((p) => p.id === e.scryfallId) && <option value={e.scryfallId}>{e.setName || e.setCode}</option>}
            {prints.map((p) => (
              <option key={p.id} value={p.id}>{printLabel(p)}</option>
            ))}
          </select>
        ) : (
          <button className="link" title="Cambiar la edición" disabled={!card} onClick={() => card && fetchPrints(card).then(setPrints).catch(() => undefined)}>
            {e.setName || e.setCode.toUpperCase() || 'Sin edición'} {e.collectorNumber && <span className="muted">n.º {e.collectorNumber}</span>}
          </button>
        )}
        {(e.match === 'set' || e.match === 'name') && <span className="tag">{MATCH_NOTE[e.match]}</span>}
      </td>
      <td data-label="Acabado">
        <select aria-label={`Acabado de ${who}`} value={e.finish} onChange={(ev) => patch({ finish: ev.target.value })}>
          {[...new Set([...finishesOf(card), e.finish])].map((f) => <option key={f} value={f}>{FINISH_LABEL[f] ?? f}</option>)}
        </select>
      </td>
      <td data-label="Idioma">
        <select aria-label={`Idioma de ${who}`} value={e.language || 'en'} onChange={(ev) => patch({ language: ev.target.value })}>
          {LANGUAGES.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </td>
      <td data-label="Estado">
        <select aria-label={`Estado de ${who}`} value={e.condition} onChange={(ev) => patch({ condition: ev.target.value })}>
          {!CONDITIONS.some(([k]) => k === e.condition) && <option value={e.condition}>{e.condition || 'Sin indicar'}</option>}
          {CONDITIONS.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </td>
      <td data-label="Pagado">
        <PriceInput value={e.purchasePrice} onSave={(n) => patch({ purchasePrice: n, purchaseCurrency: e.purchaseCurrency || 'EUR' })} label={`Precio de compra de ${who}`} />
      </td>
      <td data-label="Hoy" className="num">{now != null ? formatMoney(now) : '—'}</td>
      <td data-label="Carpeta">
        <input
          key={e.binderName}
          type="text"
          list="binders"
          className="binder-input"
          aria-label={`Carpeta de ${who}`}
          defaultValue={e.binderName.trim()}
          placeholder="Sin carpeta"
          onKeyDown={(ev) => ev.key === 'Enter' && ev.currentTarget.blur()}
          onBlur={(ev) => ev.target.value.trim() !== e.binderName.trim() && patch({ binderName: ev.target.value.trim() })}
        />
      </td>
      <td data-label="En mazo">
        {built.length > 0 ? (
          <select aria-label={`Mazo de ${who}`} value={e.pin && built.some((d) => d.id === e.pin) ? e.pin : ''} onChange={(ev) => patch({ pin: ev.target.value || undefined })}>
            <option value="">{uses.length ? `Automático: ${uses.map((u) => decks.find((d) => d.id === u.deckId)?.name).join(', ')}${free > 0 ? ` (${free} libre${free > 1 ? 's' : ''})` : ''}` : 'Libre'}</option>
            {built.map((d) => <option key={d.id} value={d.id}>Solo para {d.name}</option>)}
          </select>
        ) : (
          <span className="muted">Libre</span>
        )}
      </td>
      <td className="row-actions">
        {e.quantity > 1 && <button className="small" onClick={split} title="Separar una copia para moverla o asignarla sola">Separar 1</button>}
        <button className="icon" aria-label={`Borrar ${who}`} title="Borrar" onClick={remove}>✕</button>
      </td>
    </tr>
  )
}

/** Tus copias, una fila por cada grupo de copias iguales, con todo editable. */
export function CopiesTable({ entries, showName = false }: { entries: CollectionEntry[]; showName?: boolean }) {
  const { binders } = useApp()
  return (
    <div className="table-wrap">
      <table className="cards stack copies">
        <thead>
          <tr>
            <th>Copias</th>
            <th>{showName ? 'Carta y edición' : 'Edición'}</th>
            <th>Acabado</th>
            <th>Idioma</th>
            <th>Estado</th>
            <th>Pagado (€)</th>
            <th className="num">Hoy</th>
            <th>Carpeta</th>
            <th>En mazo</th>
            <th><span className="sr">Acciones</span></th>
          </tr>
        </thead>
        <tbody>{entries.map((e) => <CopyRow key={e.uid} e={e} showName={showName} />)}</tbody>
      </table>
      <datalist id="binders">{binders.map((b) => <option key={b} value={b} />)}</datalist>
    </div>
  )
}
