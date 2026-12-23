import type { SavedDeck } from './decks'

/** Un mazo dentro de un enlace: todo va en la propia dirección, sin servidor. */
export interface SharedDeck {
  name: string
  commanderName: string
  partnerName?: string
  companionName?: string
  cards: string[]
}

async function pipe(data: Uint8Array<ArrayBuffer>, t: CompressionStream | DecompressionStream): Promise<Uint8Array<ArrayBuffer>> {
  return new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(t)).arrayBuffer())
}

export async function encodeDeck(d: SharedDeck | SavedDeck): Promise<string> {
  const counts = new Map<string, number>()
  for (const c of d.cards) counts.set(c, (counts.get(c) ?? 0) + 1)
  // Primera línea: versión y nombre; segunda: comandante; luego las cartas, con la cantidad solo si no es 1.
  const text = [`1|${d.name.replace(/\n/g, ' ')}`, [d.commanderName, d.partnerName ?? '', d.companionName ?? ''].join('|'), ...[...counts].map(([n, q]) => (q > 1 ? `${q}|${n}` : n))].join('\n')
  const z = await pipe(new TextEncoder().encode(text), new CompressionStream('deflate-raw'))
  return btoa(String.fromCharCode(...z)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export async function decodeDeck(code: string): Promise<SharedDeck> {
  const bin = atob(code.replace(/-/g, '+').replace(/_/g, '/'))
  const text = new TextDecoder().decode(await pipe(Uint8Array.from(bin, (c) => c.charCodeAt(0)), new DecompressionStream('deflate-raw')))
  const [head, cmd, ...rest] = text.split('\n')
  if (!head.startsWith('1|') || !cmd) throw new Error('Enlace no válido')
  const [commanderName, partnerName, companionName] = cmd.split('|')
  const cards = rest.flatMap((l) => {
    const m = l.match(/^(\d{1,3})\|(.+)$/)
    return m ? Array<string>(Math.min(Number(m[1]), 100)).fill(m[2]) : l ? [l] : []
  })
  if (cards.length > 250) throw new Error('Enlace no válido')
  return { name: head.slice(2, 122), commanderName, partnerName: partnerName || undefined, companionName: companionName || undefined, cards }
}

export const shareUrl = (code: string) => `${location.origin}${location.pathname}#/ver/${code}`
