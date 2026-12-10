import type { CardData } from '../lib/types'
import { formatMoney } from '../lib/format'
import { Identity } from './Mana'

/** Nombre de carta con enlace a Scryfall e imagen al pasar el ratón. */
export function CardName({ card, name }: { card?: CardData; name?: string }) {
  const label = name ?? card?.name ?? ''
  if (!card) return <span>{label}</span>
  return (
    <span className="card-hover">
      <a href={card.scryfallUri} target="_blank" rel="noreferrer">
        {label}
      </a>
      {card.imageNormal && <img className="card-hover-img" src={card.imageNormal} alt="" loading="lazy" />}
    </span>
  )
}

export function ColorPips({ identity }: { identity: string[] }) {
  return <Identity colors={identity} size={18} />
}

export function Price({ card }: { card?: CardData }) {
  const p = card?.priceEur ?? card?.priceEurFoil
  return <span className="num">{p != null ? formatMoney(p) : '—'}</span>
}

export function ScoreBadge({ value }: { value: number }) {
  const cls = value >= 75 ? 'good' : value >= 55 ? 'ok' : 'low'
  return (
    <span className={`score score-${cls}`} title="Cuánto del mazo puedes montar con tus cartas">
      {value}%
    </span>
  )
}

export function Spinner({ text }: { text: string }) {
  return (
    <p className="muted">
      <span className="spinner" /> {text}
    </p>
  )
}
