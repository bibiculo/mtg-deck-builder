import { listDecks } from '../lib/decks'
import { listWishes } from '../lib/wishlist'
import { useRef, useState } from 'react'
import { CloudConflict, downloadFromGist, getToken, makeBackup, restoreBackup, setToken, TOKEN_URL, unpack, uploadToGist, findGist } from '../lib/sync'
import type { SavedCollection } from '../lib/storage'
import { Spinner } from '../components/CardBits'

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString('es-ES', { dateStyle: 'medium', timeStyle: 'short' }) : 'nunca')

/** Copia de seguridad: en un archivo (lo principal) o, para quien lo quiera, en un Gist secreto de GitHub. */
export function CloudPage({ hasCollection, onRestored }: { hasCollection: boolean; onRestored: (c: SavedCollection | null) => void }) {
  const [token, setTok] = useState(getToken)
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null)
  const [syncAt, setSyncAt] = useState(() => localStorage.getItem('sync-at'))
  const [fileAt, setFileAt] = useState(() => localStorage.getItem('file-backup-at'))
  const [conflict, setConflict] = useState<string | null>(null)
  const file = useRef<HTMLInputElement>(null)

  async function run(label: string, fn: () => Promise<string | void>) {
    setBusy(label)
    setMsg(null)
    try {
      const text = await fn()
      if (text) setMsg({ kind: 'ok', text })
    } catch (e) {
      if (e instanceof CloudConflict) setConflict(e.remoteAt)
      setMsg({ kind: 'error', text: e instanceof Error ? e.message : String(e) })
    } finally {
      setBusy(null)
      setSyncAt(localStorage.getItem('sync-at'))
    }
  }

  const upload = (force = false) =>
    run('Subiendo a la nube…', async () => {
      await uploadToGist(token, { force })
      setConflict(null)
      return '✓ Copia guardada en la nube.'
    })

  const download = () =>
    run('Trayendo de la nube…', async () => {
      const b = await downloadFromGist(token)
      if (!b) return 'Todavía no hay ninguna copia en la nube. Pulsa «Subir ahora» en el dispositivo donde tengas la colección.'
      if (hasCollection && !confirm(`¿Cambiar lo de este navegador por la copia de la nube del ${when(b.savedAt)}?`)) return
      onRestored(await restoreBackup(b))
      setConflict(null)
      return `✓ Traída la copia del ${when(b.savedAt)}.`
    })

  async function connect() {
    const t = input.trim()
    if (!t) return
    setToken(t)
    setTok(t)
    setInput('')
    await run('Conectando con GitHub…', async () => {
      const g = await findGist(t)
      if (g && !hasCollection) {
        const b = await downloadFromGist(t)
        if (b) {
          onRestored(await restoreBackup(b))
          return `✓ Conectado. He traído tu copia de la nube del ${when(b.savedAt)}.`
        }
      }
      if (hasCollection) {
        if (g && !confirm('Ya hay una copia en la nube. ¿La sustituyo por lo que hay en este navegador? (Cancelar = no tocar nada)')) return '✓ Conectado. No he cambiado nada; usa los botones de abajo.'
        await uploadToGist(t, { force: true })
        return '✓ Conectado y copia guardada en la nube. A partir de ahora se guarda sola cuando cambies algo.'
      }
      return '✓ Conectado. Aún no hay copia en la nube.'
    })
  }

  const saveFile = () =>
    run('Preparando la copia…', async () => {
      const text = JSON.stringify(await makeBackup())
      const a = document.createElement('a')
      a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
      a.download = `forja-de-mazos-${new Date().toISOString().slice(0, 10)}.json`
      a.click()
      URL.revokeObjectURL(a.href)
      const now = new Date().toISOString()
      localStorage.setItem('file-backup-at', now)
      setFileAt(now)
      return '✓ Copia descargada. Guárdala donde no se pierda: Drive, un correo a ti mismo, un USB…'
    })

  const loadFile = (f: File) =>
    run('Cargando la copia…', async () => {
      const b = await unpack(await f.text())
      const what = `${(b.collection?.entries.reduce((a, e) => a + e.quantity, 0) ?? 0).toLocaleString('es-ES')} cartas, del ${when(b.savedAt)}`
      if (hasCollection && !confirm(`¿Cambiar lo que hay en este navegador por la copia (${what})?`)) return
      onRestored(await restoreBackup(b))
      return `✓ Copia cargada: ${what}.`
    })

  const hasAnything = hasCollection || listDecks().length > 0 || listWishes().length > 0

  return (
    <section className="cloud">
      <h1>Copia de seguridad</h1>
      <p className="muted">
        Tu colección, tus mazos y tus deseos viven solo en este navegador. Si borras sus datos o cambias de móvil, se pierden. Guarda una copia de vez en cuando.
      </p>

      {busy && <Spinner text={busy} />}
      {msg && <p role="status" className={`alert ${msg.kind === 'ok' ? 'ok' : 'error'}`}>{msg.text}</p>}

      <div className="panel">
        <h2 className="sub">En un archivo</h2>
        <p>Lo más sencillo. Descargas un archivo y, para recuperarlo o pasarlo a otro dispositivo, lo cargas aquí.</p>
        {!hasCollection && <p className="muted small">{hasAnything ? 'La copia llevará solo tus mazos y deseos: todavía no has metido tu colección.' : 'Podrás descargar una copia cuando tengas una colección, un mazo o un deseo guardado.'}</p>}
        <div className="actions">
          <button className="primary" disabled={!hasAnything || !!busy} onClick={saveFile}>
            Descargar copia
          </button>
          <button onClick={() => file.current?.click()} disabled={!!busy}>
            Cargar una copia
          </button>
          <input
            ref={file}
            type="file"
            accept=".json,.txt"
            hidden
            aria-label="Archivo de copia de seguridad"
            onChange={(e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (f) loadFile(f)
            }}
          />
          <span className="muted small">Última copia en archivo: {when(fileAt)}</span>
        </div>
      </div>

      <details className="panel" open={!!token}>
        <summary>{token ? 'Copia automática en tu GitHub: conectada' : 'Avanzado: copia automática en tu cuenta de GitHub'}</summary>
        {!token ? (
          <>
            <p>
              Para tener lo mismo en el móvil y el ordenador sin mover archivos. Se guarda en un «Gist secreto» de tu cuenta: no aparece en tu perfil, pero quien tuviera su dirección exacta podría abrirlo. Es gratis.
            </p>
            <ol className="steps">
              <li>
                Abre <a href={TOKEN_URL} target="_blank" rel="noreferrer">esta página de GitHub</a> y entra con tu cuenta. El nombre y el permiso ya vienen puestos: solo «gist», que no da acceso a tus repositorios.
              </li>
              <li>
                En «Expiration» deja una caducidad, por ejemplo <strong>90 days</strong>. Así, si alguien consiguiera la clave, dejaría de servirle.
              </li>
              <li>
                Baja del todo, pulsa <strong>Generate token</strong> y copia el código que empieza por <code>ghp_</code>. GitHub solo lo enseña una vez.
              </li>
              <li>Pégalo aquí. En otro dispositivo, crea otra clave igual en vez de mandarte esta.</li>
            </ol>
            <form
              className="actions"
              onSubmit={(e) => {
                e.preventDefault()
                connect()
              }}
            >
              <input type="password" aria-label="Clave de GitHub" autoComplete="off" placeholder="ghp_…" value={input} onChange={(e) => setInput(e.target.value)} />
              <button type="submit" disabled={!input.trim() || !!busy}>
                Conectar
              </button>
            </form>
          </>
        ) : (
          <>
            <p>
              Última copia subida desde aquí: <strong>{when(syncAt)}</strong>. Se sube sola unos segundos después de cada cambio.
            </p>
            {conflict && (
              <div className="alert warn" role="alert">
                <span>
                  Hay dos versiones: la de este navegador y otra subida desde otro dispositivo el {when(conflict)}. Quédate con una; la otra se sustituye. Si dudas, descarga antes una copia en archivo de esta.
                </span>
                <button onClick={download}>Quedarme con la de la nube</button>
                <button onClick={() => upload(true)} disabled={!hasCollection}>Quedarme con la de aquí</button>
              </div>
            )}
            <div className="actions">
              <button onClick={() => upload()} disabled={!!busy || !hasCollection}>
                Subir ahora
              </button>
              <button onClick={download} disabled={!!busy}>
                Traer de la nube
              </button>
              <button
                onClick={() => {
                  if (!confirm('¿Desconectar este navegador? Tu copia en la nube no se borra.')) return
                  setToken('')
                  setTok('')
                }}
              >
                Desconectar
              </button>
            </div>
          </>
        )}
        <h4>Lo que conviene saber</h4>
        <ul>
          <li><strong>Cuando caduque la clave</strong>, la web te dirá que GitHub no la acepta. Desconecta, crea otra con los mismos pasos y pégala. Tu copia sigue ahí.</li>
          <li><strong>Si crees que alguien la ha visto</strong>, bórrala en <a href="https://github.com/settings/tokens" target="_blank" rel="noreferrer">tus claves de GitHub</a>: deja de funcionar al momento.</li>
          <li><strong>Si cambias cosas en dos dispositivos a la vez</strong>, no se mezclan. La web lo detecta, no pisa nada y te pregunta con cuál te quedas.</li>
          <li><strong>La clave se guarda en este navegador.</strong> No la uses en un ordenador compartido.</li>
        </ul>
      </details>
    </section>
  )
}
