import { useEffect, useMemo, useState } from 'react'
import { basicsFor, buildDeck, pairCommanders, ROLE_LABEL, type Role, type ScoredCard } from '../lib/analysis'
import { analyzeCommander, type CommanderAnalysis, type MissingCard } from '../lib/recommend'
import { englishVersion, fetchCardsById } from '../lib/scryfall'
import { useApp } from '../lib/app-data'
import { diagnose, whyCard } from '../lib/explain'
import { canHavePartner, canPair, partnerQuery } from '../lib/legality'
import { manaBalance, manaCurve } from '../lib/mana'
import { copyText } from '../lib/toast'
import { CardSearch } from '../components/CardSearch'
import { saveDeck } from '../lib/decks'
import { count, edhrecUrl, formatMoney } from '../lib/format'
import type { CardData } from '../lib/types'
import { WishButton } from '../components/WishButton'
import { CardName, Price, ScoreBadge, Spinner } from '../components/CardBits'
import { artCrop, Identity, identityGradient, ManaCost } from '../components/Mana'
import { CommanderSearch } from '../components/CommanderSearch'

const TYPE_GROUPS: [string, RegExp][] = [
  ['Criaturas', /Creature/],
  ['Planeswalkers', /Planeswalker/],
  ['Instantáneos', /Instant/],
  ['Conjuros', /Sorcery/],
  ['Artefactos', /Artifact/],
  ['Encantamientos', /Enchantment/],
  ['Batallas', /Battle/],
  ['Tierras', /Land/],
]
const typeGroup = (c: CardData) => TYPE_GROUPS.find(([, re]) => re.test(c.frontType || c.typeLine))?.[0] ?? 'Otras'

interface Swap {
  add: MissingCard
  remove?: ScoredCard
}

