import { useEffect, useId, useRef, useState } from 'react'
import { suggestCards } from '../lib/scryfall'
import type { CardData } from '../lib/types'
import { Identity } from './Mana'

interface Props {
  onPick: (c: CardData) => void
  label: string
  placeholder: string
  /** Filtro de Scryfall: por defecto, cualquier carta en papel. */
  filter?: string
  empty?: string
  big?: boolean
}

/** Buscador de cartas con sugerencias mientras escribes, en inglés o en español. */
export function CardSearch({ onPick, label, placeholder, filter, empty = 'No hay cartas con ese nombre.', big = false }: Props) {
  const [q, setQ] = useState('')
  const [items, setItems] = useState<CardData[]>([])
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const [state, setState] = useState<'idle' | 'loading' | 'error'>('idle')
  const timer = useRef<number | undefined>(undefined)
  const turn = useRef(0)
  const id = useId()

  useEffect(() => () => window.clearTimeout(timer.current), [])

  function type(value: string) {
    setQ(value)
    window.clearTimeout(timer.current)
    const mine = ++turn.current
    if (value.trim().length < 2) {
      setItems([])
      setOpen(false)
      setState('idle')
      return
    }
    setState('loading')
    timer.current = window.setTimeout(async () => {
      try {
        const res = await suggestCards(value, filter)
        if (mine !== turn.current) return
        setItems(res)
        setState('idle')
      } catch {
        if (mine !== turn.current) return
        setItems([])
        setState('error')
      }
      setActive(0)
      setOpen(true)
    }, 450)
  }

  const pick = (c: CardData) => {
    turn.current++
    setOpen(false)
    setQ('')
    setItems([])
    onPick(c)
  }

  const showList = open && items.length > 0
  return (
    <div className={`cmd-search${big ? ' big' : ''}`}>
      <input
        type="search"
        role="combobox"
        aria-label={label}
        aria-expanded={showList}
        aria-controls={id}
        aria-autocomplete="list"
        aria-activedescendant={showList ? `${id}-${active}` : undefined}
        autoComplete="off"
        value={q}
        placeholder={placeholder}
        onChange={(e) => type(e.target.value)}
        onFocus={() => items.length && setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault()
            setActive((a) => Math.min(a + 1, items.length - 1))
          } else if (e.key === 'ArrowUp') {
            e.preventDefault()
            setActive((a) => Math.max(a - 1, 0))
          } else if (e.key === 'Escape') setOpen(false)
          else if (e.key === 'Enter') {
            e.preventDefault()
            if (showList && items[active]) pick(items[active])
          }
        }}
      />
      {state === 'loading' && <span className="spinner search-spin" />}
      <ul className="suggest" role="listbox" id={id} aria-label={label} hidden={!showList}>
        {items.map((c, i) => (
          <li key={c.id} id={`${id}-${i}`} role="option" aria-selected={i === active} className={i === active ? 'on' : ''} onMouseDown={() => pick(c)} onMouseEnter={() => setActive(i)}>
            {c.imageSmall && <img src={c.imageSmall} alt="" loading="lazy" />}
            <span className="suggest-name">
              {c.name}
              {c.printedName && c.printedName !== c.name && <span className="muted small"> · {c.printedName}</span>}
            </span>
            <Identity colors={c.colorIdentity} size={16} />
          </li>
        ))}
      </ul>
      {open && state !== 'loading' && q.trim().length >= 2 && items.length === 0 && (
        <div className="suggest empty" role="status">
          {state === 'error' ? 'Scryfall no responde ahora mismo. Prueba en un momento.' : empty}
        </div>
      )}
    </div>
  )
}
