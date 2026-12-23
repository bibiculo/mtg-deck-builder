export function formatMoney(value: number, currency = 'EUR') {
  return new Intl.NumberFormat('es-ES', { style: 'currency', currency }).format(value)
}

export const formatDate = (d: string | number | Date) => new Date(d).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' })

export const count = (n: number, one: string, many: string) => `${n.toLocaleString('es-ES')} ${n === 1 ? one : many}`

/** Página de EDHREC de un comandante (solo enlazamos; no usamos sus datos). */
export const edhrecUrl = (name: string) =>
  'https://edhrec.com/commanders/' +
  name
    .split(' // ')[0]
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’,.!?:"]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
