import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { Toaster } from './components/Toaster'
import { NeedData, type DataStatus } from './components/NeedData'
import { allocate } from './lib/allocation'
import { AppContext, useDecks, type AppData } from './lib/app-data'
import { groupByName, valueOf } from './lib/collection'
import { listHistory, recordValue, today, type ValuePoint } from './lib/history'
import { readTable, tableToEntries } from './lib/importers'
import { fetchCardsById } from './lib/scryfall'
import { CloudConflict, downloadFromGist, getToken, hasUnsynced, newerInCloud, restoreBackup, uploadToGist } from './lib/sync'
import { useCollection } from './lib/useCollection'
import { listWishes, refreshWishPrices, wishAlerts } from './lib/wishlist'
import { CheckPurchasePage } from './pages/CheckPurchasePage'
import { CloudPage } from './pages/CloudPage'
import { CollectionPage } from './pages/CollectionPage'
import { CommanderPage } from './pages/CommanderPage'
import { DeckEditorPage } from './pages/DeckEditorPage'
import { DecksPage } from './pages/DecksPage'
import { HomePage } from './pages/HomePage'
import { ImportPage } from './pages/ImportPage'
import { ImproveDeckPage } from './pages/ImproveDeckPage'
import { RecommendationsPage } from './pages/RecommendationsPage'
import { SharedDeckPage } from './pages/SharedDeckPage'
import { ShoppingPage } from './pages/ShoppingPage'
import { WelcomePage } from './pages/WelcomePage'
import { WishlistPage } from './pages/WishlistPage'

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

/** Todas las rutas y el título de cada una. Lo que no esté aquí es un 404. */
const TITLES: Record<string, string> = {
  '': 'Comandantes',
  comandantes: 'Comandantes',
  comandante: 'Comandante',
  coleccion: 'Mi colección',
  importar: 'Importar colección',
  mazos: 'Mis mazos',
  mazo: 'Mazo',
  ver: 'Mazo compartido',
  mejorar: 'Mejorar un mazo',
  recomendaciones: 'Ideas',
  comprar: 'Lista de compra',
  compras: 'Comprobar una compra',
  deseos: 'Lista de deseos',
  ia: 'Crear con IA',
  nube: 'Copia de seguridad',
}
/** Rutas que no significan nada sin un identificador detrás. */
const NEEDS_ID = ['comandante', 'mazo', 'ver']

const NAV: { path: string; label: string; also?: string[] }[] = [
  { path: '', label: 'Comandantes', also: ['comandante', 'comandantes'] },
  { path: 'coleccion', label: 'Colección', also: ['importar'] },
  { path: 'mazos', label: 'Mazos', also: ['mazo'] },
  { path: 'mejorar', label: 'Mejorar' },
  { path: 'recomendaciones', label: 'Ideas' },
  { path: 'comprar', label: 'Comprar', also: ['compras', 'deseos'] },
  { path: 'ia', label: 'IA' },
  { path: 'nube', label: 'Copia' },
]

const SHOP_TABS = [
  ['comprar', 'Lista de compra'],
  ['deseos', 'Deseos'],
  ['compras', 'Comprobar una compra'],
] as const

