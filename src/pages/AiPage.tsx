import { useMemo, useState } from 'react'
import { basicsFor, buildDeck, ROLE_LABEL, type Role } from '../lib/analysis'
import { analyzeCommander } from '../lib/recommend'
import {
  buildDeckWithAi,
  commanderPrompt,
  deckPrompt,
  getApiKey,
  parsePastedAnswer,
  pickCommanders,
  setApiKey,
  type AiDeckRequest,
  type AiDeckResult,
  type CommanderOption,
} from '../lib/ai'
import { saveDeck } from '../lib/decks'
import { formatMoney } from '../lib/format'
import { useApp } from '../lib/app-data'
import { CardName, ColorPips, Price, ScoreBadge, Spinner } from '../components/CardBits'

const ROLES: Role[] = ['ramp', 'draw', 'removal', 'wipe', 'other', 'land']

export function AiPage({ initialCommanderId }: { initialCommanderId?: string }) {
  const { owned, cards } = useApp()
  const [key, setKey] = useState(getApiKey())
  const [keyInput, setKeyInput] = useState('')
  const [wish, setWish] = useState('')
  const [budget, setBudget] = useState(30)
  const [commanderId, setCommanderId] = useState(initialCommanderId ?? '')
  const [suggested, setSuggested] = useState<{ option: CommanderOption; why: string }[] | null>(null)
  const [request, setRequest] = useState<AiDeckRequest | null>(null)
  const [result, setResult] = useState<AiDeckResult | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pasted, setPasted] = useState('')
  const [copied, setCopied] = useState('')

  const options: CommanderOption[] = useMemo(() => {
    const seen = new Set<string>()
    return owned
      .filter((o) => o.card?.canBeCommander)
      .filter((o) => (seen.has(o.card!.oracleId) ? false : (seen.add(o.card!.oracleId), true)))
      .map((o) => ({ card: o.card!, score: buildDeck(o.card!, owned).buildScore, owned: true }))
      .sort((a, b) => b.score - a.score)
  }, [owned])

  const commander = cards.get(commanderId) ?? options.find((o) => o.card.id === commanderId)?.card

  async function copy(text: string, what: string) {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(what)
      setTimeout(() => setCopied(''), 2500)
    } catch {
      setError('No se pudo copiar. Selecciona el texto a mano.')
    }
  }

  async function prepare(): Promise<AiDeckRequest> {
    if (!commander) throw new Error('Elige un comandante.')
    setBusy('Preparando tus cartas y buscando cartas que te faltan…')
    const a = await analyzeCommander(commander, owned, { limit: 60 })
    const r: AiDeckRequest = { commander, pool: a.pool, buyable: a.missing.filter((m) => (m.card.priceEur ?? 0) <= budget), wish, budgetEur: budget }
    setRequest(r)
    return r
  }

  async function run(fn: () => Promise<void>) {
    setError(null)
    try {
      await fn()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(null)
    }
  }

  const basics = result && request ? basicsFor(request.commander.colorIdentity, [...result.cards, ...result.toBuy].map((c) => c.card.card), Math.max(0, 99 - result.cards.length - result.toBuy.length)) : {}
  const buyCost = result?.toBuy.reduce((a, c) => a + (c.card.card.priceEur ?? 0), 0) ?? 0

  function save() {
    if (!result || !request) return
    const deck = saveDeck({
      name: result.deckName,
      commanderId: request.commander.id,
      commanderName: request.commander.name,
      cards: [...result.cards, ...result.toBuy].map((c) => c.card.card.name).concat(Object.entries(basics).flatMap(([n, q]) => Array(q).fill(n))),
      notes: [result.strategy, ...result.tips.map((t) => `• ${t}`)].filter(Boolean).join('\n'),
      source: 'ia',
    })
    window.location.hash = `#/mazo/${deck.id}`
  }

  return (
    <section>
      <h1>Crear un mazo con IA</h1>
      <p className="muted">
        Es opcional: la web monta y puntúa mazos sin IA. Aquí Claude te propone un mazo con tus cartas y una lista corta de compras.
        La forma gratuita es copiar las instrucciones y pegarlas en claude.ai.
      </p>

      <details className="panel">
        <summary>{key ? 'Conectada con tu clave de pago (cambiar o borrar)' : 'Avanzado: conectarla con una clave de pago'}</summary>
        <div className="alert warn">
          <ul>
            <li><strong>Cuesta dinero.</strong> Necesita una clave de la API de Anthropic, que se paga aparte de claude.ai según lo que uses. Pon un límite de gasto al crearla.</li>
            <li><strong>La clave vive en este navegador.</strong> Quien use este ordenador, o una extensión maliciosa, podría leerla. No la pongas en un equipo compartido.</li>
            <li>Tu lista de cartas se envía a Anthropic cada vez que pides un mazo. La clave no entra en tus copias de seguridad.</li>
          </ul>
        </div>
        <div className="actions">
          <input type="password" aria-label="Clave de la API de Anthropic" autoComplete="off" placeholder="sk-ant-…" value={keyInput} onChange={(e) => setKeyInput(e.target.value)} />
          <button
            disabled={!keyInput.trim()}
            onClick={() => {
              setApiKey(keyInput)
              setKey(getApiKey())
              setKeyInput('')
            }}
          >
            Guardar clave
          </button>
          {key && (
            <button
              onClick={() => {
                setApiKey('')
                setKey('')
              }}
            >
              Borrar clave
            </button>
          )}
          <a href="https://console.anthropic.com/settings/keys" target="_blank" rel="noreferrer">Crear o anular claves en Anthropic ↗</a>
        </div>
      </details>

      <h2 className="sub">1. ¿Qué mazo quieres?</h2>
      <textarea aria-label="Qué mazo quieres" rows={3} value={wish} onChange={(e) => setWish(e.target.value)} placeholder="Ej.: un mazo de dragones agresivo, algo con muchas fichas, un mazo para jugar con amigos sin combos…" />
      <div className="actions">
        <label>
          Presupuesto para comprar:{' '}
          <input type="number" min={0} step={5} value={budget} onChange={(e) => setBudget(Number(e.target.value) || 0)} className="short" /> €
        </label>
        {key ? (
          <button disabled={!wish.trim() || !!busy} onClick={() => run(async () => {
            setBusy('La IA está eligiendo comandantes…')
            setSuggested(await pickCommanders(wish, options.slice(0, 120)))
          })}>
            Que la IA me proponga comandante
          </button>
        ) : (
          <button disabled={!wish.trim()} onClick={() => copy(commanderPrompt(wish, options.slice(0, 120)), 'cmd')}>
            {copied === 'cmd' ? '¡Copiado! Pégalo en claude.ai' : 'Copiar pregunta para Claude'}
          </button>
        )}
      </div>
      {suggested && (
        <div className="cmd-grid">
          {suggested.map(({ option, why }) => (
            <button key={option.card.id} className={`cmd-card pick${commanderId === option.card.id ? ' on' : ''}`} onClick={() => setCommanderId(option.card.id)}>
              {option.card.imageNormal && <img src={option.card.imageNormal} alt="" />}
              <div className="cmd-info">
                <div className="cmd-title">
                  <ScoreBadge value={option.score} />
                  <ColorPips identity={option.card.colorIdentity} />
                </div>
                <strong>{option.card.name}</strong>
                <span className="muted small">{why}</span>
              </div>
            </button>
          ))}
        </div>
      )}

      <h2 className="sub">2. Comandante</h2>
      <select aria-label="Comandante" value={commanderId} onChange={(e) => setCommanderId(e.target.value)}>
        <option value="">Elige uno de tus comandantes…</option>
        {commander && !options.some((o) => o.card.id === commander.id) && <option value={commander.id}>{commander.name} (no lo tienes)</option>}
        {options.map((o) => (
          <option key={o.card.id} value={o.card.id}>
            {o.card.name} · {o.score}%
          </option>
        ))}
      </select>
      <p className="muted small">
        También puedes buscar cualquier comandante en <a href="#/">Comandantes</a> y pulsar «Crear con IA» en su ficha.
      </p>

      <h2 className="sub">3. Crear el mazo</h2>
      <div className="actions">
        {key ? (
          <button disabled={!commander || !!busy} onClick={() => run(async () => {
            const r = await prepare()
            setBusy('Claude está montando el mazo (tarda uno o dos minutos)…')
            setResult(await buildDeckWithAi(r))
          })}>
            Crear mazo con IA
          </button>
        ) : (
          <button disabled={!commander || !!busy} onClick={() => run(async () => {
            const r = await prepare()
            await copy(deckPrompt(r) + '\n\nResponde con la lista de cartas, una por línea, primero las que tengo y luego las que compraría, y después la estrategia.', 'deck')
          })}>
            {copied === 'deck' ? '¡Copiado! Pégalo en claude.ai' : 'Copiar instrucciones para Claude'}
          </button>
        )}
      </div>
      {!key && request && (
        <>
          <p className="muted small">
            Abre <a href="https://claude.ai/new" target="_blank" rel="noreferrer">claude.ai</a>, pega las instrucciones y copia aquí su respuesta:
          </p>
          <textarea aria-label="Respuesta de Claude" rows={6} value={pasted} onChange={(e) => setPasted(e.target.value)} placeholder="Pega aquí la respuesta de Claude" />
          <button disabled={!pasted.trim()} onClick={() => setResult(parsePastedAnswer(request, pasted))}>
            Leer respuesta
          </button>
        </>
      )}

      {busy && <Spinner text={busy} />}
      {error && <div className="alert error" role="alert">{error}</div>}

      {result && request && (
        <div className="ai-result">
          <h2 className="sub">{result.deckName}</h2>
          {result.strategy && <p>{result.strategy}</p>}
          {result.tips.length > 0 && (
            <ul>
              {result.tips.map((t, i) => (
                <li key={i}>{t}</li>
              ))}
            </ul>
          )}
          <p>
            <strong>{result.cards.length}</strong> cartas tuyas, <strong>{result.toBuy.length}</strong> para comprar ({formatMoney(buyCost)}) y{' '}
            {Object.values(basics).reduce((a, b) => a + b, 0)} tierras básicas.
          </p>
          <div className="actions">
            <button onClick={save}>Guardar mazo y editarlo</button>
          </div>
          {result.ignored.length > 0 && <p className="muted small">Cartas de la respuesta que no estaban en las listas y se han ignorado: {result.ignored.join(', ')}</p>}
          <div className="two-cols">
            <div>
              {ROLES.map((role) => {
                const list = result.cards.filter((c) => c.card.role === role)
                if (!list.length) return null
                return (
                  <div key={role} className="deck-group">
                    <h4>
                      {ROLE_LABEL[role]} ({list.length})
                    </h4>
                    <ul>
                      {list.map((c) => (
                        <li key={c.card.card.id}>
                          <CardName card={c.card.card} />
                          {c.reason && <span className="muted small"> · {c.reason}</span>}
                        </li>
                      ))}
                    </ul>
                  </div>
                )
              })}
            </div>
            <div>
              <h4>Para comprar</h4>
              {result.toBuy.length === 0 ? (
                <p className="muted">Nada: el mazo sale entero con tus cartas.</p>
              ) : (
                <table className="cards">
                  <tbody>
                    {result.toBuy.map((c) => (
                      <tr key={c.card.card.id}>
                        <td>
                          <CardName card={c.card.card} />
                          <div className="muted small">{c.reason}</div>
                        </td>
                        <td>
                          <Price card={c.card.card} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
