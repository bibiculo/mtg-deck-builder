import { CommanderSearch } from '../components/CommanderSearch'

/** Portada para quien aún no tiene colección: importar, ver un ejemplo o buscar un comandante. */
export function WelcomePage({ intro, onDemo }: { intro?: string; onDemo: () => void }) {
  return (
    <section className="landing">
      <h1>Forja tu mazo de Commander</h1>
      <p>{intro ?? 'Dinos qué cartas tienes y te decimos qué mazos puedes montar con ellas, qué te falta para cada uno y cuánto cuesta.'}</p>
      <div className="start">
        <a className="button primary" href="#/importar">
          Importar mi colección
        </a>
        <button onClick={onDemo}>Probar con una colección de ejemplo</button>
      </div>
      <p className="small">Funciona con ManaBox, Moxfield, Archidekt, Deckbox, TCGplayer o una lista de texto. Sin cuenta: todo se queda en tu navegador.</p>
      <h2>O empieza por un comandante</h2>
      <CommanderSearch big />
      <p className="small">
        ¿Ya la tenías guardada? <a href="#/nube">Recuperar una copia de seguridad</a> · <a href="#/coleccion/anadir">Añadir cartas a mano</a>
      </p>
    </section>
  )
}
