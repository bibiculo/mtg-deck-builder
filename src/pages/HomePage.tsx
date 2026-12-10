import { CommanderSearch } from '../components/CommanderSearch'
import { CommandersPage } from './CommandersPage'
import type { OwnedCard } from '../lib/types'

export function HomePage({ owned, ready }: { owned: OwnedCard[]; ready: boolean }) {
  return (
    <>
      <section className="landing">
        <h1>Forja tu mazo de Commander</h1>
        <p>Elige cualquier comandante. Montamos el mazo con las cartas que ya tienes y te sugerimos qué comprar para mejorarlo.</p>
        <CommanderSearch big />
      </section>
      {ready ? <CommandersPage owned={owned} /> : <p className="muted center">Cuando termine la descarga de datos verás aquí tus comandantes.</p>}
    </>
  )
}
