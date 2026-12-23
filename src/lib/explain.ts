import { popularity, ROLE_LABEL, type Role, type Theme } from './analysis'
import type { Curve, ColorBalance } from './mana'
import { COLOR_NAME } from './mana'
import type { RoleTargets, TargetRole } from './targets'
import type { CardData } from './types'

const ROLE_WHY: Record<Role, string> = {
  land: 'da maná',
  ramp: 'acelera tu maná',
  draw: 'te da cartas',
  removal: 'quita amenazas',
  wipe: 'limpia la mesa',
  other: '',
}

/** Por qué entra una carta en el mazo, en una frase corta. */
export function whyCard(s: { card: CardData; role: Role; reasons: string[] }): string {
  const parts: string[] = []
  if (s.role !== 'other') parts.push(ROLE_WHY[s.role])
  if (s.reasons.length) parts.push(`encaja con ${s.reasons.slice(0, 2).map((r) => r.replace(/^Tribal: /, 'tribu de ').toLowerCase()).join(' y ')}`)
  const p = popularity(s.card)
  if (p > 0.95) parts.push('muy jugada en Commander')
  else if (p > 0.8 && !parts.length) parts.push('bastante jugada en Commander')
  const text = parts.join(', ') || 'relleno: cabe en los colores y completa la curva'
  return text[0].toUpperCase() + text.slice(1)
}

const ONE_MANY: Record<TargetRole, [string, string]> = {
  land: ['1 tierra', 'tierras'],
  ramp: ['1 carta de rampa', 'cartas de rampa'],
  draw: ['1 carta de robo', 'cartas de robo'],
  removal: ['1 carta de removal', 'cartas de removal'],
  wipe: ['1 barrido', 'barridos'],
}
export const countRole = (r: TargetRole, n: number) => (n === 1 ? ONE_MANY[r][0] : `${n} ${ONE_MANY[r][1]}`)

export interface Advice {
  good: string[]
  /** Lo que le falta o le sobra al mazo. */
  todo: string[]
}

/** Diagnóstico del mazo: qué tiene bien y qué le falta. */
export function diagnose({ roles, targets, curve, mana, themes, emptySlots = 0 }: { roles: Record<Role, number>; targets: RoleTargets; curve: Curve; mana: ColorBalance[]; themes: Theme[]; emptySlots?: number }): Advice {
  const good: string[] = [], todo: string[] = []
  if (emptySlots > 0) todo.push(`${emptySlots === 1 ? 'Falta 1 carta' : `Faltan ${emptySlots} cartas`} para completar el mazo`)
  for (const r of ['land', 'ramp', 'draw', 'removal', 'wipe'] as const) {
    const gap = targets[r] - roles[r]
    if (gap > 0) todo.push(`Te ${gap === 1 ? 'falta' : 'faltan'} ${countRole(r, gap)} (tienes ${roles[r]} de ${targets[r]})`)
    else if (targets[r] > 0) good.push(`${ROLE_LABEL[r]} cubierto (${roles[r]})`)
  }
  if (roles.land > targets.land + 3) todo.push(`Llevas ${roles.land - targets.land} tierras de más`)
  const nonland = curve.bars.reduce((a, b) => a + b, 0)
  if (nonland >= 20) {
    const heavy = curve.bars.slice(5).reduce((a, b) => a + b, 0)
    const cheap = curve.bars.slice(0, 3).reduce((a, b) => a + b, 0)
    const peak = curve.bars.indexOf(Math.max(...curve.bars))
    if (curve.average > 3.6) todo.push(`Curva alta: coste medio ${curve.average.toFixed(1).replace('.', ',')}, con ${heavy} cartas de coste 5 o más`)
    else if (peak >= 4) todo.push(`Curva alta en ${peak}: es el coste que más se repite (${curve.bars[peak]} cartas)`)
    else good.push(`Curva razonable (coste medio ${curve.average.toFixed(1).replace('.', ',')})`)
    if (cheap / nonland < 0.3) todo.push(`Pocas jugadas para los primeros turnos: solo ${cheap} cartas de coste 2 o menos`)
  }
  for (const m of mana) if (m.status === 'low') todo.push(`Pocas fuentes de ${COLOR_NAME[m.color].toLowerCase()}: pide el ${Math.round(m.pipShare * 100)} % de los símbolos y solo lo dan ${m.landSources} tierras`)
  if (themes.length) good.push(`Temas: ${themes.map((t) => t.label.toLowerCase()).slice(0, 3).join(', ')}`)
  return { good, todo }
}
