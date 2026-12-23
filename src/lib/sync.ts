import { reloadTargets } from './targets'
import { loadCollection, saveCollection, type SavedCollection } from './storage'

/**
 * Copia de seguridad de todo lo tuyo (colección, mazos, deseos e historial),
 * en un archivo o en un Gist secreto de tu cuenta de GitHub (gratis).
 */
const LS_KEYS = ['saved-decks', 'wishlist', 'value-history', 'prices-at', 'role-targets'] as const

export interface Backup {
  app: 'forja-de-mazos'
  version: 1
  savedAt: string
  collection: SavedCollection | null
  /** Solo en copias traídas de la nube: cuándo se subió. */
  remoteAt?: string
  local: Partial<Record<(typeof LS_KEYS)[number], string>>
}

export async function makeBackup(): Promise<Backup> {
  const local: Backup['local'] = {}
  for (const k of LS_KEYS) {
    const v = localStorage.getItem(k)
    if (v != null) local[k] = v
  }
  // La colección de ejemplo no se copia: solo lo que es tuyo.
  const collection = await loadCollection()
  return { app: 'forja-de-mazos', version: 1, savedAt: new Date().toISOString(), collection: collection?.demo ? null : collection, local }
}

export function isBackup(x: unknown): x is Backup {
  return !!x && typeof x === 'object' && (x as Backup).app === 'forja-de-mazos' && (x as Backup).version === 1
}

/** Restaura una copia. Devuelve la colección restaurada (o null). */
export async function restoreBackup(b: Backup): Promise<SavedCollection | null> {
  for (const k of LS_KEYS) {
    const v = b.local[k]
    if (v != null) localStorage.setItem(k, v)
  }
  reloadTargets()
  if (b.collection) await saveCollection(b.collection)
  if (b.remoteAt) localStorage.setItem('gh-gist-seen', b.remoteAt)
  localStorage.setItem('sync-at', b.savedAt)
  localStorage.setItem('local-changed-at', b.savedAt)
  return b.collection
}

// --- Compresión (gzip + base64) para que la copia ocupe poco ---

async function streamToBytes(stream: ReadableStream<Uint8Array>): Promise<Uint8Array> {
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

export async function pack(b: Backup): Promise<string> {
  const json = new TextEncoder().encode(JSON.stringify(b))
  const gz = await streamToBytes(new Blob([json]).stream().pipeThrough(new CompressionStream('gzip')))
  let bin = ''
  for (let i = 0; i < gz.length; i += 0x8000) bin += String.fromCharCode(...gz.subarray(i, i + 0x8000))
  return 'FORJA1:' + btoa(bin)
}

export async function unpack(text: string): Promise<Backup> {
  const t = text.trim()
  let json: string
  if (t.startsWith('FORJA1:')) {
    const bin = atob(t.slice(7))
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0))
    json = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text()
  } else json = t
  const b = JSON.parse(json)
  if (!isBackup(b)) throw new Error('Este archivo no es una copia de Forja de Mazos.')
  return b
}

// --- GitHub Gist ---

export const GIST_DESC = 'Forja de Mazos · copia de seguridad'
const FILE = 'forja-de-mazos.txt'
const API = 'https://api.github.com'
export const TOKEN_URL = 'https://github.com/settings/tokens/new?scopes=gist&description=Forja%20de%20Mazos'

export const getToken = () => localStorage.getItem('gh-token') ?? ''
export function setToken(t: string) {
  if (t) localStorage.setItem('gh-token', t.trim())
  else {
    localStorage.removeItem('gh-token')
    localStorage.removeItem('gh-gist-id')
    localStorage.removeItem('gh-gist-seen')
  }
}

