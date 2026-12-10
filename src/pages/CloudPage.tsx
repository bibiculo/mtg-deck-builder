import { useRef, useState } from 'react'
import { downloadFromGist, getToken, makeBackup, pack, restoreBackup, setToken, TOKEN_URL, unpack, uploadToGist, findGist } from '../lib/sync'
import type { SavedCollection } from '../lib/storage'
import { Spinner } from '../components/CardBits'

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString('es-ES', { dateStyle: 'medium', timeStyle: 'short' }) : 'nunca')

/** Guardar todo en la nube (Gist secreto de GitHub) o en un archivo. */
export function CloudPage({ hasCollection, onRestored }: { hasCollection: boolean; onRestored: (c: SavedCollection | null) => void }) {
  const [token, setTok] = useState(getToken)
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null)
  const [syncAt, setSyncAt] = useState(() => localStorage.getItem('sync-at'))
  const file = useRef<HTMLInputElement>(null)

  async function run(label: string, fn: () => Promise<string | void>) {
    setBusy(label)
    setMsg(null)
    try {
      const text = await fn()
      if (text) setMsg({ kind: 'ok', text })
    } catch (e) {
      setMsg({ kind: 'error', text: e instanceof Error ? e.message : String(e) })
    } finally {
      setBusy(null)
      setSyncAt(localStorage.getItem('sync-at'))
    }
  }

  const upload = () =>
    run('Subiendo a la nube…', async () => {
      await uploadToGist(token)
      return '✓ Copia guardada en la nube.'
    })

  const download = () =>
    run('Trayendo de la nube…', async () => {
      const b = await downloadFromGist(token)
      if (!b) return 'Todavía no hay ninguna copia en la nube. Pulsa «Subir ahora» en el dispositivo donde tengas la colección.'
      if (hasCollection && !confirm(`¿Cambiar lo de este navegador por la copia de la nube del ${when(b.savedAt)}?`)) return
      onRestored(await restoreBackup(b))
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
        await uploadToGist(t)
        return '✓ Conectado y copia guardada en la nube. A partir de ahora se guarda sola cuando cambies algo.'
      }
      return '✓ Conectado. Aún no hay copia en la nube.'
    })
  }

  return (
    <section className="cloud">
      <h2>Guardar en la nube</h2>
      <p className="muted">
        Así tu colección, tus mazos, tu lista de deseos y el historial de valor no se pierden y puedes verlos en el móvil. Es gratis: se guarda en un sitio privado de tu
        cuenta de GitHub (un «Gist secreto») que solo ve quien tenga la clave.
      </p>

      {busy && <Spinner text={busy} />}
      {msg && <p className={`alert ${msg.kind === 'ok' ? 'ok' : 'error'}`}>{msg.text}</p>}

      {!token ? (
        <div className="panel">
          <h3>Conectar (solo una vez en cada dispositivo)</h3>
          <ol className="steps">
            <li>
              Abre{' '}
              <a href={TOKEN_URL} target="_blank" rel="noreferrer">
                este enlace de GitHub
              </a>{' '}
              (entra con tu cuenta si te lo pide). Ya viene todo rellenado.
            </li>
            <li>
              En «Expiration» elige <strong>No expiration</strong>, baja del todo y pulsa el botón verde <strong>Generate token</strong>.
            </li>
            <li>
              Copia el código que aparece (empieza por <code>ghp_</code>) y pégalo aquí. Guárdalo también en tus notas: lo necesitarás para conectar el móvil.
            </li>
          </ol>
          <form
            className="actions"
            onSubmit={(e) => {
              e.preventDefault()
              connect()
            }}
          >
            <input type="password" autoComplete="off" placeholder="ghp_…" value={input} onChange={(e) => setInput(e.target.value)} />
            <button className="primary" type="submit" disabled={!input.trim() || !!busy}>
              Conectar
            </button>
          </form>
          <p className="muted small">La clave solo sirve para guardar estas copias (no da acceso a tus repositorios) y se queda en este navegador.</p>
        </div>
      ) : (
        <div className="panel">
          <h3>☁ Conectado a tu nube</h3>
          <p>
            Última copia subida desde aquí: <strong>{when(syncAt)}</strong>. Se sube sola unos segundos después de cada cambio (importar, guardar un mazo, deseos…).
          </p>
          <div className="actions">
            <button className="primary" onClick={upload} disabled={!!busy || !hasCollection}>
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
          <p className="muted small">En el móvil: abre esta web, entra en «☁ Nube», pega la misma clave y se traerá todo.</p>
        </div>
      )}

      <div className="panel">
        <h3>Copia en un archivo</h3>
        <p className="muted">Por si prefieres guardarla tú (en el ordenador, Drive, WhatsApp…).</p>
        <div className="actions">
          <button
            disabled={!hasCollection || !!busy}
            onClick={() =>
              run('Preparando la copia…', async () => {
                const text = await pack(await makeBackup())
                const a = document.createElement('a')
                a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }))
                a.download = `forja-de-mazos-${new Date().toISOString().slice(0, 10)}.txt`
                a.click()
                URL.revokeObjectURL(a.href)
              })
            }
          >
            Descargar copia
          </button>
          <button onClick={() => file.current?.click()} disabled={!!busy}>
            Cargar copia
          </button>
          <input
            ref={file}
            type="file"
            accept=".txt,.json"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (!f) return
              run('Cargando la copia…', async () => {
                const b = await unpack(await f.text())
                if (hasCollection && !confirm(`¿Cambiar lo de este navegador por la copia del ${when(b.savedAt)}?`)) return
                onRestored(await restoreBackup(b))
                return `✓ Cargada la copia del ${when(b.savedAt)}.`
              })
            }}
          />
        </div>
      </div>
    </section>
  )
}
