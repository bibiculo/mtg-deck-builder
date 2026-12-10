import { useEffect, useRef, useState } from 'react'
import { searchCards } from '../lib/scryfall'
import type { CardData } from '../lib/types'
import { Identity } from './Mana'

/** Buscador de cualquier comandante con sugerencias mientras escribes. */
export function CommanderSearch({ big = false, placeholder = 'Escribe un comandante: Atraxa, Krenko, Edgar Markov…' }: { big?: boolean; placeholder?: string }) {
  const [q, setQ] = useState('')
  const [items, setItems] = useState<CardData[]>([])
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const [loading, setLoading] = useState(false)
  const timer = useRef<number | undefined>(undefined)

  useEffect(() => {
    window.clearTimeout(timer.current)
    const term = q.trim()
    if (term.length < 2) {
      setItems([])
      return
    }
    timer.current = window.setTimeout(async () => {
      setLoading(true)
      try {
        const safe = term.replace(/["\\]/g, '')
        const res = await searchCards(`is:commander legal:commander game:paper name:"${safe}"`)
        setItems(res.slice(0, 8))
        setActive(0)
        setOpen(true)
      } catch {
        setItems([])
      } finally {
        setLoading(false)
      }
    }, 450)
    return () => window.clearTimeout(timer.current)
  }, [q])

  const go = (c: CardData) => {
    setOpen(false)
    setQ('')
    window.location.hash = `#/comandante/${c.id}`
  }

  return (
    <div className={`cmd-search${big ? ' big' : ''}`}>
      <input
        type="search"
        value={q}
        placeholder={placeholder}
        onChange={(e) => setQ(e.target.value)}
        onFocus={() => items.length && setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') setActive((a) => Math.min(a + 1, items.length - 1))
          else if (e.key === 'ArrowUp') setActive((a) => Math.max(a - 1, 0))
          else if (e.key === 'Enter' && items[active]) go(items[active])
        }}
        aria-label="Buscar comandante"
      />
      {loading && <span className="spinner search-spin" />}
      {open && items.length > 0 && (
        <ul className="suggest" role="listbox">
          {items.map((c, i) => (
            <li key={c.id} className={i === active ? 'on' : ''} onMouseDown={() => go(c)} onMouseEnter={() => setActive(i)}>
              {c.imageSmall && <img src={c.imageSmall.replace('/small/', '/art_crop/')} alt="" />}
              <span className="suggest-name">{c.name}</span>
              <Identity colors={c.colorIdentity} size={16} />
            </li>
          ))}
        </ul>
      )}
      {open && !loading && q.trim().length >= 2 && items.length === 0 && <div className="suggest empty">No hay comandantes con ese nombre.</div>}
    </div>
  )
}
