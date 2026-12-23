import { readJson, writeJson } from './local'

export type TargetRole = 'land' | 'ramp' | 'draw' | 'removal' | 'wipe'
export type RoleTargets = Record<TargetRole, number>

/** Objetivos habituales para un mazo de Commander de 100 cartas. */
export const ROLE_TARGET: RoleTargets = { land: 36, ramp: 10, draw: 10, removal: 8, wipe: 3 }

const KEY = 'role-targets'
let current: RoleTargets | null = null

/** Tus objetivos (o los habituales si no los has cambiado). */
export function getTargets(): RoleTargets {
  if (!current) current = { ...ROLE_TARGET, ...(typeof localStorage === 'undefined' ? {} : readJson<Partial<RoleTargets>>(KEY, {})) }
  return current
}

export function setTargets(t: RoleTargets) {
  current = t
  writeJson(KEY, t)
}

/** Vuelve a leerlos del navegador (tras cargar una copia de seguridad). */
export function reloadTargets() {
  current = null
}
