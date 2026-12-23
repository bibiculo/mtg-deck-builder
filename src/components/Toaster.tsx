import { useEffect, useState } from 'react'
import type { ToastMessage } from '../lib/toast'

/** Muestra los avisos breves de lib/toast. */
export function Toaster() {
  const [t, setT] = useState<(ToastMessage & { id: number }) | null>(null)
  useEffect(() => {
    let n = 0
    const on = (e: Event) => setT({ ...(e as CustomEvent<ToastMessage>).detail, id: ++n })
    window.addEventListener('toast', on)
    return () => window.removeEventListener('toast', on)
  }, [])
  useEffect(() => {
    if (!t) return
    const timer = setTimeout(() => setT(null), t.action ? 9000 : 4000)
    return () => clearTimeout(timer)
  }, [t])
  return (
    <div className="toaster" role="status" aria-live="polite">
      {t && (
        <div className="toast" key={t.id}>
          <span>{t.text}</span>
          {t.action && (
            <button
              onClick={() => {
                t.action!.run()
                setT(null)
              }}
            >
              {t.action.label}
            </button>
          )}
          <button className="icon" aria-label="Cerrar aviso" onClick={() => setT(null)}>
            ✕
          </button>
        </div>
      )}
    </div>
  )
}
