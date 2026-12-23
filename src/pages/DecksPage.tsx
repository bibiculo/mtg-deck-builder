import { useMemo } from 'react'
import { useApp } from '../lib/app-data'
import { deckNeeds, isBuilt } from '../lib/allocation'
import { deleteDeck, saveDeck } from '../lib/decks'
import { formatDate } from '../lib/format'
import { toast } from '../lib/toast'

export function DecksPage() {
  const { decks, alloc } = useApp()
  const short = useMemo(() => {
    const m = new Map<string, { name: string; lacks: string[]; elsewhere: { deckId: string; qty: number }[] }>()
    // Cartas que faltan en un mazo pero están puestas en otro.
    for (const d of decks)
      for (const s of alloc.short.get(d.id) ?? []) {
        const elsewhere = alloc.usedBy(s.name).filter((u) => u.deckId !== d.id)
        if (!elsewhere.length) continue
        const x = m.get(s.name) ?? { name: s.name, lacks: [], elsewhere }
        x.lacks.push(d.id)
        m.set(s.name, x)
      }
    return [...m.values()].sort((a, b) => a.name.localeCompare(b.name))
  }, [decks, alloc])
  const link = (id: string) => <a href={`#/mazo/${id}`}>{decks.find((d) => d.id === id)?.name}</a>

  const size = (d: (typeof decks)[0]) => d.cards.length + 1 + (d.partnerName ? 1 : 0)
  return (
    <section>
      <h1>Mis mazos</h1>
      {decks.length === 0 ? (
        <div className="empty-state">
          <p>Todavía no has guardado mazos. Elige un comandante y pulsa «Guardar mazo».</p>
          <a className="button primary" href="#/">Ver mis comandantes</a>
        </div>
      ) : (
        <>
          <p className="muted">Los mazos montados reservan sus copias, para que otro mazo no cuente con ellas sin avisarte.</p>
          <table className="cards stack">
            <thead>
              <tr>
                <th>Mazo</th>
                <th>Comandante</th>
                <th className="num">Cartas</th>
                <th>Montado</th>
                <th>Le faltan</th>
                <th>Cambiado</th>
                <th><span className="sr">Acciones</span></th>
              </tr>
            </thead>
            <tbody>
              {decks.map((d) => {
                const lacks = (alloc.short.get(d.id) ?? []).reduce((a, s) => a + s.need - s.have, 0)
                const need = [...deckNeeds(d).values()].reduce((a, x) => a + x.qty, 0)
                return (
                  <tr key={d.id}>
                    <td className="cell-main">
                      <a href={`#/mazo/${d.id}`}>{d.name}</a> {d.source === 'ia' && <span className="tag tag-cmd">IA</span>}
                    </td>
                    <td data-label="Comandante">{[d.commanderName, d.partnerName].filter(Boolean).join(' + ')}</td>
                    <td className="num" data-label="Cartas">{size(d)}{size(d) !== 100 && <span className="warn-text"> de 100</span>}</td>
                    <td data-label="Montado">
                      <label className="check">
                        <input type="checkbox" checked={isBuilt(d)} aria-label={`${d.name} está montado y reserva sus copias`} onChange={(e) => saveDeck({ ...d, built: e.target.checked })} />
                        {isBuilt(d) ? 'Sí' : 'No, es una idea'}
                      </label>
                    </td>
                    <td data-label="Le faltan">{isBuilt(d) ? (lacks ? `${lacks} de ${need}` : 'Nada') : <span className="muted">—</span>}</td>
                    <td data-label="Cambiado" className="muted small">{formatDate(d.updatedAt)}</td>
                    <td className="row-actions">
                      <button
                        onClick={() => {
                          deleteDeck(d.id)
                          toast(`Mazo «${d.name}» borrado`, { label: 'Deshacer', run: () => saveDeck(d) })
                        }}
                      >
                        Borrar
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          <div className="actions">
            <a className="button primary" href="#/comprar">Ver qué me falta comprar</a>
          </div>
        </>
      )}

      {short.length > 0 && (
        <div className="shared">
          <h2 className="sub">Copias que quieren varios mazos</h2>
          <p className="muted">Tienes la carta, pero ya está puesta en otro mazo. O la cambias de sitio cuando juegues, o compras otra copia.</p>
          <details open={short.length <= 12}>
            <summary>{short.length} cartas</summary>
          <table className="cards stack">
            <thead>
              <tr><th>Carta</th><th>Está en</th><th>La necesita también</th></tr>
            </thead>
            <tbody>
              {short.map((s) => (
                <tr key={s.name}>
                  <td className="cell-main">{s.name}</td>
                  <td data-label="Está en">{s.elsewhere.map((u, i) => <span key={u.deckId}>{i > 0 && ', '}{link(u.deckId)}</span>)}</td>
                  <td data-label="La necesita">{s.lacks.map((id, i) => <span key={id}>{i > 0 && ', '}{link(id)}</span>)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </details>
        </div>
      )}
    </section>
  )
}
