import type { ReactNode } from 'react'
import { CommanderSearch } from '../components/CommanderSearch'
import { CommandersPage } from './CommandersPage'

/** Portada con colección: buscador y tus comandantes (o lo que haya que hacer antes de verlos). */
export function HomePage({ children }: { children?: ReactNode }) {
  return (
    <>
      <section className="landing">
        <h1>Forja tu mazo de Commander</h1>
        <p>Elige cualquier comandante. Montamos el mazo con las cartas que ya tienes y te sugerimos qué comprar para mejorarlo.</p>
        <CommanderSearch big />
      </section>
      {children ?? <CommandersPage />}
    </>
  )
}
