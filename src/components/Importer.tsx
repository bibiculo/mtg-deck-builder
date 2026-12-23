import { useRef, useState } from 'react'

/** Zona para soltar o elegir el archivo de la colección. */
export function Importer({ onFile, busy }: { onFile: (file: File) => void; busy?: boolean }) {
  const input = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  return (
    <div
      className={`dropzone${dragging ? ' dragging' : ''}`}
      onDragOver={(e) => {
        e.preventDefault()
        setDragging(true)
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault()
        setDragging(false)
        const f = e.dataTransfer.files[0]
        if (f) onFile(f)
      }}
    >
      <input
        ref={input}
        type="file"
        accept=".csv,.txt,text/csv,text/plain"
        hidden
        aria-label="Archivo de tu colección"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) onFile(f)
          e.target.value = ''
        }}
      />
      <p className="dropzone-title">{busy ? 'Leyendo archivo…' : 'Arrastra aquí el archivo de tu colección'}</p>
      <p className="muted">ManaBox, Moxfield, Archidekt, Deckbox, TCGplayer o cualquier CSV</p>
      <button className="primary" onClick={() => input.current?.click()} disabled={busy}>
        Elegir archivo
      </button>
      <p className="muted small">Se procesa en tu navegador: no se sube a ningún servidor.</p>
    </div>
  )
}
