import type { CardData, CollectionEntry } from './types'
import { markChanged } from './local'

/** Guardamos todo en IndexedDB del navegador: la colección y la caché de Scryfall. */
const DB_NAME = 'mtg-deck-builder'
const DB_VERSION = 2

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv')
      if (!db.objectStoreNames.contains('cards')) db.createObjectStore('cards', { keyPath: 'id' })
      if (!db.objectStoreNames.contains('queries')) db.createObjectStore('queries')
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error)
  })
}

export interface SavedCollection {
  entries: CollectionEntry[]
  fileName: string
  importedAt: string
}

export async function saveCollection(c: SavedCollection): Promise<void> {
  const db = await openDb()
  const tx = db.transaction('kv', 'readwrite')
  tx.objectStore('kv').put(c, 'collection')
  await done(tx)
  markChanged()
}

export async function loadCollection(): Promise<SavedCollection | null> {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const req = db.transaction('kv').objectStore('kv').get('collection')
    req.onsuccess = () => resolve((req.result as SavedCollection) ?? null)
    req.onerror = () => reject(req.error)
  })
}

export async function clearCollection(): Promise<void> {
  const db = await openDb()
  const tx = db.transaction('kv', 'readwrite')
  tx.objectStore('kv').delete('collection')
  await done(tx)
}

export async function saveCards(cards: CardData[]): Promise<void> {
  const db = await openDb()
  const tx = db.transaction('cards', 'readwrite')
  const store = tx.objectStore('cards')
  for (const c of cards) store.put(c)
  await done(tx)
}

export async function loadCards(): Promise<Map<string, CardData>> {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const req = db.transaction('cards').objectStore('cards').getAll()
    req.onsuccess = () => resolve(new Map((req.result as CardData[]).map((c) => [c.id, c])))
    req.onerror = () => reject(req.error)
  })
}

/** Caché genérica de respuestas de APIs (búsquedas de Scryfall, páginas de EDHREC). */
export async function getCachedQuery<T>(key: string, maxAgeMs: number): Promise<T | null> {
  if (typeof indexedDB === 'undefined') return null
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const req = db.transaction('queries').objectStore('queries').get(key)
    req.onsuccess = () => {
      const r = req.result as { at: number; data: T } | undefined
      resolve(r && Date.now() - r.at < maxAgeMs ? r.data : null)
    }
    req.onerror = () => reject(req.error)
  })
}

export async function putCachedQuery<T>(key: string, data: T): Promise<void> {
  if (typeof indexedDB === 'undefined') return
  const db = await openDb()
  const tx = db.transaction('queries', 'readwrite')
  tx.objectStore('queries').put({ at: Date.now(), data }, key)
  await done(tx)
}
