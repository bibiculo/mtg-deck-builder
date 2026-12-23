import { normName } from './names'
import { getTargets, ROLE_TARGET, type RoleTargets } from './targets'
import type { CardData, OwnedCard } from './types'

export { normName, ROLE_TARGET }

/* ------------------------------------------------------------------ */
/* Roles: para qué sirve una carta dentro de un mazo de Commander.     */
/* ------------------------------------------------------------------ */

export type Role = 'land' | 'ramp' | 'draw' | 'removal' | 'wipe' | 'other'

export const ROLE_LABEL: Record<Role, string> = {
  land: 'Tierras',
  ramp: 'Rampa',
  draw: 'Robo',
  removal: 'Removal',
  wipe: 'Barridos',
  other: 'Sinergia y amenazas',
}

const RE_WIPE =
  /(destroy|exile) (all|each) (other )?(creatures|nonland permanents|permanents|artifacts|enchantments|nontoken creatures|creatures your opponents control)|all (other )?creatures get -\d+\/-\d+|deals? \d+ damage to each (creature|other creature)|each player sacrifices (all|\w+ )?(creatures|permanents)|return all (nonland permanents|creatures) to their owners' hands/i
const RE_REMOVAL =
  /(destroy|exile) (up to (one|two|three) )?target (\w+ )?(creature|permanent|artifact|enchantment|planeswalker|nonland permanent|spell)|return target (\w+ )?(creature|nonland permanent|permanent) to its owner's hand|counter target (\w+ )?spell|deals? (\w+|x) damage to (any target|target creature|target (creature or )?planeswalker)|target creature gets -\d+\/-\d+|target creature (you control )?fights|target player sacrifices|each opponent sacrifices/i
