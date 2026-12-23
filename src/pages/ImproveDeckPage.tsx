import { useMemo, useState } from 'react'
import { buildDeck, fitsIdentity, isBasicLand, normName, ROLE_LABEL, scoreCard, type ScoredCard } from '../lib/analysis'
import { parseDecklist, type DecklistLine } from '../lib/decklist'
import { lookupNames } from '../lib/scryfall'
import { formatMoney } from '../lib/format'
import { useApp } from '../lib/app-data'
import { whyCard } from '../lib/explain'
import { saveDeck } from '../lib/decks'
import { getTargets } from '../lib/targets'
import { countRoles, DeckInsights } from '../components/DeckInsights'
import type { CardData } from '../lib/types'
import { CardName, Price, Spinner } from '../components/CardBits'

interface Loaded {
  lines: DecklistLine[]
  byName: Map<string, CardData>
  notFound: string[]
}

const STORAGE_KEY = 'improve-deck-text'

export function ImproveDeckPage() {
  const { owned, alloc, decks } = useApp()
  const [text, setText] = useState(() => localStorage.getItem(STORAGE_KEY) ?? '')
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [commanderName, setCommanderName] = useState('')

  const ownedByName = useMemo(() => new Map(owned.map((o) => [normName(o.name), o])), [owned])

  async function analyze() {
    setBusy(true)
    setError(null)
    localStorage.setItem(STORAGE_KEY, text)
    try {
      const lines = parseDecklist(text).filter((l) => l.section !== 'side')
      if (!lines.length) throw new Error('No he encontrado cartas en la lista.')
      const byName = new Map<string, CardData>()
      const toFetch: string[] = []
      for (const l of lines) {
        const o = ownedByName.get(normName(l.name))
        if (o?.card) byName.set(normName(l.name), o.card)
        else toFetch.push(l.name)
      }
      let notFound: string[] = []
      if (toFetch.length) {
        const res = await lookupNames(toFetch)
        // Por si el nombre venía en español: la carta se encuentra por el nombre escrito y por el inglés.
        for (const [n, c] of res.found) {
          byName.set(normName(n), c)
          byName.set(normName(c.name), c)
        }
        notFound = res.notFound
      }
      setLoaded({ lines, byName, notFound })
      const cmd = lines.find((l) => l.section === 'commander') ?? lines.find((l) => byName.get(normName(l.name))?.canBeCommander)
      setCommanderName(cmd ? normName(byName.get(normName(cmd.name))?.name ?? cmd.name) : '')
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const result = useMemo(() => {
    if (!loaded || !commanderName) return null
    const commander = loaded.byName.get(commanderName)
    if (!commander) return null
    const ref = buildDeck(commander, owned) // para temas y la reserva de cartas tuyas
    const deckCards: (ScoredCard & { quantity: number })[] = []
    const seen = new Set<string>()
    for (const l of loaded.lines) {
      const c = loaded.byName.get(normName(l.name))
      if (!c || normName(c.name) === commanderName || seen.has(c.id)) continue
      seen.add(c.id)
      deckCards.push({ ...scoreCard(c, ref.themes), card: c, owned: ownedByName.get(normName(c.name)), quantity: l.quantity })
    }
    const inDeck = new Set(deckCards.map((d) => normName(d.card.name)))
    const total = deckCards.reduce((a, d) => a + d.quantity, 0) + 1
    const notOwned = deckCards.filter((d) => !d.owned && !isBasicLand(d.card))
    const offIdentity = deckCards.filter((d) => !fitsIdentity(d.card, commander.colorIdentity))

    // Cambios: tus cartas que no están en el mazo frente a las más flojas del mazo.
    const candidates = owned
      .filter((o) => o.card && o.card.commanderLegal && !isBasicLand(o.card) && fitsIdentity(o.card, commander.colorIdentity))
      .filter((o) => !inDeck.has(normName(o.name)) && normName(o.name) !== commanderName)
      .map((o) => ({ ...scoreCard(o.card!, ref.themes), card: o.card!, owned: o }))
      .filter((s) => s.role !== 'land')
      .sort((a, b) => b.score - a.score)
    // Las cartas fuera de la identidad de color son las primeras que hay que sacar.
    const offIds = new Set(offIdentity.map((d) => d.card.id))
    const weakest = deckCards
      .filter((d) => d.role !== 'land' || offIds.has(d.card.id))
      .map((d) => (offIds.has(d.card.id) ? { ...d, score: -10, reasons: ['Fuera de identidad'] } : d))
      .sort((a, b) => a.score - b.score)
    const swaps: { out: ScoredCard; in: ScoredCard }[] = []
    const used = new Set<ScoredCard>()
    // No quitamos rampa, robo, removal o barridos si el mazo va justo de ellos: solo por otra carta que haga lo mismo.
    const targets = getTargets()
    const have = countRoles(deckCards.map((d) => ({ card: d.card, name: d.card.name, qty: d.quantity })))
    const spare = (r: ScoredCard['role']) => r === 'other' || (r in targets && have[r] > targets[r as keyof typeof targets])
    for (const cand of candidates) {
      if (swaps.length >= 15) break
      // Preferimos sacar una carta del mismo rol; si no, la más floja.
      const target =
        weakest.find((w) => !used.has(w) && w.score < 0) ??
        weakest.find((w) => !used.has(w) && w.role === cand.role && cand.score > w.score + 0.5) ??
        weakest.find((w) => !used.has(w) && spare(w.role) && cand.score > w.score + 1)
      if (!target) continue
      used.add(target)
      have[target.role]--
      have[cand.role]++
      swaps.push({ out: target, in: cand })
    }
    return { commander, deckCards, total, notOwned, offIdentity, swaps }
  }, [loaded, commanderName, owned, ownedByName])

  /** Carpetas de una carta y, si no quedan copias libres, en qué mazo está. */
  const where = (s: ScoredCard) => {
    const uses = alloc.free(s.card.name) > 0 ? [] : alloc.usedBy(s.card.name)
    return [...(s.owned?.binders.map((b) => b.trim()) ?? []), ...uses.map((u) => `está en tu mazo ${decks.find((d) => d.id === u.deckId)?.name}`)].join(', ')
  }

  const commanderOptions = loaded
    ? [...new Set(loaded.lines.map((l) => loaded.byName.get(normName(l.name))))].filter((c): c is CardData => !!c?.canBeCommander)
    : []

  return (
    <section>
      <h1>Mejorar un mazo</h1>
      <p className="muted">
        Pega la lista de tu mazo (de Moxfield, Archidekt, ManaBox o en texto, una carta por línea). Te diremos qué
        cartas de tu colección lo mejoran y qué te falta para montarlo.
      </p>
      <textarea
        aria-label="Lista de tu mazo"
        rows={10}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={'1 Atraxa, Praetors\' Voice\n1 Sol Ring\n1 Arcane Signet\n…'}
      />
      <div className="actions">
        <button onClick={analyze} disabled={busy || !text.trim()}>
          Analizar mazo
        </button>
        {commanderOptions.length > 0 && (
          <label>
            Comandante:{' '}
            <select value={commanderName} onChange={(e) => setCommanderName(e.target.value)}>
              {commanderOptions.map((c) => (
                <option key={c.id} value={normName(c.name)}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {busy && <Spinner text="Buscando las cartas en Scryfall…" />}
      {error && <div className="alert error">{error}</div>}
      {loaded && loaded.notFound.length > 0 && (
        <div className="alert warn">No se han encontrado: {loaded.notFound.join(', ')}</div>
      )}
      {loaded && !result && <div className="alert warn">Elige qué carta es el comandante (debe ser una criatura legendaria).</div>}

      {result && (
        <>
          <h2 className="sub">
            Resumen: <CardName card={result.commander} /> · {result.total} cartas
          </h2>
          <div className="actions">
            <button
              onClick={() => {
                const d = saveDeck({ name: result.commander.name, commanderId: result.commander.id, commanderName: result.commander.name, cards: result.deckCards.flatMap((c) => Array<string>(c.quantity).fill(c.card.name)), source: 'importado', built: false })
                window.location.hash = `#/mazo/${d.id}`
              }}
            >
              Guardar en mis mazos
            </button>
          </div>
          <DeckInsights commander={result.commander} lines={result.deckCards.map((d) => ({ name: d.card.name, qty: d.quantity, card: d.card }))} targets={getTargets()} />
          <div className="two-cols">
            <div>
              <h2 className="sub">Cambios con cartas que ya tienes</h2>
              {result.swaps.length === 0 ? (
                <p className="muted">No vemos cambios claros con tu colección. ¡Buen mazo!</p>
              ) : (
                <table className="cards stack">
                  <thead>
                    <tr>
                      <th>Saca</th>
                      <th>Mete</th>
                      <th>Por qué</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.swaps.map((s) => (
                      <tr key={s.in.card.id}>
                        <td data-label="Saca">
                          <CardName card={s.out.card} />
                        </td>
                        <td data-label="Mete">
                          <CardName card={s.in.card} />
                          <div className="muted small">{where(s.in)}</div>
                        </td>
                        <td className="muted small" data-label="Por qué">
                          {s.out.score < 0 ? 'La otra está fuera de los colores del mazo. ' : ''}
                          {whyCard(s.in)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
            <div>
              <h2 className="sub">Cartas del mazo que no tienes ({result.notOwned.length})</h2>
              <p className="muted small">
                Coste aproximado: {formatMoney(result.notOwned.reduce((a, d) => a + (d.card.priceEur ?? 0) * d.quantity, 0))}
              </p>
              <table className="cards">
                <tbody>
                  {result.notOwned.map((d) => (
                    <tr key={d.card.id}>
                      <td>
                        {d.quantity > 1 && `${d.quantity} `}
                        <CardName card={d.card} />
                      </td>
                      <td className="muted small">{ROLE_LABEL[d.role]}</td>
                      <td>
                        <Price card={d.card} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </section>
  )
}
