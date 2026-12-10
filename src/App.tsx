import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { Importer } from './components/Importer'
import { Stats } from './components/Stats'
import { CollectionView } from './components/CollectionView'
import { collectionStats, groupByName, parseManaBoxCsv, valueOf } from './lib/manabox'
import { fetchCardsById } from './lib/scryfall'
import { clearCollection, loadCards, loadCollection, saveCards, saveCollection, type SavedCollection } from './lib/storage'
import { CARD_DATA_VERSION, type CardData } from './lib/types'
import { HomePage } from './pages/HomePage'
import { CommanderPage } from './pages/CommanderPage'
import { ImproveDeckPage } from './pages/ImproveDeckPage'
import { RecommendationsPage } from './pages/RecommendationsPage'
import { DeckEditorPage, DecksPage } from './pages/DecksPage'

// La IA (SDK de Anthropic) se carga solo al abrir esa sección.
const AiPage = lazy(() => import('./pages/AiPage').then((m) => ({ default: m.AiPage })))

function useHashRoute() {
  const [hash, setHash] = useState(() => window.location.hash)
  useEffect(() => {
    const on = () => {
      setHash(window.location.hash)
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  return hash.replace(/^#\/?/, '').split('/')
}

const NAV = [
  ['', 'Comandantes'],
  ['coleccion', 'Mi colección'],
  ['mazos', 'Mis mazos'],
  ['mejorar', 'Mejorar un mazo'],
  ['recomendaciones', 'Ideas'],
] as const

export default function App() {
  const [collection, setCollection] = useState<SavedCollection | null>(null)
  const [cards, setCards] = useState<Map<string, CardData>>(new Map())
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [warnings, setWarnings] = useState<string[]>([])
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [useEdhrec, setUseEdhrec] = useState(() => localStorage.getItem('use-edhrec') !== '0')
  const route = useHashRoute()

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
    () => (collection ? [...new Set(collection.entries.map((e) => e.scryfallId))].filter((id) => id && cards.get(id)?.v !== CARD_DATA_VERSION) : []),
    [collection, cards],
  )
  const value = useMemo(() => (collection && cards.size ? valueOf(collection.entries, cards) : undefined), [collection, cards])
  const [pricesAt, setPricesAt] = useState(() => localStorage.getItem('prices-at') ?? '')
  const [refreshing, setRefreshing] = useState(false)
  const enriched = cards.size > 0
  const fullyEnriched = enriched && missingIds.length === 0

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

  function markPrices() {
    const d = new Date().toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' })
    localStorage.setItem('prices-at', d)
    setPricesAt(d)
  }

  async function enrich(ids: string[] = missingIds) {
    setError(null)
    setProgress({ done: 0, total: ids.length })
    try {
      // Guardamos cada lote al llegar: si Scryfall corta a mitad, no se pierde lo descargado.
      const { notFound } = await fetchCardsById(ids, (done, total, batch) => {
        setProgress({ done, total })
        saveCards(batch).catch(() => undefined)
        setCards((prev) => {
          const next = new Map(prev)
          for (const c of batch) next.set(c.id, c)
          return next
        })
      })
      if (notFound.length) setWarnings([`Scryfall no encontró ${notFound.length} cartas.`])
      markPrices()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setProgress(null)
    }
  }

  async function refreshPrices() {
    if (!collection) return
    setRefreshing(true)
    await enrich([...new Set(collection.entries.map((e) => e.scryfallId))].filter(Boolean))
    setRefreshing(false)
  }

  const enrichBanner = (
    <div className="alert info">
      {progress ? (
        <>
          Descargando datos de Scryfall… {progress.done} / {progress.total}
          <progress value={progress.done} max={progress.total} />
        </>
      ) : (
        <>
          Faltan datos de {missingIds.length.toLocaleString('es-ES')} cartas (imágenes, colores, tipos, texto, si pueden ser
          comandante). Los necesitamos para sugerirte mazos. <button onClick={() => enrich()}>Descargar de Scryfall</button>
        </>
      )}
    </div>
  )

  async function reset() {
    if (!confirm('¿Borrar la colección importada de este navegador?')) return
    await clearCollection()
    setCollection(null)
    setWarnings([])
  }

  return (
    <div className="app">
      <header className="topbar">
        <h1>
          <a href="#/">
            <svg className="logo" viewBox="0 0 32 32" aria-hidden="true">
              <defs>
                <linearGradient id="lg" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="#f6dc9a" />
                  <stop offset="1" stopColor="#b48a35" />
                </linearGradient>
              </defs>
              <path d="M16 2 L29 9 V23 L16 30 L3 23 V9 Z" fill="none" stroke="url(#lg)" strokeWidth="2" />
              <path d="M16 7 L20 15 L16 25 L12 15 Z" fill="url(#lg)" />
            </svg>
            Forja de Mazos
          </a>
        </h1>
        {collection && (
          <nav className="nav">
            {NAV.map(([path, label]) => (
              <a key={path} href={`#/${path}`} className={(route[0] ?? '') === path || (path === '' && ['comandante', 'comandantes'].includes(route[0])) || (path === 'mazos' && route[0] === 'mazo') ? 'on' : ''}>
                {label}
              </a>
            ))}
          </nav>
        )}
        <label className="check small" title="Usa las listas de EDHREC de cada comandante cuando estén disponibles">
          <input
            type="checkbox"
            checked={useEdhrec}
            onChange={(e) => {
              setUseEdhrec(e.target.checked)
              localStorage.setItem('use-edhrec', e.target.checked ? '1' : '0')
            }}
          />
          Recomendaciones de EDHREC
        </label>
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
            {missingIds.length > 0 && enrichBanner}
            {route[0] === '' || route[0] === undefined || route[0] === 'comandantes' ? (
              <HomePage owned={owned} ready={fullyEnriched} />
            ) : route[0] === 'coleccion' ? (
              <>
                <div className="topbar-actions">
                  <span className="muted">
                    {collection.fileName} · importado el {new Date(collection.importedAt).toLocaleString('es-ES')}
                  </span>
                  <button onClick={reset}>Importar otra colección</button>
                </div>
                {stats && <Stats stats={stats} value={value} pricesAt={pricesAt} onRefresh={refreshPrices} refreshing={refreshing || !!progress} />}
                {progress && refreshing && (
                  <p className="muted">
                    Actualizando precios… {progress.done.toLocaleString('es-ES')} / {progress.total.toLocaleString('es-ES')}
                  </p>
                )}
                <CollectionView cards={owned} prices={cards} binders={binders} enriched={enriched} currency={stats?.currency ?? 'EUR'} />
              </>
            ) : !fullyEnriched ? (
              <p className="muted">Para esta sección necesitamos antes los datos de Scryfall de todas tus cartas.</p>
            ) : route[0] === 'comandante' && route[1] ? (
              <CommanderPage key={route[1]} id={route[1]} cards={cards} owned={owned} useEdhrec={useEdhrec} />
            ) : route[0] === 'ia' ? (
              <Suspense fallback={<p className="muted">Cargando…</p>}>
                <AiPage key={route[1] ?? ''} owned={owned} cards={cards} initialCommanderId={route[1]} useEdhrec={useEdhrec} />
              </Suspense>
            ) : route[0] === 'mazos' ? (
              <DecksPage />
            ) : route[0] === 'mazo' && route[1] ? (
              <DeckEditorPage key={route[1]} id={route[1]} owned={owned} />
            ) : route[0] === 'mejorar' ? (
              <ImproveDeckPage owned={owned} />
            ) : route[0] === 'recomendaciones' ? (
              <RecommendationsPage owned={owned} />
            ) : (
              <p>
                Página no encontrada. <a href="#/">Volver</a>
              </p>
            )}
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
