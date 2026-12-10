import Anthropic from '@anthropic-ai/sdk'
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod'
import { z } from 'zod'
import { isBasicLand, normName, ROLE_LABEL, ROLE_TARGET, type ScoredCard } from './analysis'
import type { CardData } from './types'

/**
 * Asistente de IA (Claude). La clave de API la pone la persona en la web y se guarda solo en su navegador.
 * Si no hay clave, se puede copiar el mismo texto y pegarlo en claude.ai.
 */
const KEY_STORAGE = 'anthropic-api-key'
const MODEL = 'claude-opus-5-5'

export const getApiKey = () => localStorage.getItem(KEY_STORAGE) ?? ''
export const setApiKey = (k: string) => (k ? localStorage.setItem(KEY_STORAGE, k.trim()) : localStorage.removeItem(KEY_STORAGE))

function client() {
  const apiKey = getApiKey()
  if (!apiKey) throw new Error('Falta la clave de Claude. Añádela en Ajustes de IA.')
  return new Anthropic({ apiKey, dangerouslyAllowBrowser: true })
}

const short = (t: string, n = 140) => (t.length > n ? t.slice(0, n - 1) + '…' : t).replace(/\n/g, ' / ')

function cardLine(s: ScoredCard): string {
  return `${s.card.name} | ${ROLE_LABEL[s.role]} | ${s.card.typeLine} | ${s.card.manaCost || '-'} | ${short(s.card.oracleText ?? '')}`
}

/* -------------------------- Elegir comandante -------------------------- */

const CommanderPick = z.object({
  picks: z.array(z.object({ name: z.string(), why: z.string() })),
})

export interface CommanderOption {
  card: CardData
  score: number
  owned: boolean
}

export function commanderPrompt(wish: string, options: CommanderOption[]): string {
  return `Eres un experto en Magic: The Gathering formato Commander. Responde en español.
La persona quiere: "${wish}"

Comandantes posibles (nombre | colores | % que puede montar con su colección | ¿lo tiene? | texto):
${options
  .map((o) => `${o.card.name} | ${o.card.colorIdentity.join('') || 'C'} | ${o.score}% | ${o.owned ? 'sí' : 'no'} | ${short(o.card.oracleText ?? '', 200)}`)
  .join('\n')}

Elige los 3 comandantes de la lista que mejor encajan con lo que quiere, priorizando los que ya tiene y los de mayor %. Usa los nombres exactos de la lista y explica en una o dos frases por qué.`
}

export async function pickCommanders(wish: string, options: CommanderOption[]) {
  const res = await client().messages.parse({
    model: MODEL,
    max_tokens: 4000,
    output_config: { effort: 'low', format: zodOutputFormat(CommanderPick) },
    messages: [{ role: 'user', content: commanderPrompt(wish, options) }],
  })
  const byName = new Map(options.map((o) => [normName(o.card.name), o]))
  return (res.parsed_output?.picks ?? [])
    .map((p) => ({ option: byName.get(normName(p.name)), why: p.why }))
    .filter((p): p is { option: CommanderOption; why: string } => !!p.option)
}

/* ---------------------------- Montar el mazo ---------------------------- */

const DeckPlan = z.object({
  deckName: z.string(),
  strategy: z.string(),
  cards: z.array(z.object({ name: z.string(), reason: z.string() })),
  toBuy: z.array(z.object({ name: z.string(), reason: z.string() })),
  tips: z.array(z.string()),
})

export interface AiDeckRequest {
  commander: CardData
  /** Cartas tuyas que caben en la identidad del comandante, ya puntuadas. */
  pool: ScoredCard[]
  /** Cartas que no tienes y que podrías comprar. */
  buyable: ScoredCard[]
  wish: string
  budgetEur: number
}