export function CommanderPage({ id }: { id: string }) {
  const { cards, owned, alloc, decks } = useApp()
  const [commander, setCommander] = useState<CardData | null>(cards.get(id) ?? null)
  const [analysis, setAnalysis] = useState<CommanderAnalysis | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [tab, setTab] = useState<'deck' | 'upgrades' | 'synergy'>('deck')
  const [view, setView] = useState<'visual' | 'list'>('visual')
  const [added, setAdded] = useState<string[]>([])
  const [copied, setCopied] = useState(false)
  const [partner, setPartner] = useState<CardData | null>(null)
  const [poolLimit, setPoolLimit] = useState(100)
  const [freeOnly, setFreeOnly] = useState(false)
  // Con «solo copias libres», las cartas que están en otros mazos no se usan (pero tampoco se recomienda comprarlas).
  const usable = useMemo(() => (freeOnly ? owned.filter((o) => alloc.free(o.name) > 0) : owned), [freeOnly, owned, alloc])

  useEffect(() => {
    if (commander) return
    fetchCardsById([id])
      .then(({ cards }) => (cards[0] ? setCommander(cards[0]) : setError('No se encontró la carta.')))
      .catch((e) => setError(String(e.message ?? e)))
  }, [id, commander])

  useEffect(() => {
    if (!commander) return
    let alive = true
    analyzeCommander(commander, usable, { partner: partner ?? undefined, limit: 60, exclude: owned })
      .then((a) => alive && (setAnalysis(a), setAdded([])))
      .catch((e) => alive && setError(String(e.message ?? e)))
    return () => {
      alive = false
    }
  }, [commander, usable, owned, partner])

  // Mejoras elegidas: cada una entra en lugar de la carta más floja del mismo rol.
  const swaps: Swap[] = useMemo(() => {
    if (!analysis) return []
    const removed = new Set<ScoredCard>()
    const deckNonland = analysis.deck.cards.filter((c) => c.role !== 'land').sort((a, b) => a.score - b.score)
    const room = analysis.deck.missingSlots
    let free = room
    return added.flatMap((name) => {
      const add = analysis.missing.find((m) => m.card.name === name)
      if (!add) return []
      if (add.role !== 'land' && free > 0) {
        free--
        return [{ add }]
      }
      const remove =
        deckNonland.find((c) => !removed.has(c) && c.role === add.role && c.score < add.score) ??
        deckNonland.find((c) => !removed.has(c) && c.score < add.score) ??
        deckNonland.find((c) => !removed.has(c))
      if (remove) removed.add(remove)
      return [{ add, remove }]
    })
  }, [analysis, added])

  const partners = useMemo(() => {
    if (!commander || !canHavePartner(commander)) return []
    return owned
      .filter((o) => o.card && canPair(commander, o.card))
      .map((o) => ({ card: o.card!, score: buildDeck(commander, usable, { partner: o.card! }).buildScore }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 5)
  }, [commander, owned, usable])

  if (error)
    return (
      <div className="alert error" role="alert">
        <span>{error}</span>
        <button onClick={() => window.location.reload()}>Reintentar</button>
      </div>
    )
  if (!commander) return <Spinner text="Cargando comandante…" />

  const isOwned = owned.some((o) => o.card?.oracleId === commander.oracleId)
  const identity = (partner ? pairCommanders(commander, partner) : commander).colorIdentity
  const deck = analysis?.deck
  const removedIds = new Set(swaps.flatMap((s) => (s.remove ? [s.remove.card.id] : [])))
  const finalOwned = deck ? deck.cards.filter((c) => !removedIds.has(c.card.id)) : []
  const finalNew = swaps.map((s) => s.add)
  const landsNow = finalOwned.filter((c) => c.role === 'land').length + finalNew.filter((c) => c.role === 'land').length
  const basics = deck ? basicsFor(identity, [...finalOwned, ...finalNew].map((c) => c.card), Math.max(0, deck.targets.land - landsNow)) : {}
  const basicsCount = Object.values(basics).reduce((a, b) => a + b, 0)
  const own = 1 + (partner ? 1 : 0)
  const total = own + finalOwned.length + finalNew.length + basicsCount
  const newCost = finalNew.reduce((a, c) => a + (c.card.priceEur ?? 0), 0)
  const nameOf = (did: string) => decks.find((d) => d.id === did)?.name ?? ''
  /** Cartas de la propuesta cuya única copia está ya en otro mazo. */
  // Los mazos guardados de este mismo comandante no cuentan como «otros».
  const others = new Set(decks.filter((d) => d.commanderName !== commander?.name).map((d) => d.id))
  const taken = finalOwned
    .filter((c) => alloc.free(c.card.name) < 1)
    .map((c) => ({ card: c.card, decks: alloc.usedBy(c.card.name).filter((u) => others.has(u.deckId)).map((u) => nameOf(u.deckId)) }))
    .filter((t) => t.decks.length > 0)
  const roleCount = (r: Role) => [...finalOwned, ...finalNew].filter((c) => c.role === r).length + (r === 'land' ? basicsCount : 0)

  const lines = [...[...finalOwned, ...finalNew].map((c) => ({ name: c.card.name, qty: 1, card: c.card })), ...Object.entries(basics).map(([name, qty]) => ({ name, qty }))]
  const advice = deck && diagnose({ roles: { land: roleCount('land'), ramp: roleCount('ramp'), draw: roleCount('draw'), removal: roleCount('removal'), wipe: roleCount('wipe'), other: roleCount('other') }, targets: deck.targets, curve: manaCurve(lines), mana: manaBalance(lines, identity), themes: deck.themes, emptySlots: Math.max(0, deck.missingSlots - finalNew.length) })

  const deckText = [
    `1 ${commander.name}`,
    ...(partner ? [`1 ${partner.name}`] : []),
    '',
    ...finalOwned.map((c) => `1 ${c.card.name}`),
    ...finalNew.map((c) => `1 ${c.card.name}`),
    ...Object.entries(basics).filter(([, n]) => n > 0).map(([n, q]) => `${q} ${n}`),
  ].join('\n')

  const claudePrompt = analysis
    ? `Soy jugador de Magic: The Gathering (Commander). Quiero mejorar mi mazo de ${commander.name}.

Mi lista actual (todo lo que no pone "nueva" ya lo tengo):
${deckText}

Cartas que NO tengo y que podría comprar (precio aproximado):
${analysis.missing.slice(0, 40).map((m) => `- ${m.card.name} (${m.card.priceEur ?? '?'} €)`).join('\n')}

Dime cómo se juega el mazo, qué 10 cambios harías priorizando las cartas que ya tengo, y qué 5 cartas de la lista de compra merecen más la pena. Responde en español.`
    : ''

  const tile = (card: CardData, extra?: React.ReactNode, cls = '') => (
    <a key={card.id} className={`tile ${cls}`} href={card.scryfallUri} target="_blank" rel="noreferrer" title={card.name}>
      {card.imageSmall ? <img src={card.imageSmall} alt={card.name} width={146} height={204} loading="lazy" /> : <div className="noimg">{card.name}</div>}
      {extra}
    </a>
  )

  const groupsOf = (list: (ScoredCard & { isNew?: boolean })[]) => {
    const map = new Map<string, (ScoredCard & { isNew?: boolean })[]>()
    for (const c of list) {
      const g = typeGroup(c.card)
      map.set(g, [...(map.get(g) ?? []), c])
    }
    return [...TYPE_GROUPS.map(([g]) => g), 'Otras'].filter((g) => map.has(g)).map((g) => [g, map.get(g)!.sort((a, b) => a.card.cmc - b.card.cmc)] as const)
  }

  return (
    <section className="commander-page">
      <div className="hero" style={{ backgroundImage: `${identityGradient(commander.colorIdentity)}` }}>
        {artCrop(commander.imageNormal) && <div className="hero-art" style={{ backgroundImage: `url(${artCrop(commander.imageNormal)})` }} />}
        <div className="hero-inner">
          {commander.imageNormal && <img className="hero-card" src={commander.imageNormal} alt={commander.name} />}
          <div className="hero-text">
            <div className="hero-kicker">
              <Identity colors={commander.colorIdentity} size={22} />
              <span>{commander.typeLine}</span>
            </div>
            <h1>{commander.name}</h1>
            <ManaCost cost={commander.manaCost} size={20} />
            {!isOwned && <p className="hero-note">Aún no lo tienes{commander.priceEur != null && ` · cuesta ${formatMoney(commander.priceEur)}`}</p>}
            {deck && (
              <>
                <div className="hero-stats">
                  <div>
                    <ScoreBadge value={deck.buildScore} />
                    <span>montable con tus cartas</span>
                  </div>
                  <div>
                    <strong>{deck.poolSize}</strong>
                    <span>cartas tuyas encajan</span>
                  </div>
                  <div>
                    <strong>{analysis!.missing.length}</strong>
                    <span>mejoras sugeridas</span>
                  </div>
                </div>
                {commander.artist && <p className="credit">Arte: {commander.artist}</p>}
                {deck.themes.length > 0 && (
                  <p className="themes">
                    {deck.themes.map((t) => (
                      <span key={t.id} className="chip">
                        {t.label}
                      </span>
                    ))}
                  </p>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      <div className="page-search">
        <CommanderSearch placeholder="Buscar otro comandante…" />
      </div>

      {!analysis ? (
        <Spinner text="Montando el mazo con tus cartas y buscando qué te falta…" />
      ) : (
        <>
          <div className="deck-bar">
            <div className="deck-bar-main">
              <strong className={total === 100 ? 'ok' : 'warn'}>{total}/100 cartas</strong>
              <span>
                {finalOwned.length + basicsCount + (isOwned ? 1 : 0)} tuyas{finalNew.length > 0 && ` · ${finalNew.length} nuevas (${formatMoney(newCost)})`}
              </span>
            </div>
            <div className="roles">
              {(['land', 'ramp', 'draw', 'removal', 'wipe'] as const).map((r) => (
                <span key={r} className={`role ${roleCount(r) >= deck!.targets[r] ? 'role-ok' : 'role-low'}`}>
                  {ROLE_LABEL[r]} {roleCount(r)}/{deck!.targets[r]}
                </span>
              ))}
            </div>
            <div className="actions">
              <button
                className="primary"
                onClick={() => {
                  const d = saveDeck({
                    name: [commander, partner].filter((c): c is CardData => !!c).map((c) => c.name.split(' // ')[0]).join(' + '),
                    commanderId: commander.id,
                    commanderName: commander.name,
                    partnerName: partner?.name,
                    cards: [...finalOwned, ...finalNew].map((c) => c.card.name).concat(Object.entries(basics).flatMap(([n, q]) => Array(q).fill(n))),
                    source: 'auto',
                  })
                  window.location.hash = `#/mazo/${d.id}`
                }}
              >
                Guardar mazo
              </button>
              <button onClick={() => copyText(deckText, 'Lista copiada')}>Copiar lista</button>
              <button onClick={async () => setCopied(await copyText(claudePrompt, 'Copiado: pégalo en claude.ai'))} title="Copia tu mazo y las opciones de compra para pegarlo en claude.ai (gratis)">
                Pedir consejo a Claude
              </button>
              <a className="button" href={`#/ia/${commander.id}`}>Crear con IA</a>
              <a className="button" href={edhrecUrl(commander.name)} target="_blank" rel="noreferrer">
                Ver en EDHREC ↗
              </a>
            </div>
            {copied && (
              <p className="small">
                Abre <a href="https://claude.ai/new" target="_blank" rel="noreferrer">claude.ai</a>, pega con Ctrl+V y envía. Es gratis con tu cuenta.
              </p>
            )}
          </div>

          <div className="two-cols explain">
            <div className="panel">
              <h2 className="sub">Por qué un {deck!.buildScore} %</h2>
              <ul className="score-parts">
                <li><span>Cartas que ya tienes para llenarlo</span><strong>{Math.round(deck!.parts.completeness)} de 40</strong></li>
                <li><span>Lo bien que encajan con el comandante</span><strong>{Math.round(deck!.parts.quality)} de 35</strong></li>
                <li><span>Rampa, robo, removal y barridos cubiertos</span><strong>{Math.round(deck!.parts.roles)} de 25</strong></li>
              </ul>
              <p className="muted small">Es una estimación nuestra con las reglas y la popularidad de cada carta. Puntúa el mazo solo con tus cartas, sin las mejoras que añadas.</p>
            </div>
            <div className="panel">
              <h2 className="sub">Qué le falta al mazo</h2>
              {advice!.todo.length ? <ul>{advice!.todo.map((t) => <li key={t}>{t}</li>)}</ul> : <p>Nada importante.</p>}
              {advice!.good.length > 0 && <p className="muted small">Bien: {advice!.good.join(' · ')}.</p>}
              {finalNew.length === 0 && analysis.missing.length > 0 && (
                <p>
                  Con las 10 mejores compras costaría {formatMoney(analysis.missing.slice(0, 10).reduce((a, m) => a + (m.card.priceEur ?? 0), 0))}.{' '}
                  <button className="link" onClick={() => setTab('upgrades')}>Ver qué me falta</button>
                </p>
              )}
            </div>
          </div>

          {(taken.length > 0 || freeOnly) && (
            <div className="alert warn">
              <span>
                {freeOnly
                  ? 'Uso solo copias que no están en otro mazo.'
                  : `${count(taken.length, 'carta de esta propuesta está', 'cartas de esta propuesta están')} en otros mazos tuyos: ${taken.slice(0, 6).map((t) => `${t.card.name} (${t.decks.join(', ')})`).join(', ')}${taken.length > 6 ? '…' : ''}`}
              </span>
              <label className="check">
                <input type="checkbox" checked={freeOnly} onChange={(e) => setFreeOnly(e.target.checked)} />
                Usar solo copias libres
              </label>
            </div>
          )}

          {canHavePartner(commander) && (
            <div className="panel">
              {partner ? (
                <p>
                  Con <CardName card={partner} /> de segundo comandante. <button className="small" onClick={() => setPartner(null)}>Quitar</button>
                </p>
              ) : (
                <>
                  <p>Puede llevar un segundo comandante.</p>
                  {partners.length > 0 && (
                    <div className="actions">
                      <span className="muted">Tuyos que encajan:</span>
                      {partners.map((p) => (
                        <button key={p.card.id} className="small" onClick={() => setPartner(p.card)}>{p.card.name} · {p.score} %</button>
                      ))}
                    </div>
                  )}
                  <CardSearch label="Segundo comandante" placeholder="Buscar otro segundo comandante…" filter={partnerQuery(commander) ?? undefined} empty="Ninguna carta con ese nombre puede acompañarlo." onPick={async (c) => setPartner(await englishVersion(c).catch(() => c))} />
                </>
              )}
            </div>
          )}

          <div className="tabs" role="group" aria-label="Ver">
            <button aria-pressed={tab === 'deck'} className={tab === 'deck' ? 'on' : ''} onClick={() => setTab('deck')}>
              Tu mazo
            </button>
            <button aria-pressed={tab === 'upgrades'} className={tab === 'upgrades' ? 'on' : ''} onClick={() => setTab('upgrades')}>
              Mejoras que no tienes ({analysis.missing.length})
            </button>
            <button aria-pressed={tab === 'synergy'} className={tab === 'synergy' ? 'on' : ''} onClick={() => setTab('synergy')}>
              Todas tus cartas con sinergia ({analysis.pool.length})
            </button>
            {tab === 'deck' && (
              <span className="view-toggle">
                <button className={view === 'visual' ? 'on' : ''} onClick={() => setView('visual')}>
                  Cartas
                </button>
                <button className={view === 'list' ? 'on' : ''} onClick={() => setView('list')}>
                  Lista
                </button>
              </span>
            )}
          </div>

          {tab === 'deck' && (
            <>
              {deck!.missingSlots > 0 && finalNew.length < deck!.missingSlots && (
                <p className="alert warn">
                  Con tus cartas faltan {deck!.missingSlots - Math.min(finalNew.length, deck!.missingSlots)} huecos. Añade cartas en «Mejoras que no tienes».
                </p>
              )}
              {groupsOf([...finalOwned, ...finalNew.map((c) => ({ ...c, isNew: true }))]).map(([group, list]) => (
                <div key={group} className="type-group">
                  <h2 className="sub">
                    {group} <span className="muted">({list.length + (group === 'Tierras' ? basicsCount : 0)})</span>
                  </h2>
                  {view === 'visual' ? (
                    <div className="tiles">
                      {list.map((c) => tile(c.card, c.isNew ? <span className="badge new">Nueva{c.card.priceEur != null && ` · ${formatMoney(c.card.priceEur)}`}</span> : null, c.isNew ? 'is-new' : ''))}
                    </div>
                  ) : (
                    <ul className="deck-list">
                      {list.map((c) => (
                        <li key={c.card.id}>
                          <CardName card={c.card} />
                          <ManaCost cost={c.card.manaCost} size={14} />
                          {c.isNew ? <span className="tag tag-new">nueva</span> : <span className="muted small">{c.owned?.binders.map((b) => b.trim()).join(', ')}</span>}
                          <span className="why">{whyCard(c)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                  {group === 'Tierras' && basicsCount > 0 && (
                    <p className="basics">
                      {Object.entries(basics)
                        .filter(([, n]) => n > 0)
                        .map(([n, q]) => `${q} × ${n}`)
                        .join(' · ')}
                    </p>
                  )}
                </div>
              ))}
              {swaps.some((s) => s.remove) && (
                <div className="panel">
                  <strong>Cambios por las mejoras elegidas</strong>
                  <ul>
                    {swaps
                      .filter((s) => s.remove)
                      .map((s) => (
                        <li key={s.add.card.id}>
                          Entra <CardName card={s.add.card} />, sale <CardName card={s.remove!.card} />
                        </li>
                      ))}
                  </ul>
                </div>
              )}
            </>
          )}

          {tab === 'upgrades' && (
            <>
              <p className="muted">
                Cartas populares en Commander que encajan con este comandante o cubren lo que le falta, y que no tienes. Pulsa una para añadirla: entrará en lugar de tu carta más floja del
                mismo tipo.
              </p>
              <div className="tiles">
                {analysis.missing.map((m) => {
                  const on = added.includes(m.card.name)
                  return (
                    <div key={m.card.id} className={`upgrade${on ? ' on' : ''}`}>
                      {tile(m.card)}
                      <div className="upgrade-info">
                        <span className="small">{whyCard(m)}</span>
                        <span className="upgrade-row">
                          <Price card={m.card} />
                          <WishButton card={m.card} />
                          <button className={on ? 'primary' : ''} onClick={() => setAdded(on ? added.filter((n) => n !== m.card.name) : [...added, m.card.name])}>
                            {on ? '✓ En el mazo' : '+ Añadir'}
                          </button>
                        </span>
                      </div>
                    </div>
                  )
                })}
              </div>
            </>
          )}

          {tab === 'synergy' && (
            <table className="cards stack">
              <thead>
                <tr>
                  <th>Carta</th>
                  <th>Coste</th>
                  <th>Rol</th>
                  <th>Por qué encaja</th>
                </tr>
              </thead>
              <tbody>
                {analysis.pool.slice(0, poolLimit).map((s) => (
                  <tr key={s.card.id}>
                    <td className="cell-main">
                      <CardName card={s.card} /> {deck!.cards.some((d) => d.card.id === s.card.id) && <span className="tag tag-cmd">en el mazo</span>}
                    </td>
                    <td data-label="Coste">
                      <ManaCost cost={s.card.manaCost} size={14} />
                    </td>
                    <td className="muted small" data-label="Rol">{ROLE_LABEL[s.role]}</td>
                    <td className="muted small" data-label="Por qué">{whyCard(s)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {tab === 'synergy' && analysis.pool.length > poolLimit && (
            <div className="pager">
              <button onClick={() => setPoolLimit(poolLimit + 100)}>Ver más ({(analysis.pool.length - poolLimit).toLocaleString('es-ES')} restantes)</button>
            </div>
          )}
        </>
      )}
    </section>
  )
}
