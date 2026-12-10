import { useRef, useState } from 'react'

interface Props {
  onFile: (file: File) => void
  busy?: boolean
}

export function Importer({ onFile, busy }: Props) {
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
      onClick={() => input.current?.click()}
      role="button"
      tabIndex={0}
    >
      <input
        ref={input}
        type="file"
        accept=".csv,text/csv"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) onFile(f)
          e.target.value = ''
        }}
      />
      <p className="dropzone-title">{busy ? 'Leyendo archivo…' : 'Arrastra aquí tu CSV de ManaBox'}</p>
      <p className="muted">o haz clic para elegirlo</p>
      <details className="help" onClick={(e) => e.stopPropagation()}>
        <summary>¿Cómo exporto mi colección desde ManaBox?</summary>
        <ol>
          <li>En ManaBox, ve a <b>Collection</b>.</li>
          <li>Abre el menú (⋮) y elige <b>Export</b>.</li>
          <li>Selecciona el formato <b>CSV</b> y guarda o comparte el archivo.</li>
        </ol>
        <p className="muted">El archivo se procesa en tu navegador; no se sube a ningún servidor.</p>
      </details>
    </div>
  )
}
