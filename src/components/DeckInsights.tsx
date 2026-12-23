import { useMemo } from 'react'
import { commanderThemes, isBasicLand, pairCommanders, ROLE_LABEL, roleOf, type Role } from '../lib/analysis'
import { diagnose } from '../lib/explain'
import { checkDeck, type DeckIssue } from '../lib/legality'
import { COLOR_NAME, manaBalance, manaCurve, type DeckLine } from '../lib/mana'
import { BASIC_NAME } from '../lib/names'
import { ROLE_TARGET, type RoleTargets, type TargetRole } from '../lib/targets'
import type { CardData } from '../lib/types'
import { ManaSymbol } from './Mana'

export const TARGET_ROLES: TargetRole[] = ['land', 'ramp', 'draw', 'removal', 'wipe']

export const lineRole = (l: DeckLine): Role => (BASIC_NAME.test(l.name) || (l.card && isBasicLand(l.card)) ? 'land' : l.card ? roleOf(l.card) : 'other')

export function countRoles(lines: DeckLine[]): Record<Role, number> {
  const out: Record<Role, number> = { land: 0, ramp: 0, draw: 0, removal: 0, wipe: 0, other: 0 }
  for (const l of lines) out[lineRole(l)] += l.qty
  return out
}

export function Legality({ issues }: { issues: DeckIssue[] }) {
  const errors = issues.filter((i) => i.level === 'error')
  return (
    <div className={`legality ${errors.length ? 'bad' : 'good'}`}>
      <strong>{errors.length ? 'No es legal en Commander todavía' : 'Legal en Commander'}</strong>
      {issues.length > 0 && (
        <ul>
          {issues.map((i, n) => (
            <li key={n} className={i.level}>
              {i.text}
              {i.cards && <>: {i.cards.join(', ')}</>}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

interface Props {
  loading?: boolean
  commander: CardData | null
  partner?: CardData | null
  companion?: CardData | null
  /** Cartas del mazo sin los comandantes. */
  lines: DeckLine[]
  targets: RoleTargets
  /** Si se pasa, los objetivos se pueden cambiar. */
  onTargets?: (t: RoleTargets) => void
}

/** Análisis de un mazo: si es legal, qué le falta, roles con objetivos, curva y fuentes de maná. */
export function DeckInsights({ commander, partner, companion, lines, targets, onTargets, loading = false }: Props) {
  const { issues, roles, curve, mana, advice } = useMemo(() => {
    const both = commander && partner ? pairCommanders(commander, partner) : commander
    const roles = countRoles(lines)
    const curve = manaCurve(lines)
    const cmdLines: DeckLine[] = [commander, partner].filter((c): c is CardData => !!c).map((card) => ({ name: card.name, qty: 1, card }))
    const mana = manaBalance([...cmdLines, ...lines], both?.colorIdentity ?? [])
    return {
      // Mientras se descargan datos, aún no sabemos cuáles no existen.
      issues: checkDeck({ commander, partner, companion, cards: lines }).filter((i) => !(loading && i.kind === 'unknown')),
      roles, curve, mana,
      advice: diagnose({ roles, targets, curve, mana, themes: both ? commanderThemes(both) : [] }),
    }
  }, [commander, partner, companion, lines, targets, loading])
  const maxBar = Math.max(1, ...curve.bars)

  return (
    <div className="insights">
      <Legality issues={issues} />
      <div className="advice">
        <h2 className="sub">Qué le falta</h2>
        {advice.todo.length ? <ul>{advice.todo.map((t) => <li key={t}>{t}</li>)}</ul> : <p>Nada importante: cumple todos tus objetivos.</p>}
        {advice.good.length > 0 && <p className="muted small">Bien: {advice.good.join(' · ')}.</p>}
      </div>
      <div className="role-table">
        <h2 className="sub">Roles</h2>
        <table>
          <thead>
            <tr><th>Rol</th><th className="num">Tiene</th><th className="num">Objetivo</th></tr>
          </thead>
          <tbody>
            {TARGET_ROLES.map((r) => (
              <tr key={r} className={roles[r] >= targets[r] ? 'role-ok-row' : 'role-low-row'}>
                <td>{ROLE_LABEL[r]}</td>
                <td className="num">{roles[r]}</td>
                <td className="num">
                  {onTargets ? (
                    <input type="number" min={0} max={60} aria-label={`Objetivo de ${ROLE_LABEL[r].toLowerCase()}`} value={targets[r]} onChange={(e) => onTargets({ ...targets, [r]: Math.max(0, Math.min(60, Math.floor(Number(e.target.value)) || 0)) })} />
                  ) : (
                    targets[r]
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {onTargets && TARGET_ROLES.some((r) => targets[r] !== ROLE_TARGET[r]) && (
          <button className="small" onClick={() => onTargets({ ...ROLE_TARGET })}>Volver a los habituales</button>
        )}
      </div>
      <div>
        <h2 className="sub">Curva de maná</h2>
        <div className="curve" role="img" aria-label={`Cartas por coste: ${curve.bars.map((n, i) => `${i === 7 ? '7 o más' : i}: ${n}`).join(', ')}`}>
          {curve.bars.map((n, i) => (
            <div key={i} className="curve-col">
              <span className="small">{n || ''}</span>
              <div className="curve-bar" style={{ height: `${(n / maxBar) * 80}px` }} />
              <span className="small muted">{i === 7 ? '7+' : i}</span>
            </div>
          ))}
        </div>
        <p className="muted small">Coste medio {curve.average.toFixed(2).replace('.', ',')}, sin contar tierras.</p>
      </div>
      {mana.length > 0 && (
        <div className="mana-table">
          <h2 className="sub">Colores</h2>
          <table>
            <thead>
              <tr><th>Color</th><th className="num" title="Símbolos de maná en los costes">Símbolos</th><th className="num" title="Tierras que dan este color">Tierras</th><th className="num" title="Tierras, rampa y criaturas que dan este color">Fuentes</th><th><span className="sr">Estado</span></th></tr>
            </thead>
            <tbody>
              {mana.map((m) => (
                <tr key={m.color}>
                  <td><ManaSymbol sym={`{${m.color}}`} /> {COLOR_NAME[m.color]}</td>
                  <td className="num">{m.pips.toLocaleString('es-ES')} <span className="muted">({Math.round(m.pipShare * 100)} %)</span></td>
                  <td className="num">{m.landSources}</td>
                  <td className="num">{m.sources}</td>
                  <td>{m.status === 'low' && <span className="tag tag-warn">pocas</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
