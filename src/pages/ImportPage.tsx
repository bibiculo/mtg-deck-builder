import { useMemo, useState } from 'react'
import { Importer } from '../components/Importer'
import { FORMAT_LABEL, looksLikeTable, MAPPABLE, parseTextList, readTable, tableToEntries, type Mapping, type ParsedCollection, type ParsedTable } from '../lib/importers'
import { mergeCollections, type DiffLine, type MergeMode } from '../lib/merge'
import { reportOf, resolveEntries } from '../lib/resolve'
import { count } from '../lib/format'
import type { CardData, CollectionEntry } from '../lib/types'
import type { SavedCollection } from '../lib/storage'

interface Props {
  collection: SavedCollection | null
  onDone: (entries: CollectionEntry[], fileName: string, cards: CardData[]) => void
  onDemo: () => void
}

interface Ready {
  parsed: ParsedCollection
  entries: CollectionEntry[]
  cards: CardData[]
  /** Scryfall ha fallado: hay cartas sin comprobar. */
  failed?: string
}

const MODES: [MergeMode, string, string][] = [
  ['update', 'Poner al día', 'Cambia las cantidades de lo que trae el archivo y conserva todo lo demás.'],
  ['add', 'Sumar', 'Añade estas copias a las que ya tienes. Útil para sobres y compras.'],
  ['replace', 'Reemplazar', 'Tu colección pasa a ser exactamente este archivo. Se borra lo que no esté en él.'],
]

function DiffList({ title, lines, open }: { title: string; lines: DiffLine[]; open?: boolean }) {
  if (!lines.length) return null
  return (
    <details className="diff" open={open && lines.length <= 40}>
      <summary>
        {title} ({lines.length.toLocaleString('es-ES')})
      </summary>
      <ul>
        {lines.slice(0, 300).map((l, i) => (
          <li key={i}>
            <span>
              {l.name} <span className="muted small">{l.detail}</span>
            </span>
            <span className={`num ${l.after > l.before ? 'change up' : 'change down'}`}>
              {l.before} → {l.after}
            </span>
          </li>
        ))}
        {lines.length > 300 && <li className="muted">… y {(lines.length - 300).toLocaleString('es-ES')} más</li>}
      </ul>
    </details>
  )
}

