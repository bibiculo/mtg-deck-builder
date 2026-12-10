import { useEffect, useMemo, useState } from 'react'
import { buildDeck } from '../lib/analysis'
import { keyCardsToGet, recommendCommanders } from '../lib/recommend'
import type { CardData, OwnedCard } from '../lib/types'
import { CardName, ColorPips, Price, ScoreBadge, Spinner } from '../components/CardBits'
import { artCrop } from '../components/Mana'

type Rec = Awaited<ReturnType<typeof recommendCommanders>>
type Key = Awaited<ReturnType<typeof keyCardsToGet>>

export function RecommendationsPage({ owned }: { owned: OwnedCard[] }) {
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
  }, [owned, bestOwned])

  return (
    <section>
      <h2>Ideas para tu colección</h2>
      {error && <div className="alert error">{error}</div>}

      <h3>Comandantes que no tienes y encajan con tu colección</h3>
      <p className="muted">
        De los comandantes más jugados, los que más cartas tuyas aprovecharían. Solo tendrías que conseguir el
        comandante y unas pocas cartas.
      </p>
      {!recs ? (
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
              </div>
            </a>
          ))}
        </div>
      )}

      <h3>Cartas clave que te conviene conseguir</h3>
      <p className="muted">
        Cartas que te faltan y mejorarían varios de tus mejores mazos a la vez
        {bestOwned.length > 0 && ` (${bestOwned.map((c) => c.name).join(', ')} y los comandantes recomendados)`}.
      </p>
      {!keys ? (
        <Spinner text="Calculando…" />
      ) : (
        <table className="cards">
          <thead>
            <tr>
              <th>Carta</th>
              <th>Mejora</th>
              <th className="num">Precio</th>
            </tr>
          </thead>
          <tbody>
            {keys.map((k) => (
              <tr key={k.card.id}>
                <td>
                  <CardName card={k.card} />
                </td>
                <td className="muted small">{k.for.join(', ')}</td>
                <td>
                  <Price card={k.card} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  )
}
