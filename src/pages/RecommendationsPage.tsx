import { useEffect, useMemo, useState } from 'react'
import { buildDeck } from '../lib/analysis'
import { keyCardsToGet, recommendCommanders } from '../lib/recommend'
import { useApp } from '../lib/app-data'
import type { CardData } from '../lib/types'
import { CardName, ColorPips, Price, ScoreBadge, Spinner } from '../components/CardBits'
import { WishButton } from '../components/WishButton'
import { artCrop } from '../components/Mana'

type Rec = Awaited<ReturnType<typeof recommendCommanders>>
type Key = Awaited<ReturnType<typeof keyCardsToGet>>

export function RecommendationsPage() {
  const { owned } = useApp()
  const [attempt, setAttempt] = useState(0)
  const [recs, setRecs] = useState<Rec | null>(null)
  const [keys, setKeys] = useState<Key | null>(null)
  const [error, setError] = useState<string | null>(null)

  const bestOwned = useMemo(() => {
    const seen = new Set<string>()
    return owned
      .filter((o) => o.card?.canBeCommander)
      .filter((o) => (seen.has(o.card!.oracleId) ? false : (seen.add(o.card!.oracleId), true)))
      .map((o) => ({ card: o.card!, score: buildDeck(o.card!, owned).buildScore }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 4)
      .map((x) => x.card)
  }, [owned])

  useEffect(() => {
    let alive = true
    recommendCommanders(owned)
      .then(async (r) => {
        if (!alive) return
        setRecs(r)
        const targets: CardData[] = [...bestOwned, ...r.slice(0, 3).map((x) => x.commander)]
        const k = await keyCardsToGet(targets, owned)
        if (alive) setKeys(k)
      })
      .catch((e) => alive && setError(String(e.message ?? e)))
    return () => {
      alive = false
    }
  }, [owned, bestOwned, attempt])

  return (
    <section>
      <h1>Ideas para tu colección</h1>
      {error && (
        <div className="alert error" role="alert">
          <span>{error}</span>
          <button onClick={() => { setError(null); setAttempt((n) => n + 1) }}>Reintentar</button>
        </div>
      )}

      <h2 className="sub">Comandantes que no tienes y encajan con tu colección</h2>
      <p className="muted">
        De los comandantes más jugados, los que más cartas tuyas aprovecharían. Solo tendrías que conseguir el
        comandante y unas pocas cartas.
      </p>
      {error && !recs ? null : !recs ? (
        <Spinner text="Buscando entre los comandantes más jugados…" />
      ) : (
        <div className="cmd-grid">
          {recs.map(({ commander, deck }) => (
            <a key={commander.id} className="cmd-card" href={`#/comandante/${commander.id}`}>
              {commander.imageNormal ? <img src={artCrop(commander.imageNormal)!} alt={commander.name} loading="lazy" /> : <div className="noimg">{commander.name}</div>}
              <div className="cmd-info">
                <div className="cmd-title">
                  <ScoreBadge value={deck.buildScore} />
                  <ColorPips identity={commander.colorIdentity} />
                  <Price card={commander} />
                </div>
                <strong>{commander.name}</strong>
                <span className="muted small">{deck.poolSize} cartas tuyas encajan</span>
                {commander.artist && <span className="credit">Arte: {commander.artist}</span>}
              </div>
            </a>
          ))}
        </div>
      )}

      <h2 className="sub">Cartas clave que te conviene conseguir</h2>
      <p className="muted">
        Cartas que te faltan y mejorarían varios de tus mejores mazos a la vez
        {bestOwned.length > 0 && ` (${bestOwned.map((c) => c.name).join(', ')} y los comandantes recomendados)`}.
      </p>
      {error && !keys ? null : !keys ? (
        <Spinner text="Calculando…" />
      ) : (
        <table className="cards stack">
          <thead>
            <tr>
              <th>Carta</th>
              <th>Mejora</th>
              <th className="num">Precio</th>
              <th><span className="sr">Deseos</span></th>
            </tr>
          </thead>
          <tbody>
            {keys.map((k) => (
              <tr key={k.card.id}>
                <td className="cell-main">
                  <CardName card={k.card} />
                </td>
                <td className="muted small" data-label="Mejora">{k.for.join(', ')}</td>
                <td className="num" data-label="Precio">
                  <Price card={k.card} />
                </td>
                <td className="row-actions">
                  <WishButton card={k.card} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  )
}