/** Importar una colección: leer, reconocer las cartas, informar y confirmar. Nada se guarda hasta el último paso. */
export function ImportPage({ collection, onDone, onDemo }: Props) {
  const [text, setText] = useState('')
  const [fileName, setFileName] = useState('')
  const [table, setTable] = useState<ParsedTable | null>(null)
  const [mapping, setMapping] = useState<Mapping>({})
  const [ready, setReady] = useState<Ready | null>(null)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [mode, setMode] = useState<MergeMode>('update')
  // La colección de ejemplo no se mezcla nunca con la tuya.
  const existing = collection && !collection.demo ? collection : null
  const [clearing, setClearing] = useState(false)

  const merged = useMemo(() => (ready ? mergeCollections(existing?.entries ?? [], ready.entries, existing ? mode : 'replace') : null), [ready, existing, mode])

  async function resolve(parsed: ParsedCollection) {
    if (!parsed.entries.length) throw new Error('No he encontrado cartas en el archivo.')
    setProgress({ done: 0, total: 0 })
    try {
      const r = await resolveEntries(parsed.entries, (done, total) => setProgress({ done, total }))
      setReady({ parsed, ...r })
    } catch (e) {
      setReady({ parsed, entries: parsed.entries, cards: [], failed: e instanceof Error ? e.message : String(e) })
    } finally {
      setProgress(null)
    }
  }

  async function read(content: string, name: string) {
    setError(null)
    setReady(null)
    setTable(null)
    setFileName(name)
    try {
      if (!looksLikeTable(content)) {
        const list = parseTextList(content)
        if (/\.csv$/i.test(name)) {
          // Un CSV con cabeceras que no conocemos: que la persona diga qué es cada columna.
          const t = readTable(content)
          if (t.headers.length > 1) {
            setTable(t)
            setMapping(t.mapping)
            return
          }
        }
        setMode('add')
        return await resolve(list)
      }
      const t = readTable(content)
      setMapping(t.mapping)
      setMode('update')
      if (!t.mapping.name || t.format === 'generic') return setTable(t)
      await resolve(tableToEntries(t))
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  const restart = () => {
    setReady(null)
    setTable(null)
    setError(null)
  }

  if (progress)
    return (
      <div className="empty-state" role="status">
        <h1>Reconociendo tus cartas…</h1>
        {progress.total > 0 && (
          <p className="muted">
            {progress.done.toLocaleString('es-ES')} de {progress.total.toLocaleString('es-ES')} sin identificador de Scryfall
          </p>
        )}
        <progress value={progress.done} max={progress.total || 1} aria-label="Cartas reconocidas" />
      </div>
    )

  if (ready && merged) {
    const r = reportOf(ready.parsed, ready.entries)
    const guessed = ready.entries.filter((e) => e.match === 'set' || e.match === 'name')
    return (
      <section className="import-report">
        <h1>Esto es lo que he leído</h1>
        <p className="muted">
          {fileName} · formato {FORMAT_LABEL[ready.parsed.format]}. Todavía no he guardado nada.
        </p>
        <dl className="report">
          <div><dt>Filas del archivo</dt><dd>{r.rows.toLocaleString('es-ES')}</dd></div>
          <div><dt>Copias en total</dt><dd>{r.copies.toLocaleString('es-ES')}</dd></div>
          <div><dt>Con Scryfall ID</dt><dd>{r.withId.toLocaleString('es-ES')}</dd></div>
          <div><dt>Sin ID, reconocidas</dt><dd>{r.resolved.toLocaleString('es-ES')}</dd></div>
          <div className={r.unknown.length ? 'bad' : ''}><dt>No reconocidas</dt><dd>{r.unknown.length.toLocaleString('es-ES')}</dd></div>
          <div><dt>Filas repetidas, sumadas</dt><dd>{r.duplicates.toLocaleString('es-ES')}</dd></div>
          {r.skipped > 0 && <div className="bad"><dt>Filas ignoradas</dt><dd>{r.skipped.toLocaleString('es-ES')}</dd></div>}
        </dl>

        {ready.failed && (
          <div className="alert error" role="alert">
            <span>
              No he podido comprobar {count(r.unknown.length, 'carta', 'cartas')} porque Scryfall no responde: {ready.failed} Puedes reintentar, o guardar ahora y se reconocerán la próxima vez que abras la web.
            </span>
            <button onClick={() => resolve(ready.parsed)}>Reintentar</button>
          </div>
        )}
        {!ready.failed && r.unknown.length > 0 && (
          <details className="alert warn" open={r.unknown.length <= 15}>
            <summary>{count(r.unknown.length, 'carta que Scryfall no conoce', 'cartas que Scryfall no conoce')}</summary>
            <p>Se guardan marcadas como «no reconocida» y no cuentan para mazos ni valor. Podrás decir cuál es cada una en Mi colección.</p>
            <ul>
              {r.unknown.slice(0, 200).map((e) => (
                <li key={e.uid}>
                  {e.quantity} × {e.name} <span className="muted small">{[e.setCode || e.setName, e.collectorNumber].filter(Boolean).join(' ')}</span>
                </li>
              ))}
            </ul>
          </details>
        )}
        {guessed.length > 0 && (
          <details className="alert info">
            <summary>{count(guessed.length, 'carta con la edición supuesta', 'cartas con la edición supuesta')}</summary>
            <p>El archivo no decía la edición o el número, o no coincidían con el nombre. La carta es la correcta, pero la edición y el precio pueden variar. Puedes cambiarlos en Mi colección.</p>
            <ul>
              {guessed.slice(0, 200).map((e) => (
                <li key={e.uid}>
                  {e.originalName ? `${e.originalName} → ` : ''}
                  {e.name} <span className="muted small">{e.setCode} {e.collectorNumber}</span>
                </li>
              ))}
            </ul>
          </details>
        )}
        {(ready.parsed.skipped.length > 0 || ready.parsed.errors.length > 0) && (
          <details className="alert warn">
            <summary>Filas con problemas</summary>
            <ul>
              {ready.parsed.skipped.slice(0, 100).map((s) => (
                <li key={`s${s.row}`}>Fila {s.row}: {s.reason}. Ignorada.</li>
              ))}
              {ready.parsed.errors.map((e, i) => (
                <li key={`e${i}`}>{e}</li>
              ))}
            </ul>
          </details>
        )}

        {existing && (
          <>
            <h2 className="sub">¿Qué hago con lo que ya tienes?</h2>
            <div className="mode-pick" role="radiogroup" aria-label="Cómo juntar el archivo con tu colección">
              {MODES.map(([id, label, help]) => (
                <label key={id} className={mode === id ? 'on' : ''}>
                  <input type="radio" name="mode" checked={mode === id} onChange={() => setMode(id)} />
                  <span>
                    <strong>{label}</strong>
                    <span className="muted small">{help}</span>
                  </span>
                </label>
              ))}
            </div>
            <p>
              {merged.added.length + merged.removed.length + merged.changed.length === 0
                ? 'No cambia nada: tu colección ya está igual que el archivo.'
                : `${count(merged.added.length, 'alta', 'altas')}, ${count(merged.removed.length, 'baja', 'bajas')}, ${count(merged.changed.length, 'cambio de cantidad', 'cambios de cantidad')} y ${merged.same.toLocaleString('es-ES')} sin tocar.`}
            </p>
            <DiffList title="Bajas" lines={merged.removed} open />
            <DiffList title="Cambios de cantidad" lines={merged.changed} open />
            <DiffList title="Altas" lines={merged.added} />
          </>
        )}
        {mode === 'replace' && existing && merged.removed.length > 0 && (
          <label className="check alert warn">
            <input type="checkbox" checked={clearing} onChange={(e) => setClearing(e.target.checked)} />
            {merged.removed.length === 1 ? 'Entiendo que se borrará 1 carta que no está en el archivo.' : `Entiendo que se borrarán ${merged.removed.length.toLocaleString('es-ES')} cartas que no están en el archivo.`}
          </label>
        )}
        <div className="actions">
          <button
            className="primary"
            disabled={mode === 'replace' && !!existing && merged.removed.length > 0 && !clearing}
            onClick={() => onDone(merged.entries, existing && mode !== 'replace' ? existing.fileName : fileName, ready.cards)}
          >
            {existing ? 'Aplicar cambios' : 'Guardar mi colección'}
          </button>
          <button onClick={restart}>Cancelar</button>
        </div>
      </section>
    )
  }

  if (table) {
    const sample = table.rows.slice(0, 3)
    return (
      <section>
        <h1>¿Qué es cada columna?</h1>
        <p className="muted">No reconozco de qué programa viene {fileName}. He puesto lo que creo; corrige lo que no cuadre.</p>
        <div className="mapping">
          {MAPPABLE.map(([field, label]) => {
            const col = mapping[field]
            return (
              <label key={field}>
                <span>{label}{field === 'name' && ' (obligatorio)'}</span>
                <select value={col ?? ''} onChange={(e) => setMapping({ ...mapping, [field]: e.target.value || undefined })}>
                  <option value="">No está en el archivo</option>
                  {table.headers.map((h) => (
                    <option key={h} value={h}>{h}</option>
                  ))}
                </select>
                <span className="muted small">{col ? sample.map((r) => r[col]).filter(Boolean).join(' · ') || 'vacía en las primeras filas' : ''}</span>
              </label>
            )
          })}
        </div>
        {error && <div className="alert error" role="alert">{error}</div>}
        <div className="actions">
          <button
            className="primary"
            disabled={!mapping.name}
            onClick={async () => {
              setError(null)
              try {
                await resolve(tableToEntries(table, mapping))
              } catch (e) {
                setError(e instanceof Error ? e.message : String(e))
              }
            }}
          >
            Seguir
          </button>
          <button onClick={restart}>Cancelar</button>
        </div>
      </section>
    )
  }

  return (
    <section className="import">
      {existing && (
        <p>
          <a href="#/coleccion">← Mi colección</a>
        </p>
      )}
      <h1>Importar tu colección</h1>
      {error && <div className="alert error" role="alert">{error}</div>}
      <Importer onFile={async (f) => read(await f.text(), f.name)} />
      <div className="two-cols import-more">
        <div>
          <h2 className="sub">O pega una lista</h2>
          <label htmlFor="paste" className="muted">Una carta por línea. La edición y el número son opcionales.</label>
          <textarea id="paste" rows={6} value={text} onChange={(e) => setText(e.target.value)} placeholder={'4 Lightning Bolt\n1 Sol Ring (C21) 263\n1 Anillo solar'} />
          <div className="actions">
            <button disabled={!text.trim()} onClick={() => read(text, 'Lista pegada')}>Leer la lista</button>
          </div>
        </div>
        <div>
          <h2 className="sub">Cómo exportar desde cada sitio</h2>
          <ul className="howto">
            <li><strong>ManaBox:</strong> Collection → menú ⋮ → Export → CSV.</li>
            <li><strong>Moxfield:</strong> Collection → More → Export CSV.</li>
            <li><strong>Archidekt:</strong> Collection → Export. Marca al menos cantidad, nombre, código de edición y número.</li>
            <li><strong>Deckbox:</strong> Inventory → Tools → Export.</li>
            <li><strong>TCGplayer (app):</strong> tu lista → Exportar CSV.</li>
          </ul>
          {!collection && (
            <>
              <h2 className="sub">¿Solo quieres mirar?</h2>
              <button onClick={onDemo}>Probar con la colección de ejemplo</button>
            </>
          )}
        </div>
      </div>
    </section>
  )
}