export default function App() {
  const col = useCollection()
  const { collection, cards, loading, progress, error, pricesAt, missing } = col
  const decks = useDecks()
  const route = useHashRoute()
  const page = route[0] ?? ''
  const known = page in TITLES && !(NEEDS_ID.includes(page) && !route[1])
  const [menu, setMenu] = useState(false)
  const [history, setHistory] = useState<ValuePoint[]>(listHistory)
  const [alerts, setAlerts] = useState(() => wishAlerts(listWishes()).length)
  const [cloud, setCloud] = useState<'' | 'subiendo' | 'ok' | 'error' | 'conflicto'>('')
  const [cloudNote, setCloudNote] = useState<string | null>(null)

  const entries = useMemo(() => collection?.entries ?? [], [collection])
  // Las cartas sin reconocer no cuentan para montar mazos.
  const owned = useMemo(() => groupByName(entries, cards), [entries, cards])
  const alloc = useMemo(() => allocate(decks, entries), [decks, entries])
  const binders = useMemo(() => [...new Set(entries.map((e) => e.binderName.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es')), [entries])

  useEffect(() => {
    document.title = `${known ? TITLES[page] : 'Página no encontrada'} · Forja de Mazos`
  }, [page, known])
  useEffect(() => setMenu(false), [page])

  // Historial: un punto cada vez que se actualizan los precios (uno por día). La colección de ejemplo no cuenta.
  const demo = !!collection?.demo
  useEffect(() => {
    if (!collection || demo || missing || !pricesAt || !cards.size) return
    if (!col.priceTick && listHistory().length) return
    const v = valueOf(collection.entries, cards)
    if (v.current > 0) setHistory(recordValue({ date: today(), current: v.current, paid: v.paid }))
    // Solo cuando hay precios nuevos, no con cada edición.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [col.priceTick, demo, missing, pricesAt])

  // Lista de deseos: alertas de precio, revisadas una vez al día al abrir la web.
  useEffect(() => {
    const on = () => setAlerts(wishAlerts(listWishes()).length)
    window.addEventListener('wishlist-change', on)
    const last = localStorage.getItem('wishlist-checked')
    if (listWishes().length && (!last || Date.now() - new Date(last).getTime() > 20 * 3600 * 1000)) refreshWishPrices(fetchCardsById).catch(() => undefined)
    return () => window.removeEventListener('wishlist-change', on)
  }, [])

  function restored(c: typeof collection) {
    if (c) col.setCollection(c)
    setHistory(listHistory())
    col.setPricesAt(localStorage.getItem('prices-at') ?? '')
    window.dispatchEvent(new Event('decks-change'))
    window.dispatchEvent(new Event('wishlist-change'))
  }

  // Nube: al abrir, trae la copia si es más nueva; y sube sola tras cada cambio.
  useEffect(() => {
    const token = getToken()
    if (!token) return
    newerInCloud(token)
      .then(async (g) => {
        if (!g) return
        if (hasUnsynced() && localStorage.getItem('sync-at')) {
          setCloud('conflicto')
          setCloudNote('Hay una copia más nueva en la nube y también cambios aquí sin subir. Elige cuál te quedas en Copia de seguridad.')
          return
        }
        const b = await downloadFromGist(token)
        if (!b) return
        restored(await restoreBackup(b))
        setCloudNote(`He traído tu última copia de la nube (${new Date(b.savedAt).toLocaleString('es-ES')}).`)
      })
      .catch(() => setCloud('error'))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const on = () => {
      // La colección de ejemplo no debe pisar tu copia.
      if (!getToken() || demo) return
      clearTimeout(timer)
      timer = setTimeout(() => {
        if (!hasUnsynced()) return
        setCloud('subiendo')
        uploadToGist(getToken())
          .then(() => setCloud('ok'))
          .catch((e) => {
            setCloud(e instanceof CloudConflict ? 'conflicto' : 'error')
            if (e instanceof CloudConflict) setCloudNote(`${e.message} Elige cuál te quedas en Copia de seguridad.`)
          })
      }, 4000)
    }
    window.addEventListener('local-change', on)
    return () => {
      window.removeEventListener('local-change', on)
      clearTimeout(timer)
    }
  }, [demo])

  async function startDemo() {
    const csv = (await import('./demo/demo-collection.csv?raw')).default
    await col.commit({ entries: tableToEntries(readTable(csv)).entries, fileName: 'Colección de ejemplo', importedAt: new Date().toISOString(), demo: true })
    window.location.hash = '#/'
  }

  async function leaveDemo() {
    await col.remove()
    window.location.hash = '#/importar'
  }

  const data: AppData = { collection, entries, owned, cards, decks, alloc, binders, pricesAt, updateEntries: col.updateEntries }
  const status: DataStatus = { missing, progress, download: col.sync }

  function view() {
    if (!known)
      return (
        <div className="empty-state">
          <h1>Esta página no existe</h1>
          <p className="muted">Puede que el enlace esté mal copiado o que la página haya cambiado de sitio.</p>
          <a className="button primary" href="#/">
            Ir al inicio
          </a>
        </div>
      )
    if (loading) return <p className="muted">Cargando…</p>
    if (page === 'nube') return <CloudPage hasCollection={!!collection && !demo} onRestored={restored} />
    if (page === 'importar')
      return (
        <ImportPage
          collection={collection}
          onDemo={startDemo}
          onDone={async (list, fileName, newCards) => {
            await col.commit({ entries: list, fileName, importedAt: new Date().toISOString() }, newCards)
            window.location.hash = '#/coleccion'
          }}
        />
      )
    if (page === 'ver') return <SharedDeckPage key={route[1]} code={route[1]} />
    if (page === 'compras' || page === 'deseos' || page === 'comprar')
      return (
        <>
          <nav className="tabs" aria-label="Compras">
            {SHOP_TABS.map(([p, label]) => (
              <a key={p} href={`#/${p}`} className={page === p ? 'on' : ''} aria-current={page === p ? 'page' : undefined}>
                {label}
              </a>
            ))}
          </nav>
          {page === 'compras' ? <CheckPurchasePage /> : page === 'deseos' ? <WishlistPage /> : <ShoppingPage />}
        </>
      )
    if (page === 'comandante' && !missing) return <CommanderPage key={route[1]} id={route[1]} />
    // Se puede tener mazos (copiados de un enlace, por ejemplo) sin haber metido la colección.
    if (!collection && page === 'mazo') return <DeckEditorPage key={route[1]} id={route[1]} />
    if (!collection && page === 'mazos' && decks.length > 0) return <DecksPage />
    if (!collection && !(page === 'coleccion' && route[1] === 'anadir'))
      return <WelcomePage intro={page !== '' && page !== 'comandantes' ? `«${TITLES[page]}» trabaja con tus cartas. Empieza por aquí:` : undefined} onDemo={startDemo} />
    if (page === 'coleccion') return <CollectionPage status={status} history={history} onRefreshPrices={col.refreshPrices} onDelete={col.remove} />
    const main = page === '' || page === 'comandantes'
    if (missing) {
      const need = <NeedData status={status} what={main ? 'Saber qué comandantes puedes montar' : `«${TITLES[page]}»`} />
      return main ? <HomePage>{need}</HomePage> : need
    }
    switch (page) {
      case 'ia':
        return (
          <Suspense fallback={<p className="muted">Cargando…</p>}>
            <AiPage key={route[1] ?? ''} initialCommanderId={route[1]} />
          </Suspense>
        )
      case 'mazos':
        return <DecksPage />
      case 'mazo':
        return <DeckEditorPage key={route[1]} id={route[1]} />
      case 'mejorar':
        return <ImproveDeckPage />
      case 'recomendaciones':
        return <RecommendationsPage />
      default:
        return <HomePage />
    }
  }

  return (
    <AppContext.Provider value={data}>
      <a className="skip" href="#contenido" onClick={(e) => { e.preventDefault(); document.getElementById('contenido')?.focus() }}>
        Saltar al contenido
      </a>
      <div className="app">
        <header className="topbar">
          <a className="brand" href="#/" aria-label="Forja de Mazos, inicio">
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
          <button className="menu-button" aria-expanded={menu} aria-controls="menu" onClick={() => setMenu(!menu)}>
            {menu ? 'Cerrar' : 'Menú'}
            {alerts > 0 && !menu && <span className="badge">{alerts}</span>}
          </button>
          <nav className={`nav${menu ? ' open' : ''}`} id="menu" aria-label="Secciones">
            {NAV.map(({ path, label, also }) => {
              const on = known && (page === path || !!also?.includes(page))
              return (
                <a key={path} href={`#/${path}`} className={on ? 'on' : ''} aria-current={on ? 'page' : undefined} onClick={() => setMenu(false)}>
                  {label}
                  {path === 'comprar' && alerts > 0 && (
                    <span className="badge" title="Deseos que han bajado de precio">
                      {alerts}
                      <span className="sr"> avisos de precio</span>
                    </span>
                  )}
                  {path === 'nube' && cloud && (
                    <span className="cloud-state" title={{ subiendo: 'Subiendo la copia', ok: 'Copia al día', error: 'No se ha podido subir la copia', conflicto: 'Hay dos versiones distintas' }[cloud]}>
                      {{ subiendo: '…', ok: '✓', error: '⚠', conflicto: '⚠' }[cloud]}
                    </span>
                  )}
                </a>
              )
            })}
          </nav>
        </header>

        <main id="contenido" tabIndex={-1}>
          {demo && (
            <div className="alert info">
              <span>Estás viendo una colección de ejemplo. Los precios de compra son inventados.</span>
              <button onClick={leaveDemo}>Usar la mía</button>
            </div>
          )}
          {error && (
            <div className="alert error" role="alert">
              <span>{error}</span>
              {col.pending > 0 && !progress && <button onClick={col.sync}>Reintentar</button>}
              <button className="icon" aria-label="Cerrar aviso" onClick={() => col.setError(null)}>
                ✕
              </button>
            </div>
          )}
          {cloudNote && (
            <div className="alert info" role="status">
              <span>{cloudNote}</span>
              {cloud === 'conflicto' && <a href="#/nube">Elegir</a>}
              <button className="icon" aria-label="Cerrar aviso" onClick={() => setCloudNote(null)}>
                ✕
              </button>
            </div>
          )}
          {progress && !missing && (
            <div className="alert info" role="status">
              <span>
                {progress.label} {progress.done.toLocaleString('es-ES')} / {progress.total.toLocaleString('es-ES')}
              </span>
              <progress value={progress.done} max={progress.total} aria-label={progress.label} />
            </div>
          )}
          {view()}
        </main>

        <footer className="muted">
          Datos de cartas e imágenes de <a href="https://scryfall.com">Scryfall</a>; precios de Cardmarket a través de Scryfall. Magic: The Gathering, sus cartas y su arte son propiedad de Wizards of the Coast. Proyecto no oficial, sin relación con Wizards ni con Scryfall.
        </footer>
      </div>
      <Toaster />
    </AppContext.Provider>
  )
}
