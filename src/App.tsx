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
import { CheckPurchasePage } from './pages/CheckPurchasePage'
import { WishlistPage } from './pages/WishlistPage'
import { CloudPage } from './pages/CloudPage'
import { ValueChart } from './components/ValueChart'
import { listHistory, recordValue, today, type ValuePoint } from './lib/history'
import { listWishes, priceDrops, refreshWishPrices } from './lib/wishlist'
import { downloadFromGist, findGist, getToken, hasUnsynced, restoreBackup, uploadToGist } from './lib/sync'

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
  ['compras', 'Comprobar compra'],
  ['deseos', 'Deseos'],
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
  const [history, setHistory] = useState<ValuePoint[]>(listHistory)
  const [recordPending, setRecordPending] = useState(false)
  const [wishDrops, setWishDrops] = useState(() => priceDrops(listWishes()).length)
  const [cloud, setCloud] = useState<'' | 'subiendo' | 'ok' | 'error'>('')
  const [cloudNote, setCloudNote] = useState<string | null>(null)

  // Historial: un punto cada vez que se actualizan los precios (uno por día).
  useEffect(() => {
    if (!value || progress || !pricesAt) return
    if (!recordPending && history.length > 0) return
    if (missingIds.length > 0) return
    setHistory(recordValue({ date: today(), current: value.current, paid: value.paid }))
    setRecordPending(false)
  }, [value, progress, pricesAt, recordPending, history.length, missingIds.length])

  // Lista de deseos: aviso de bajadas y revisión de precios una vez al día.
  useEffect(() => {
    const on = () => setWishDrops(priceDrops(listWishes()).length)
    window.addEventListener('wishlist-change', on)
    const last = localStorage.getItem('wishlist-checked')
    if (listWishes().length && (!last || Date.now() - new Date(last).getTime() > 20 * 3600 * 1000))
      refreshWishPrices(fetchCardsById).catch(() => undefined)
    return () => window.removeEventListener('wishlist-change', on)
  }, [])

  // Nube: al abrir, trae la copia si es más nueva; y sube sola tras cada cambio.
  useEffect(() => {
    const token = getToken()
    if (!token) return
    findGist(token)
      .then(async (g) => {
        if (!g) return
        const synced = localStorage.getItem('sync-at') ?? ''
        if (new Date(g.updated_at).getTime() - new Date(synced || 0).getTime() < 60_000) return
        if (hasUnsynced() && synced) {
          setCloudNote('Hay una copia más nueva en la nube y también cambios aquí sin subir. Elige qué hacer en ☁ Nube.')
          return
        }
        const b = await downloadFromGist(token)
        if (!b) return
        const c = await restoreBackup(b)
        if (c) setCollection(c)
        setHistory(listHistory())
        setPricesAt(localStorage.getItem('prices-at') ?? '')
        setCloudNote(`He traído tu última copia de la nube (${new Date(b.savedAt).toLocaleString('es-ES')}).`)
      })
      .catch(() => setCloud('error'))
  }, [])

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const on = () => {
      if (!getToken()) return
      clearTimeout(timer)
      timer = setTimeout(() => {
        if (!hasUnsynced()) return
        setCloud('subiendo')
        uploadToGist(getToken())
          .then(() => setCloud('ok'))
          .catch(() => setCloud('error'))
      }, 4000)
    }
    window.addEventListener('local-change', on)
    return () => {
      window.removeEventListener('local-change', on)
      clearTimeout(timer)
    }
  }, [])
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
    setRecordPending(true)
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
                {path === 'deseos' && wishDrops > 0 && <span className="badge" title="Cartas que han bajado de precio">{wishDrops}↓</span>}
              </a>
            ))}
          </nav>
        )}
        <a href="#/nube" className={`cloud-link${route[0] === 'nube' ? ' on' : ''}`} title="Guardar en la nube">
          ☁ Nube{cloud === 'subiendo' ? ' ⟳' : cloud === 'ok' ? ' ✓' : cloud === 'error' ? ' ⚠' : ''}
        </a>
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
        {cloudNote && (
          <div className="alert info" onClick={() => setCloudNote(null)}>
            ☁ {cloudNote}
          </div>
        )}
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
        ) : route[0] === 'nube' ? (
          <CloudPage
            hasCollection={!!collection}
            onRestored={(c) => {
              if (c) setCollection(c)
              setHistory(listHistory())
              setPricesAt(localStorage.getItem('prices-at') ?? '')
              setWishDrops(priceDrops(listWishes()).length)
            }}
          />
        ) : !collection ? (
          <>
            <p className="intro">
              Importa tu colección de Magic y descubre qué comandantes puedes montar con lo que ya tienes.
            </p>
            <Importer onFile={handleFile} busy={busy} />
            <p className="muted center">
              ¿Ya la guardaste en la nube desde otro dispositivo? <a href="#/nube">☁ Traerla de la nube</a>
            </p>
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
                {history.length > 0 && <ValueChart history={history} />}
                <CollectionView cards={owned} prices={cards} binders={binders} enriched={enriched} currency={stats?.currency ?? 'EUR'} />
              </>
            ) : route[0] === 'compras' ? (
              <CheckPurchasePage owned={owned} />
            ) : route[0] === 'deseos' ? (
              <WishlistPage owned={owned} />
            ) : !fullyEnriched ? (
              <p className="muted">Para esta sección necesitamos antes los datos de Scryfall de todas tus cartas.</p>
            ) : route[0] === 'comandante' && route[1] ? (
              <CommanderPage key={route[1]} id={route[1]} cards={cards} owned={owned} useEdhrec={useEdhrec} />
            ) : route[0] === 'ia' ? (
              <Suspense fallback={<p className="muted">Cargando…</p>}>
                <AiPage key={route[1] ?? ''} owned={owned} cards={cards} initialCommanderId={route[1]} useEdhrec={useEdhrec} />
              </Suspense>
            ) : route[0] === 'mazos' ? (
              <DecksPage owned={owned} />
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
