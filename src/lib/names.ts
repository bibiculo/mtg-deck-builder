/** Nombre de la cara frontal, en minúsculas: sirve de clave para comparar cartas. */
export const normName = (name: string) => name.split(' // ')[0].trim().toLowerCase()

/** Como normName, pero sin tildes, apóstrofos raros ni signos: para comparar nombres escritos a mano. */
export const looseName = (name: string) =>
  name
    .split(/\s*\/\/?\s*/)[0]
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/æ/g, 'ae')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

export const BASIC_NAME = /^(Plains|Island|Swamp|Mountain|Forest|Wastes|Snow-Covered (Plains|Island|Swamp|Mountain|Forest|Wastes))$/

export const newId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-3)