const RE_RAMP =
  /\{T\}(, [^:]+)?: Add |add (one|two|three) mana|add \{|search your library for (a|up to (one|two|three)) (basic )?(\w+ )?lands? cards?.{0,80}onto the battlefield|put (a|up to one) (basic )?land card from your hand onto the battlefield|you may play (an )?additional land|lands you control (tap for|have)/i
const RE_DRAW =
  /draws? (a|two|three|four|x|\w+) cards?|draw cards equal|look at the top \w+ cards of your library\. put (one|two|\w+) of them into your hand|exile the top (card|\w+ cards) of your library\. (until|you may play|you may cast)|impulse/i

const roleMemo = new WeakMap<CardData, Role>()

export function roleOf(card: CardData): Role {
  let r = roleMemo.get(card)
  if (!r) {
    r = computeRole(card)
    roleMemo.set(card, r)
  }
  return r
}

function computeRole(card: CardData): Role {
  const front = card.frontType || card.typeLine
  if (/\bLand\b/.test(front)) return 'land'
  const t = card.oracleText ?? ''
  if (RE_WIPE.test(t)) return 'wipe'
  if (RE_RAMP.test(t) && !/Creature/.test(front)) return 'ramp'
  if (RE_REMOVAL.test(t)) return 'removal'
  if (RE_RAMP.test(t)) return 'ramp' // criaturas de maná
  if (RE_DRAW.test(t)) return 'draw'
  return 'other'
}

/* ------------------------------------------------------------------ */
/* Temas: de qué va un comandante y qué cartas encajan con él.         */
/* ------------------------------------------------------------------ */

export interface Theme {
  id: string
  label: string
  /** Si el texto del comandante encaja, el comandante tiene este tema. */
  commander: RegExp
  /** Si la carta encaja (texto o tipo), tiene sinergia con este tema. */
  card: (c: CardData) => boolean
  /** Fragmento de búsqueda de Scryfall para encontrar cartas del tema. */
  query: string
}

const text = (re: RegExp) => (c: CardData) => re.test(c.oracleText ?? '')
const typeOrText = (typeRe: RegExp, textRe: RegExp) => (c: CardData) =>
  typeRe.test(c.typeLine) || textRe.test(c.oracleText ?? '')

export const THEMES: Theme[] = [
  { id: 'tokens', label: 'Fichas', commander: /token/i, card: text(/create[^.]*token|tokens? you control/i), query: '(o:"create" o:token)' },
  { id: 'counters', label: 'Contadores +1/+1', commander: /\+1\/\+1 counter|proliferate/i, card: text(/\+1\/\+1 counter|proliferate/i), query: '(o:"+1/+1 counter" or o:proliferate)' },
  { id: 'graveyard', label: 'Cementerio', commander: /graveyard|mill/i, card: text(/from (your|a) graveyard|mills?\b|into your graveyard|surveil|dredge/i), query: '(o:"from your graveyard" or o:mill or o:surveil)' },
  { id: 'artifacts', label: 'Artefactos', commander: /artifact/i, card: typeOrText(/Artifact/, /artifact/i), query: '(t:artifact or o:artifact)' },
  { id: 'enchantments', label: 'Encantamientos', commander: /enchantment|aura/i, card: typeOrText(/Enchantment/, /enchantment/i), query: '(t:enchantment or o:enchantment)' },
  { id: 'spells', label: 'Instantáneos y conjuros', commander: /instant|sorcery|noncreature spell/i, card: typeOrText(/Instant|Sorcery/, /instant or sorcery|noncreature spell|magecraft|prowess/i), query: '(t:instant or t:sorcery or o:"instant or sorcery")' },
  { id: 'lifegain', label: 'Ganar vidas', commander: /gain(s)? (\w+ )?life|lifelink|you gain life/i, card: (c) => /gain(s)? (\w+ )?life|you gain life/i.test(c.oracleText ?? '') || c.keywords?.includes('Lifelink'), query: '(o:"gain" o:"life" or keyword:lifelink)' },
  { id: 'sacrifice', label: 'Sacrificio', commander: /sacrifice|dies/i, card: text(/sacrifice (a|another|an)|whenever .* dies|when .* dies/i), query: '(o:"sacrifice a" or o:"sacrifice another" or o:dies)' },
  { id: 'landfall', label: 'Tierras (landfall)', commander: /landfall|lands? enters|additional land|land cards?/i, card: text(/landfall|lands? (enters|you control enters)|additional land|search your library for .{0,30}land/i), query: '(o:landfall or o:"additional land" or (o:search o:land o:battlefield))' },
  { id: 'voltron', label: 'Equipos y auras', commander: /equip|equipped|enchanted creature|aura|attached/i, card: typeOrText(/Equipment|Aura/, /equipped creature|enchanted creature|equip \{/i), query: '(t:equipment or t:aura)' },
  { id: 'flying', label: 'Voladores', commander: /flying/i, card: (c) => c.keywords?.includes('Flying') || /creatures? with flying/i.test(c.oracleText ?? ''), query: 'keyword:flying' },
  { id: 'wheels', label: 'Robar y descartar', commander: /whenever (you|a player|an opponent) draws?|discard/i, card: text(/whenever (you|a player|an opponent) draws?|discards?|each player draws/i), query: '(o:"whenever you draw" or o:"each player draws" or o:discard)' },
  { id: 'legends', label: 'Legendarios', commander: /legendary/i, card: typeOrText(/Legendary/, /legendary/i), query: 't:legendary' },
  { id: 'combat', label: 'Combate', commander: /whenever .{0,40}attacks|combat damage to a player|attacking creatures/i, card: (c) => /whenever .{0,40}attacks|combat damage to a player|attacking creatures|extra combat/i.test(c.oracleText ?? '') || (c.keywords ?? []).some((k) => ['Haste', 'Double strike', 'Menace', 'Trample'].includes(k)), query: '(o:attacks or keyword:haste or o:"extra combat")' },
  { id: 'blink', label: 'Parpadeo (ETB)', commander: /exile .{0,60}return (it|them|that card|those cards) to the battlefield|whenever (another|a) (nontoken )?creature enters/i, card: text(/exile .{0,60}return (it|them|that card|those cards) to the battlefield|when .{0,40} enters/i), query: '(o:"return it to the battlefield" or o:"return that card to the battlefield")' },
  { id: 'copy', label: 'Copias y clones', commander: /copy|copies/i, card: text(/copy (target|that|it)|copies of|create a token that's a copy/i), query: '(o:"copy target" or o:"token that\'s a copy")' },
]

/** Tipos de criatura habituales en mazos tribales (singular → plural en inglés). */
const TRIBES: Record<string, string> = {
  Angel: 'Angels', Assassin: 'Assassins', Bird: 'Birds', Cat: 'Cats', Cleric: 'Clerics', Demon: 'Demons', Detective: 'Detectives',
  Dinosaur: 'Dinosaurs', Dog: 'Dogs', Dragon: 'Dragons', Druid: 'Druids', Dwarf: 'Dwarves', Elder: 'Elders', Eldrazi: 'Eldrazi', Elemental: 'Elementals',
  Elf: 'Elves', Faerie: 'Faeries', Giant: 'Giants', Goblin: 'Goblins', Horror: 'Horrors', Human: 'Humans', Hydra: 'Hydras', Insect: 'Insects',
  Knight: 'Knights', Merfolk: 'Merfolk', Ninja: 'Ninjas', Phyrexian: 'Phyrexians', Pirate: 'Pirates', Rat: 'Rats', Rogue: 'Rogues', Samurai: 'Samurai',
  Shapeshifter: 'Shapeshifters', Skeleton: 'Skeletons', Sliver: 'Slivers', Snake: 'Snakes', Soldier: 'Soldiers', Spider: 'Spiders', Spirit: 'Spirits',
  Squirrel: 'Squirrels', Treefolk: 'Treefolk', Vampire: 'Vampires', Warrior: 'Warriors', Werewolf: 'Werewolves', Wizard: 'Wizards', Wolf: 'Wolves',
  Zombie: 'Zombies', Hobbit: 'Hobbits', Beast: 'Beasts', Dalek: 'Daleks', Myr: 'Myr', Thopter: 'Thopters', Fungus: 'Fungi', Kithkin: 'Kithkin',
}

function tribalThemes(commander: CardData): Theme[] {
  const out: Theme[] = []
  const t = commander.oracleText ?? ''
  for (const [single, plural] of Object.entries(TRIBES)) {
    const re = new RegExp(`\\b(${single}|${plural})\\b`)
    if (!re.test(t)) continue
    out.push({
      id: `tribe:${single}`,
      label: `Tribal: ${plural}`,
      commander: re,
      card: (c) => new RegExp(`\\b${single}\\b`).test(c.typeLine) || re.test(c.oracleText ?? '') || (c.keywords ?? []).includes('Changeling'),
      query: `(t:${single.toLowerCase()} or keyword:changeling)`,
    })
  }
  return out
}

/** Temas de un comandante (a partir de su texto de reglas). */
export function commanderThemes(commander: CardData): Theme[] {
  const t = commander.oracleText ?? ''
  const tribes = tribalThemes(commander)
  const base = THEMES.filter((th) => th.commander.test(t))
  // "legendary" solo cuenta si el comandante habla de otras cartas legendarias.
  return [...tribes, ...base.filter((th) => th.id !== 'legends' || /legendary (creatures|spells|permanents)/i.test(t))]
}

/* ------------------------------------------------------------------ */
/* Puntuación de cartas y construcción automática de mazos.            */
/* ------------------------------------------------------------------ */

export const isBasicLand = (c: CardData) => /Basic/.test(c.typeLine) && /Land/.test(c.typeLine)

export function fitsIdentity(card: CardData, identity: string[]): boolean {
  return card.colorIdentity.every((c) => identity.includes(c))
}

export interface ScoredCard {
  card: CardData
  owned?: OwnedCard
  role: Role
  score: number
  reasons: string[]
}

/** Popularidad global (0..1) a partir del ranking de EDHREC que publica Scryfall. */
export function popularity(card: CardData): number {
  if (card.edhrecRank == null) return 0
  return Math.max(0, 1 - card.edhrecRank / 15000)
}

const themeMemo = new WeakMap<CardData, Map<string, boolean>>()

/** th.card(card) con memoria: así puntuar cientos de comandantes sobre miles de cartas es rápido. */
export function matchesTheme(th: Theme, card: CardData): boolean {
  let m = themeMemo.get(card)
  if (!m) {
    m = new Map()
    themeMemo.set(card, m)
  }
  let v = m.get(th.id)
  if (v === undefined) {
    v = !!th.card(card)
    m.set(th.id, v)
  }
  return v
}

export function scoreCard(
  card: CardData,
  themes: Theme[],
): { score: number; role: Role; reasons: string[] } {
  const role = roleOf(card)
  const reasons: string[] = []
  let synergy = 0
  for (const th of themes) {
    if (matchesTheme(th, card)) {
      synergy++
      reasons.push(th.label)
    }
  }
  let score = Math.min(synergy, 2) * 1.5 + popularity(card)
  if (role !== 'other' && role !== 'land') score += 0.4
  return { score, role, reasons }
}

export interface BuiltDeck {
  commander: CardData
  /** Segundo comandante (compañero, trasfondo…), si lo hay. */
  partner?: CardData
  targets: RoleTargets
  themes: Theme[]
  /** Cartas no básicas elegidas (sin el comandante). */
  cards: ScoredCard[]
  /** Tierras básicas añadidas para llegar a 99. */
  basics: Record<string, number>
  roleCounts: Record<Role, number>
  /** Huecos que no se han podido llenar con cartas tuyas. */
  missingSlots: number
  /** 0..100: cuánto se puede montar con lo que tienes. */
  buildScore: number
  /** De dónde sale la puntuación: cartas (40), encaje (35) y roles (25). */
  parts: { completeness: number; quality: number; roles: number }
  /** Cartas tuyas que encajan (identidad de color) aunque no entren en el mazo. */
  poolSize: number
}

const BASIC_FOR: Record<string, string> = { W: 'Plains', U: 'Island', B: 'Swamp', R: 'Mountain', G: 'Forest' }

function maxNonbasicLands(identitySize: number) {
  if (identitySize <= 1) return 10
  if (identitySize === 2) return 16
  return 22
}

/** Tus cartas que caben en la identidad del comandante, puntuadas y ordenadas de mejor a peor. */
export function scorePool(
  commander: CardData,
  owned: OwnedCard[],
  themes: Theme[] = commanderThemes(commander),
  commanders: CardData[] = [commander],
): ScoredCard[] {
  const cmdNames = new Set(commanders.map((c) => normName(c.name)))
  const pool: ScoredCard[] = []
  for (const o of owned) {
    const c = o.card
    if (!c || !c.commanderLegal || isBasicLand(c)) continue
    if (cmdNames.has(normName(c.name))) continue
    if (!fitsIdentity(c, commander.colorIdentity)) continue
    pool.push({ card: c, owned: o, ...scoreCard(c, themes) })
  }
  return pool.sort((a, b) => b.score - a.score)
}

/** Reparte `count` tierras básicas según los símbolos de maná de las cartas. */
export function basicsFor(identity: string[], cards: CardData[], count: number): Record<string, number> {
  const basics: Record<string, number> = {}
  if (count <= 0) return basics
  if (identity.length === 0) return { Wastes: count }
  const pips: Record<string, number> = {}
  for (const col of identity) pips[col] = 1
  for (const c of cards) for (const col of identity) pips[col] += (c.manaCost.match(new RegExp(`\\{${col}\\}`, 'g')) ?? []).length
  const total = Object.values(pips).reduce((a, b) => a + b, 0)
  let given = 0
  identity.forEach((col, i) => {
    const n = i === identity.length - 1 ? count - given : Math.round((count * pips[col]) / total)
    basics[BASIC_FOR[col]] = n
    given += n
  })
  return basics
}

/** Une a dos comandantes en uno solo para calcular identidad de color y temas. */
export function pairCommanders(a: CardData, b: CardData): CardData {
  return {
    ...a,
    colorIdentity: ['W', 'U', 'B', 'R', 'G'].filter((c) => a.colorIdentity.includes(c) || b.colorIdentity.includes(c)),
    oracleText: `${a.oracleText}\n${b.oracleText}`,
  }
}

/**
 * Monta un mazo de Commander con las cartas de tu colección:
 * primero cubre los roles básicos (rampa, robo, removal, barridos) y luego rellena con las de más puntuación.
 */
export function buildDeck(first: CardData, owned: OwnedCard[], { partner, targets = getTargets() }: { partner?: CardData; targets?: RoleTargets } = {}): BuiltDeck {
  const commander = partner ? pairCommanders(first, partner) : first
  const identity = commander.colorIdentity
  const themes = commanderThemes(commander)

  const pool = scorePool(commander, owned, themes, [first, ...(partner ? [partner] : [])])

  const chosen = new Set<ScoredCard>()
  const roleCounts: Record<Role, number> = { land: 0, ramp: 0, draw: 0, removal: 0, wipe: 0, other: 0 }
  let nonlandCount = 0
  const take = (s: ScoredCard) => {
    chosen.add(s)
    roleCounts[s.role]++
    if (s.role !== 'land') nonlandCount++
  }

  // Tierras no básicas: las que dan maná de tus colores o son populares.
  const landCap = maxNonbasicLands(identity.length)
  const colorRes = identity.map((col) => new RegExp(`\\{${col}\\}`))
  for (const s of pool) {
    if (roleCounts.land >= landCap) break
    if (s.role !== 'land') continue
    const producesTwo = colorRes.filter((re) => re.test(s.card.oracleText)).length >= 2
    const anyColor = /any color|any one color|of any type/i.test(s.card.oracleText)
    if (s.score >= 0.5 || (identity.length >= 2 && (producesTwo || anyColor)) || s.reasons.length > 0) take(s)
  }

  const NONLAND_SLOTS = (partner ? 98 : 99) - targets.land
  // Cupos por rol.
  for (const role of ['ramp', 'draw', 'removal', 'wipe'] as const) {
    for (const s of pool) {
      if (roleCounts[role] >= targets[role]) break
      if (s.role === role && !chosen.has(s)) take(s)
    }
  }
  // Resto por puntuación.
  for (const s of pool) {
    if (nonlandCount >= NONLAND_SLOTS) break
    if (s.role !== 'land' && !chosen.has(s)) take(s)
  }

  // Básicas para completar las tierras.
  const basics = basicsFor(identity, [...chosen].map((c) => c.card), Math.max(0, targets.land - roleCounts.land))

  const missingSlots = Math.max(0, NONLAND_SLOTS - nonlandCount)
  const picks = [...chosen].filter((s) => s.role !== 'land')
  const avg = picks.length ? picks.reduce((a, s) => a + s.score, 0) / picks.length : 0
  const roleSat =
    (['ramp', 'draw', 'removal', 'wipe'] as const).reduce((a, r) => a + (targets[r] ? Math.min(1, roleCounts[r] / targets[r]) : 1), 0) / 4
  const completeness = nonlandCount / NONLAND_SLOTS
  const parts = { completeness: 40 * completeness, quality: 35 * Math.min(1, avg / 2.4), roles: 25 * roleSat }
  const buildScore = Math.round(parts.completeness + parts.quality + parts.roles)

  return {
    commander: first,
    partner,
    targets,
    themes,
    cards: [...chosen].sort((a, b) => (a.role === b.role ? b.score - a.score : a.role.localeCompare(b.role))),
    basics,
    roleCounts,
    missingSlots,
    buildScore,
    parts,
    poolSize: pool.length,
  }
}

/** Lista en texto (Moxfield, Archidekt, ManaBox…). El comandante va en la primera línea, separado por una línea en blanco. */
export function deckToText(deck: BuiltDeck): string {
  const lines = [`1 ${deck.commander.name}`, ...(deck.partner ? [`1 ${deck.partner.name}`] : []), '']
  for (const s of deck.cards) lines.push(`1 ${s.card.name}`)
  for (const [name, n] of Object.entries(deck.basics)) if (n > 0) lines.push(`${n} ${name}`)
  return lines.join('\n')
}
