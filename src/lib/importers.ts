import Papa from 'papaparse'
import { parseDecklist } from './decklist'
import { newId } from './names'
import type { CollectionEntry } from './types'

/** Campos nuestros que se pueden rellenar con una columna del archivo. */
export type Field =
  | 'name' | 'quantity' | 'setCode' | 'setName' | 'collectorNumber' | 'finish' | 'scryfallId' | 'condition' | 'language'
  | 'purchasePrice' | 'purchaseCurrency' | 'binderName' | 'binderType' | 'rarity' | 'added' | 'manaboxId' | 'misprint' | 'altered' | 'signed' | 'proxy'

export type Mapping = Partial<Record<Field, string>>

export type FormatId = 'manabox' | 'moxfield' | 'archidekt' | 'deckbox' | 'tcgplayer' | 'generic' | 'text'

export const FORMAT_LABEL: Record<FormatId, string> = {
  manabox: 'ManaBox',
  moxfield: 'Moxfield',
  archidekt: 'Archidekt',
  deckbox: 'Deckbox',
  tcgplayer: 'TCGplayer',
  generic: 'Otro CSV',
  text: 'Lista de texto',
}

/** Campos que se pueden elegir a mano en la pantalla de importar, por orden de utilidad. */
export const MAPPABLE: [Field, string][] = [
  ['name', 'Nombre de la carta'],
  ['quantity', 'Cantidad'],
  ['setCode', 'Código de edición'],
  ['setName', 'Nombre de edición'],
  ['collectorNumber', 'Número de coleccionista'],
  ['scryfallId', 'Scryfall ID'],
  ['finish', 'Foil / acabado'],
  ['condition', 'Estado'],
  ['language', 'Idioma'],
  ['purchasePrice', 'Precio de compra'],
  ['binderName', 'Carpeta'],
]

/** Columnas de cada programa. `marks` son las que lo delatan. */
const PRESETS: { id: FormatId; marks: string[]; map: Mapping }[] = [
  {
    id: 'manabox',
    marks: ['ManaBox ID'],
    map: {
      name: 'Name', quantity: 'Quantity', setCode: 'Set code', setName: 'Set name', collectorNumber: 'Collector number', finish: 'Foil', rarity: 'Rarity',
      scryfallId: 'Scryfall ID', manaboxId: 'ManaBox ID', purchasePrice: 'Purchase price', purchaseCurrency: 'Purchase price currency', misprint: 'Misprint',
      altered: 'Altered', signed: 'Signed', condition: 'Condition', language: 'Language', proxy: 'Proxy', added: 'Added', binderName: 'Binder Name', binderType: 'Binder Type',
    },
  },
  {
    id: 'moxfield',
    marks: ['Count', 'Tradelist Count', 'Collector Number', 'Last Modified'],
    map: {
      name: 'Name', quantity: 'Count', setCode: 'Edition', collectorNumber: 'Collector Number', finish: 'Foil', condition: 'Condition', language: 'Language',
      purchasePrice: 'Purchase Price', altered: 'Alter', proxy: 'Proxy', added: 'Last Modified',
    },
  },
  {
    id: 'deckbox',
    marks: ['Count', 'Tradelist Count', 'Card Number'],
    map: {
      name: 'Name', quantity: 'Count', setName: 'Edition', setCode: 'Edition Code', collectorNumber: 'Card Number', finish: 'Foil', condition: 'Condition', language: 'Language',
      purchasePrice: 'My Price', signed: 'Signed', altered: 'Altered Art', misprint: 'Misprint', rarity: 'Rarity', scryfallId: 'Scryfall ID',
    },
  },
  {
    id: 'tcgplayer',
    marks: ['Simple Name', 'Printing'],
    map: {
      name: 'Simple Name', quantity: 'Quantity', setCode: 'Set Code', setName: 'Set', collectorNumber: 'Card Number', finish: 'Printing', condition: 'Condition',
      language: 'Language', rarity: 'Rarity',
    },
  },
  {
    id: 'archidekt',
    marks: ['Edition Code'],
    map: {
      name: 'Name', quantity: 'Quantity', setCode: 'Edition Code', setName: 'Edition Name', collectorNumber: 'Collector Number', finish: 'Finish', scryfallId: 'Scryfall ID',
      condition: 'Condition', language: 'Language', purchasePrice: 'Purchase Price', added: 'Date Added', rarity: 'Rarity',
    },
  },
]