export function deckPrompt(r: AiDeckRequest): string {
  const nonbasicPool = r.pool.filter((s) => !isBasicLand(s.card)).slice(0, 350)
  return `Eres un experto en Magic: The Gathering formato Commander (100 cartas, singleton). Responde en español.

Comandante: ${r.commander.name} (${r.commander.colorIdentity.join('') || 'incoloro'})
Texto: ${r.commander.oracleText}
Lo que quiere la persona: "${r.wish || 'el mazo más fuerte y divertido posible con lo que tiene'}"
Presupuesto para comprar cartas nuevas: ${r.budgetEur} €

CARTAS QUE YA TIENE (nombre | rol | tipo | coste | texto), ordenadas de más a menos prometedoras:
${nonbasicPool.map(cardLine).join('\n')}

CARTAS QUE PODRÍA COMPRAR (nombre | rol | tipo | coste | texto | precio):
${r.buyable.map((s) => `${cardLine(s)} | ${s.card.priceEur ?? '?'} €`).join('\n')}

Monta el mazo:
- "cards": entre 55 y 65 cartas de las que YA TIENE (no tierras básicas). Usa los nombres exactos de la lista.
- Incluye unas ${ROLE_TARGET.ramp} de rampa, ${ROLE_TARGET.draw} de robo, ${ROLE_TARGET.removal} de removal y ${ROLE_TARGET.wipe} barridos, y las tierras no básicas útiles de la lista.
- "toBuy": como mucho 10 cartas de la lista de compra que más mejoran el mazo, sin pasar del presupuesto (puede quedar vacío).
- Las tierras básicas las añade la web hasta llegar a 100; no las pongas.
- "strategy": 3 o 4 frases sobre cómo se juega el mazo. "tips": 3 consejos cortos de juego.
- "reason": una frase corta por carta.`
}

export interface AiDeckResult {
  deckName: string
  strategy: string
  tips: string[]
  cards: { card: ScoredCard; reason: string }[]
  toBuy: { card: ScoredCard; reason: string }[]
  ignored: string[]
}

export function resolvePlan(r: AiDeckRequest, plan: z.infer<typeof DeckPlan>): AiDeckResult {
  const own = new Map(r.pool.map((s) => [normName(s.card.name), s]))
  const buy = new Map(r.buyable.map((s) => [normName(s.card.name), s]))
  const seen = new Set<string>()
  const ignored: string[] = []
  const pick = (list: { name: string; reason: string }[], from: Map<string, ScoredCard>) =>
    list.flatMap((c) => {
      const k = normName(c.name)
      const s = from.get(k)
      if (!s || seen.has(k)) {
        if (!s) ignored.push(c.name)
        return []
      }
      seen.add(k)
      return [{ card: s, reason: c.reason }]
    })
  return {
    deckName: plan.deckName,
    strategy: plan.strategy,
    tips: plan.tips,
    cards: pick(plan.cards, own),
    toBuy: pick(plan.toBuy, buy),
    ignored,
  }
}

export async function buildDeckWithAi(r: AiDeckRequest): Promise<AiDeckResult> {
  const msg = await client().messages.parse({
    model: MODEL,
    max_tokens: 16000,
    output_config: { effort: 'medium', format: zodOutputFormat(DeckPlan) },
    messages: [{ role: 'user', content: deckPrompt(r) }],
  })
  if (msg.stop_reason === 'refusal') throw new Error('La IA no ha podido responder a esta petición.')
  if (!msg.parsed_output) throw new Error('La respuesta de la IA no tenía el formato esperado. Prueba otra vez.')
  return resolvePlan(r, msg.parsed_output)
}

/** Lee una respuesta pegada desde claude.ai (lista de cartas, una por línea). */
export function parsePastedAnswer(r: AiDeckRequest, text: string): AiDeckResult {
  const own = new Map(r.pool.map((s) => [normName(s.card.name), s]))
  const buy = new Map(r.buyable.map((s) => [normName(s.card.name), s]))
  const result: AiDeckResult = { deckName: `Mazo de ${r.commander.name}`, strategy: '', tips: [], cards: [], toBuy: [], ignored: [] }
  const seen = new Set<string>()
  for (const raw of text.split(/\r?\n/)) {
    const name = raw.replace(/^[-*•\s]*(\d+\s*x?\s+)?/i, '').replace(/\s*[:–—]\s.*$/, '').replace(/\s+-\s.*$/, '').replace(/\*\*/g, '').trim()
    const k = normName(name)
    if (!name || seen.has(k)) continue
    seen.add(k)
    const o = own.get(k)
    const b = buy.get(k)
    if (o) result.cards.push({ card: o, reason: '' })
    else if (b) result.toBuy.push({ card: b, reason: '' })
    else if (name.length < 60 && !/[.!?]$/.test(name)) result.ignored.push(name)
  }
  return result
}
