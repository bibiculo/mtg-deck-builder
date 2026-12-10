/** Ayudas para localStorage y para saber si hay cambios sin subir a la nube. */
export function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

export function writeJson(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* almacenamiento lleno o bloqueado */
  }
  markChanged()
}

/** Apunta que algo ha cambiado (para la copia automática en la nube). */
export function markChanged() {
  try {
    localStorage.setItem('local-changed-at', new Date().toISOString())
  } catch {
    /* nada */
  }
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('local-change'))
}
