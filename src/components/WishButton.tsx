import { useEffect, useState } from 'react'
import type { CardData } from '../lib/types'
import { toast } from '../lib/toast'
import { addWish, isWished, removeWish } from '../lib/wishlist'

/** Botón para añadir o quitar una carta de la lista de deseos. */
export function WishButton({ card }: { card: CardData }) {
  const [on, setOn] = useState(() => isWished(card.name))
  useEffect(() => {
    const sync = () => setOn(isWished(card.name))
    window.addEventListener('wishlist-change', sync)
    return () => window.removeEventListener('wishlist-change', sync)
  }, [card.name])
  return (
    <button
      className={`wish${on ? ' on' : ''}`}
      aria-pressed={on}
      aria-label={on ? `Quitar ${card.name} de deseos` : `Añadir ${card.name} a deseos`}
      title={on ? 'Quitar de la lista de deseos' : 'Añadir a la lista de deseos'}
      onClick={(e) => {
        e.stopPropagation()
        if (on) removeWish(card.name)
        else addWish(card)
        toast(on ? `${card.name} quitada de deseos` : `${card.name} añadida a deseos`)
      }}
    >
      {on ? '♥ En deseos' : '♡ Deseos'}
    </button>
  )
}
