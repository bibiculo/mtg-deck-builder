import { useEffect, useMemo, useState } from 'react'
import { Importer } from './components/Importer'
import { Stats } from './components/Stats'
import { CollectionView } from './components/CollectionView'
import { collectionStats, groupByName, parseManaBoxCsv } from './lib/manabox'
import { fetchCardsById } from './lib/scryfall'
import { clearCollection, loadCards, loadCollection, saveCards, saveCollection, type SavedCollection } from './lib/storage'
import type { CardData } from './lib/types'

export default function App() {
  const [collection, setCollection] = useState<SavedCollection | null>(null)
  const [cards, setCards] = useState<Map<string, CardData>>(new Map())
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [warnings, setWarnings] = useState<string[]>([])
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)

  useEffect(() => {
    Promise.all([loadCollection(), loadCards()])
      .then(([c, cs]) => {
        setCollection(c)
        setCards(cs)
      })
      .catch(() => setError('No se pudo leer la colección guardada en este navegador.'))
      .finally(() => setLoading(false))
  }, [])

  const owned = useMemo(() => (collection ? groupByName(collection.entries, cards) : []), [collection, cards])
  const stats = useMemo(() => (collection ? collectionStats(collection.entries) : null), [collection])
  const binders = useMemo(() => stats?.byBinder.map((b) => b.name) ?? [], [stats])
  const missingIds = useMemo(
    () => (collection ? [...new Set(collection.entries.map((e) => e.scryfallId))].filter((id) => id && !cards.has(id)) : []),
    [collection, cards],
  )
  const enriched = cards.size > 0

  async function handleFile(file: File) {
    setBusy(true)
    setError(null)
    setWarnings([])
    try {
      const text = await file.text()
      const { entries, warnings } = parseManaBoxCsv(text)
      if (entries.length === 0) throw new Error('El archivo no contiene cartas.')
      const saved = { entries, fileName: file.name, importedAt: new Date().toISOString() }
      await saveCollection(saved)
      setCollection(saved)
      setWarnings(warnings)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  async function enrich() {
    setError(null)
    setProgress({ done: 0, total: missingIds.length })
    try {
      const { cards: fetched, notFound } = await fetchCardsById(missingIds, (done, total) =>
        setProgress({ done, total }),
      )
      await saveCards(fetched)
      setCards((prev) => {
        const next = new Map(prev)
        for (const c of fetched) next.set(c.id, c)
        return next
      })
      if (notFound.length) setWarnings([`Scryfall no encontró ${notFound.length} cartas.`])
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setProgress(null)
    }
  }

  async function reset() {
    if (!confirm('¿Borrar la colección importada de este navegador?')) return
    await clearCollection()
    setCollection(null)
    setWarnings([])
  }

  return (
    <div className="app">
      <header className="topbar">
        <h1>MTG Deck Builder</h1>
        {collection && (
          <div className="topbar-actions">
            <span className="muted">
              {collection.fileName} · importado el {new Date(collection.importedAt).toLocaleString('es-ES')}
            </span>
            <button onClick={reset}>Importar otra colección</button>
          </div>
        )}
      </header>

      <main>
        {error && <div className="alert error">{error}</div>}
        {warnings.length > 0 && (
          <details className="alert warn">
            <summary>{warnings.length} avisos al importar</summary>
            <ul>
              {warnings.map((w, i) => (
                <li key={i}>{w}</li>
              ))}
            </ul>
          </details>
        )}

        {loading ? (
          <p className="muted">Cargando…</p>
        ) : !collection ? (
          <>
            <p className="intro">
              Importa tu colección de Magic y descubre qué comandantes puedes montar con lo que ya tienes.
            </p>
            <Importer onFile={handleFile} busy={busy} />
          </>
        ) : (
          <>
            {stats && <Stats stats={stats} />}

            {missingIds.length > 0 && (
              <div className="alert info">
                {progress ? (
                  <>
                    Descargando datos de Scryfall… {progress.done} / {progress.total}
                    <progress value={progress.done} max={progress.total} />
                  </>
                ) : (
                  <>
                    Faltan datos de {missingIds.length.toLocaleString('es-ES')} cartas (imágenes, colores, tipos,
                    si pueden ser comandante).{' '}
                    <button onClick={enrich}>Descargar de Scryfall</button>
                  </>
                )}
              </div>
            )}

            <CollectionView cards={owned} binders={binders} enriched={enriched} currency={stats?.currency ?? 'EUR'} />
          </>
        )}
      </main>

      <footer className="muted">
        Datos de cartas e imágenes de <a href="https://scryfall.com">Scryfall</a>. Magic: The Gathering es marca de
        Wizards of the Coast. Proyecto no oficial.
      </footer>
    </div>
  )
}
