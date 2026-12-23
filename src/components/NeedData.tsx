export interface DataStatus {
  /** Cartas distintas de las que aún no tenemos datos. */
  missing: number
  progress: { done: number; total: number; label: string } | null
  download: () => void
}

/** Estado vacío de las secciones que necesitan datos de Scryfall: siempre con el botón para descargarlos. */
export function NeedData({ status, what }: { status: DataStatus; what: string }) {
  const { missing, progress, download } = status
  if (progress)
    return (
      <div className="empty-state" role="status">
        <h2>Preparando tus cartas…</h2>
        <p className="muted">
          {progress.label} {progress.done.toLocaleString('es-ES')} de {progress.total.toLocaleString('es-ES')}
        </p>
        <progress value={progress.done} max={progress.total} aria-label={progress.label} />
      </div>
    )
  return (
    <div className="empty-state">
      <h2>Faltan los datos de tus cartas</h2>
      <p className="muted">
        {what} necesita saber el color, el tipo y el texto de {missing.toLocaleString('es-ES')} cartas. Se descargan gratis de Scryfall y se quedan guardados en este navegador.
      </p>
      <button className="primary" onClick={download}>
        Descargar datos de Scryfall
      </button>
    </div>
  )
}
