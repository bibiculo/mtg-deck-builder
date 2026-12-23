import { useEffect, useMemo, useState } from 'react'
import { AddCard } from '../components/AddCard'
import { CollectionView } from '../components/CollectionView'
import { NeedData, type DataStatus } from '../components/NeedData'
import { Stats } from '../components/Stats'
import { ValueChart } from '../components/ValueChart'
import { ValuePanel } from '../components/ValuePanel'
import { useApp } from '../lib/app-data'
import { collectionStats, valueOf } from '../lib/collection'
import { formatDate } from '../lib/format'
import type { ValuePoint } from '../lib/history'

interface Props {
  status: DataStatus
  history: ValuePoint[]
  onRefreshPrices: () => void
  onDelete: () => void
}

export function CollectionPage({ status, history, onRefreshPrices, onDelete }: Props) {
  const { collection, entries, owned, cards, binders, pricesAt, updateEntries } = useApp()
  const [adding, setAdding] = useState(() => window.location.hash.endsWith('/anadir'))
  useEffect(() => {
    const on = () => window.location.hash.endsWith('/anadir') && setAdding(true)
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  const stats = useMemo(() => collectionStats(entries), [entries])
  const value = useMemo(() => (cards.size ? valueOf(entries, cards) : undefined), [entries, cards])
  const enriched = entries.some((e) => cards.has(e.scryfallId))

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Mi colección</h1>
          {collection && (
            <p className="muted small">
              {collection.fileName} · {formatDate(collection.importedAt)}
            </p>
          )}
        </div>
        <div className="actions">
          <button className={adding ? 'on' : 'primary'} aria-expanded={adding} onClick={() => setAdding(!adding)}>
            {adding ? 'Cerrar' : 'Añadir carta'}
          </button>
          <a className="button" href="#/importar">
            Importar archivo
          </a>
          {collection && (
            <button
              onClick={() => {
                if (confirm('¿Borrar toda la colección de este navegador? Tus mazos y deseos se conservan.')) onDelete()
              }}
            >
              Borrar todo
            </button>
          )}
        </div>
      </div>
      {adding && (
        <div className="panel">
          <AddCard binders={binders} onAdd={(e, card) => updateEntries((list) => [...list, e], `${e.quantity} × ${e.name} añadida a tu colección`, [card])} />
        </div>
      )}
      {entries.length === 0 ? (
        <p className="muted">Aún no hay cartas. Añade la primera a mano o importa un archivo.</p>
      ) : (
        <>
          {status.missing > 0 && <NeedData status={status} what="Ver colores, tipos, imágenes y valor" />}
          <Stats stats={stats} value={value} pricesAt={pricesAt} onRefresh={onRefreshPrices} refreshing={!!status.progress} />
          {enriched && <ValuePanel />}
          {history.length > 0 && !collection?.demo && <ValueChart history={history} />}
          <CollectionView cards={owned} prices={cards} binders={binders} enriched={enriched} />
        </>
      )}
    </>
  )
}
