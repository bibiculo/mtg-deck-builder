import { CardSearch } from './CardSearch'

/** Buscador de cualquier comandante: al elegir uno se abre su ficha. */
export function CommanderSearch({ big = false, placeholder = 'Escribe un comandante: Atraxa, Krenko…' }: { big?: boolean; placeholder?: string }) {
  return (
    <CardSearch
      big={big}
      label="Buscar comandante"
      placeholder={placeholder}
      filter="is:commander legal:commander game:paper"
      empty="No hay comandantes con ese nombre."
      onPick={(c) => {
        window.location.hash = `#/comandante/${c.id}`
      }}
    />
  )
}