async function gh(path: string, token: string, init: RequestInit = {}, fetchImpl: typeof fetch = fetch) {
  const res = await fetchImpl(API + path, {
    ...init,
    headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}`, ...(init.body ? { 'Content-Type': 'application/json' } : {}) },
  })
  if (res.status === 401) throw new Error('GitHub no acepta la clave. Crea una nueva y pégala otra vez.')
  if (res.status === 403 || res.status === 404) throw new Error('La clave no tiene permiso para Gists. Al crearla, marca la casilla «gist».')
  if (!res.ok) throw new Error(`GitHub respondió con un error (${res.status}).`)
  return res.json()
}

interface GistInfo {
  id: string
  description: string
  updated_at: string
  files: Record<string, { raw_url: string; content?: string; truncated?: boolean }>
}

/** Busca el Gist de la copia (por id guardado o por su descripción). */
export async function findGist(token: string, fetchImpl: typeof fetch = fetch): Promise<GistInfo | null> {
  const id = localStorage.getItem('gh-gist-id')
  if (id) {
    try {
      return (await gh(`/gists/${id}`, token, {}, fetchImpl)) as GistInfo
    } catch {
      localStorage.removeItem('gh-gist-id')
    }
  }
  for (let page = 1; page <= 5; page++) {
    const list = (await gh(`/gists?per_page=100&page=${page}`, token, {}, fetchImpl)) as GistInfo[]
    const g = list.find((x) => x.description === GIST_DESC && x.files[FILE])
    if (g) {
      localStorage.setItem('gh-gist-id', g.id)
      return g
    }
    if (list.length < 100) break
  }
  return null
}

/** Otro dispositivo ha subido una copia que aquí no se ha visto: no se pisa sin preguntar. */
export class CloudConflict extends Error {
  readonly remoteAt: string
  constructor(remoteAt: string) {
    super('En la nube hay una copia más nueva, hecha desde otro dispositivo. No la he pisado.')
    this.remoteAt = remoteAt
  }
}

const isNewer = (g: GistInfo) => {
  const seen = localStorage.getItem('gh-gist-seen')
  if (seen) return g.updated_at > seen
  // Conexiones anteriores a este control: comparamos con la última subida, con un minuto de margen.
  return new Date(g.updated_at).getTime() - new Date(localStorage.getItem('sync-at') || 0).getTime() > 60_000
}

/** ¿Hay en la nube una copia que este navegador no conoce? */
export async function newerInCloud(token: string, fetchImpl: typeof fetch = fetch): Promise<GistInfo | null> {
  const g = await findGist(token, fetchImpl)
  return g && isNewer(g) ? g : null
}

export async function uploadToGist(token: string, { force = false }: { force?: boolean } = {}, fetchImpl: typeof fetch = fetch): Promise<string> {
  const b = await makeBackup()
  const content = await pack(b)
  const existing = await findGist(token, fetchImpl)
  if (existing && !force && isNewer(existing)) throw new CloudConflict(existing.updated_at)
  const body = JSON.stringify({ description: GIST_DESC, public: false, files: { [FILE]: { content } } })
  const g = (await gh(existing ? `/gists/${existing.id}` : '/gists', token, { method: existing ? 'PATCH' : 'POST', body }, fetchImpl)) as GistInfo
  localStorage.setItem('gh-gist-id', g.id)
  localStorage.setItem('gh-gist-seen', g.updated_at)
  localStorage.setItem('sync-at', b.savedAt)
  return b.savedAt
}

export async function downloadFromGist(token: string, fetchImpl: typeof fetch = fetch): Promise<Backup | null> {
  let g = await findGist(token, fetchImpl)
  if (!g) return null
  if (!g.files[FILE]?.content) g = (await gh(`/gists/${g.id}`, token, {}, fetchImpl)) as GistInfo
  const f = g.files[FILE]
  const text = f.truncated || !f.content ? await (await fetchImpl(f.raw_url)).text() : f.content
  const b = await unpack(text)
  return { ...b, remoteAt: g.updated_at }
}

/** ¿Hay cambios en este navegador sin subir? */
export function hasUnsynced() {
  const changed = localStorage.getItem('local-changed-at') ?? ''
  const synced = localStorage.getItem('sync-at') ?? ''
  return changed > synced
}