/** Nombres de columna habituales, para adivinar el reparto en cualquier otro CSV. */
const ALIASES: Partial<Record<Field, RegExp>> = {
  name: /^(card ?name|name|card|product name|nombre|carta|nombre de la carta)$/i,
  quantity: /^(quantity|qty|count|amount|total quantity|reg qty|cantidad|cu[aá]ntas|copias|unidades)$/i,
  setCode: /^(set ?code|edition ?code|expansion ?code|code|set_code|c[oó]digo( de edici[oó]n)?)$/i,
  setName: /^(set ?name|set|edition ?name|edition|expansion|edici[oó]n|expansi[oó]n)$/i,
  collectorNumber: /^(collector ?(number|#|no\.?)|collector_number|card ?number|number|cn|n[uú]mero)$/i,
  scryfallId: /^(scryfall ?_?id|scryfall)$/i,
  finish: /^(foil|finish|printing|is ?foil|acabado)$/i,
  condition: /^(condition|estado|condici[oó]n)$/i,
  language: /^(language|lang|idioma)$/i,
  purchasePrice: /^(purchase ?price|my price|price paid|paid|precio( de compra)?|bought at)$/i,
  binderName: /^(binder( name)?|folder|carpeta|location|ubicaci[oó]n)$/i,
  rarity: /^(rarity|rareza)$/i,
}

export interface ParsedTable {
  headers: string[]
  rows: Record<string, string>[]
  format: FormatId
  mapping: Mapping
  errors: string[]
}

export interface SkippedRow {
  row: number
  reason: string
}

export interface ParsedCollection {
  format: FormatId
  /** Filas con datos que traía el archivo. */
  totalRows: number
  entries: CollectionEntry[]
  skipped: SkippedRow[]
  /** Filas idénticas a otra, que se han sumado a ella. */
  duplicates: number
  errors: string[]
}

/** Si el archivo es una tabla, la lee y adivina de qué programa viene. */
export function readTable(text: string): ParsedTable {
  if (text.startsWith('PK')) throw new Error('Esto es un archivo de Excel. Guárdalo o expórtalo como CSV y vuelve a probar.')
  const clean = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/^"?sep=.\n/i, '')
  const parsed = Papa.parse<Record<string, string>>(clean, { header: true, skipEmptyLines: 'greedy', transformHeader: (h) => h.trim() })
  const headers = (parsed.meta.fields ?? []).filter(Boolean)
  const { format, mapping } = guess(headers, parsed.data)
  return {
    headers,
    rows: parsed.data,
    format,
    mapping,
    errors: parsed.errors.filter((e) => e.type !== 'Delimiter').slice(0, 20).map((e) => `Fila ${(e.row ?? 0) + 2}: ${CSV_ERROR[e.code] ?? e.message}`),
  }
}

const CSV_ERROR: Record<string, string> = {
  TooFewFields: 'tiene menos columnas que la cabecera.',
  TooManyFields: 'tiene más columnas que la cabecera.',
  MissingQuotes: 'tiene unas comillas sin cerrar.',
  InvalidQuotes: 'tiene unas comillas mal puestas.',
}

function guess(headers: string[], rows: Record<string, string>[]): { format: FormatId; mapping: Mapping } {
  const lower = new Map(headers.map((h) => [h.toLowerCase(), h]))
  const has = (h: string) => lower.get(h.toLowerCase())
  const mapping: Mapping = {}
  const preset = PRESETS.find((p) => p.marks.every(has))
  if (preset) for (const [f, h] of Object.entries(preset.map) as [Field, string][]) if (has(h)) mapping[f] = has(h)
  // Lo que no cubra el programa (columnas renombradas, exportaciones recortadas) se busca por nombre parecido.
  const used = new Set(Object.values(mapping))
  for (const [f, re] of Object.entries(ALIASES) as [Field, RegExp][]) {
    if (mapping[f]) continue
    const h = headers.find((x) => !used.has(x) && re.test(x))
    if (h) {
      mapping[f] = h
      used.add(h)
    }
  }
  // «Edition» o «Set» pueden llevar el nombre o el código: miramos los valores.
  if (mapping.setName && !mapping.setCode && preset?.id !== 'deckbox') {
    const vals = rows.slice(0, 50).map((r) => (r[mapping.setName!] ?? '').trim()).filter(Boolean)
    if (vals.length && vals.every((v) => /^[a-z0-9]{2,6}$/i.test(v))) {
      mapping.setCode = mapping.setName
      delete mapping.setName
    }
  }
  return { format: preset?.id ?? 'generic', mapping }
}

export function toNumber(v: string | undefined): number | null {
  let s = (v ?? '').replace(/[^\d.,-]/g, '')
  if (!s) return null
  const comma = s.lastIndexOf(','), dot = s.lastIndexOf('.')
  if (comma >= 0 && dot >= 0) s = comma > dot ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '')
  else s = s.replace(',', '.')
  const n = Number(s)
  return Number.isFinite(n) ? n : null
}

const bool = (v: string | undefined) => /^(true|yes|s[ií]|1|x|signed|altered|proxy|misprint)$/i.test((v ?? '').trim())

export function toFinish(v: string | undefined): string {
  const s = (v ?? '').trim().toLowerCase()
  if (/etch/.test(s)) return 'etched'
  if (!s || /^(normal|nonfoil|non-foil|no|false|0|regular|unlimited)$/.test(s)) return 'normal'
  return /foil|true|yes|s[ií]|^1$|^x$/.test(s) ? 'foil' : 'normal'
}

export const CONDITIONS: [string, string][] = [
  ['mint', 'Mint (M)'],
  ['near_mint', 'Casi nueva (NM)'],
  ['excellent', 'Excelente (EX)'],
  ['good', 'Buena (GD)'],
  ['light_played', 'Poco jugada (LP)'],
  ['played', 'Jugada (PL)'],
  ['poor', 'Dañada (PO)'],
]

export function toCondition(v: string | undefined): string {
  const s = (v ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_')
  if (!s) return ''
  if (CONDITIONS.some(([k]) => k === s)) return s
  if (/^(nm|near_?mint)/.test(s)) return 'near_mint'
  if (/^(m|mint)$/.test(s)) return 'mint'
  if (/light|^lp$|^sp$|slight/.test(s)) return 'light_played'
  if (/^ex/.test(s)) return 'excellent'
  if (/^(gd|good)/.test(s)) return 'good'
  if (/heav|^hp$|damag|poor|^po$|^d$|^dmg$/.test(s)) return 'poor'
  if (/play|^mp$|^pl$/.test(s)) return 'played'
  return s
}

export const LANGUAGES: [string, string][] = [
  ['en', 'Inglés'], ['es', 'Español'], ['fr', 'Francés'], ['de', 'Alemán'], ['it', 'Italiano'], ['pt', 'Portugués'], ['ja', 'Japonés'],
  ['ko', 'Coreano'], ['ru', 'Ruso'], ['zhs', 'Chino simplificado'], ['zht', 'Chino tradicional'], ['ph', 'Pirexiano'],
]
const LANG_WORDS: [RegExp, string][] = [
  [/^engl|^ingl/, 'en'], [/^span|^esp/, 'es'], [/^fren|^fran/, 'fr'], [/^germ|^deut|^alem/, 'de'], [/^ital/, 'it'], [/^port/, 'pt'], [/^jap|^jp$/, 'ja'],
  [/^kor|^kr$|^corea/, 'ko'], [/^rus/, 'ru'], [/trad|^zh.?t|^tw$|^ct$/, 'zht'], [/chin|^zh|^cn$|^cs$/, 'zhs'], [/phyr|pirex/, 'ph'],
]
export function toLanguage(v: string | undefined): string {
  const s = (v ?? '').trim().toLowerCase()
  if (!s || LANGUAGES.some(([k]) => k === s)) return s
  return LANG_WORDS.find(([re]) => re.test(s))?.[1] ?? s
}

export function blankEntry(p: Partial<CollectionEntry> & { name: string }): CollectionEntry {
  return {
    binderName: '', binderType: '', setCode: '', setName: '', collectorNumber: '', finish: 'normal', rarity: '', quantity: 1, manaboxId: '', scryfallId: '',
    purchasePrice: null, purchaseCurrency: '', misprint: false, altered: false, signed: false, condition: '', language: '', proxy: false, added: '', uid: newId(), ...p,
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Dos filas son la misma copia si coinciden en todo menos en cantidad y fecha. */
const dupKey = (e: CollectionEntry) =>
  [e.binderName, e.scryfallId || `${e.name.toLowerCase()}|${e.setCode.toLowerCase()}|${e.setName.toLowerCase()}|${e.collectorNumber}`, e.finish, e.condition, e.language, e.purchasePrice, e.misprint, e.altered, e.signed, e.proxy].join('|')

function mergeDuplicates(list: CollectionEntry[]) {
  const seen = new Map<string, CollectionEntry>()
  let duplicates = 0
  for (const e of list) {
    const k = dupKey(e)
    const prev = seen.get(k)
    if (prev) {
      prev.quantity += e.quantity
      duplicates++
    } else seen.set(k, e)
  }
  return { entries: [...seen.values()], duplicates }
}

/** Convierte la tabla en cartas con el reparto de columnas indicado. */
export function tableToEntries(t: ParsedTable, mapping: Mapping = t.mapping): ParsedCollection {
  if (!mapping.name) throw new Error('Dinos qué columna tiene el nombre de la carta.')
  const list: CollectionEntry[] = []
  const skipped: SkippedRow[] = []
  t.rows.forEach((row, i) => {
    const get = (f: Field) => (mapping[f] ? (row[mapping[f]!] ?? '').trim() : '')
    const name = get('name')
    const quantity = mapping.quantity ? toNumber(get('quantity')) : 1
    if (!name) return void skipped.push({ row: i + 2, reason: 'sin nombre de carta' })
    if (quantity == null || quantity <= 0 || !Number.isInteger(quantity)) return void skipped.push({ row: i + 2, reason: `«${name}»: cantidad no válida` })
    const id = get('scryfallId')
    list.push(
      blankEntry({
        name, quantity,
        binderName: get('binderName'), binderType: get('binderType'), setCode: get('setCode'), setName: get('setName'), collectorNumber: get('collectorNumber').replace(/^#/, '').replace(/\/\d+$/, '').replace(/^0+(?=\d)/, ''),
        finish: toFinish(get('finish')), rarity: get('rarity').toLowerCase(), manaboxId: get('manaboxId'), scryfallId: UUID.test(id) ? id.toLowerCase() : '',
        purchasePrice: toNumber(get('purchasePrice')), purchaseCurrency: get('purchaseCurrency') || (/\$/.test(get('purchasePrice')) ? 'USD' : ''),
        misprint: bool(get('misprint')), altered: bool(get('altered')), signed: bool(get('signed')), proxy: bool(get('proxy')),
        condition: toCondition(get('condition')), language: toLanguage(get('language')), added: get('added'),
        match: UUID.test(id) ? 'id' : undefined,
      }),
    )
  })
  return { format: t.format, totalRows: t.rows.length, ...mergeDuplicates(list), skipped, errors: t.errors }
}

/** Lista pegada: «4 Lightning Bolt», «1x Sol Ring (CMM) 217 *F*»… */
export function parseTextList(text: string): ParsedCollection {
  const lines = parseDecklist(text)
  const list = lines.filter((l) => l.quantity > 0).map((l) => blankEntry({ name: l.name, quantity: l.quantity, setCode: l.setCode ?? '', collectorNumber: l.collectorNumber ?? '', finish: l.finish ?? 'normal' }))
  return { format: 'text', totalRows: lines.length, ...mergeDuplicates(list), skipped: [], errors: [] }
}

/** ¿Parece una tabla (CSV) o una lista escrita a mano? */
export function looksLikeTable(text: string): boolean {
  if (text.startsWith('PK')) return true
  const first = text.replace(/^\uFEFF/, '').split(/\r?\n/).find((l) => l.trim() && !/^"?sep=/i.test(l)) ?? ''
  const cols = first.split(/[,;\t]/).map((c) => c.replace(/"/g, '').trim())
  return cols.length > 1 && !/^\d/.test(first.trim()) && cols.some((c) => ALIASES.name!.test(c) || ALIASES.quantity!.test(c) || ALIASES.scryfallId!.test(c))
}
