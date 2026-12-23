export interface ToastMessage {
  text: string
  action?: { label: string; run: () => void }
}

/** Aviso breve abajo de la pantalla: «añadida a deseos», «borrada · Deshacer»… */
export function toast(text: string, action?: ToastMessage['action']) {
  window.dispatchEvent(new CustomEvent<ToastMessage>('toast', { detail: { text, action } }))
}

export async function copyText(text: string, done = 'Copiado') {
  try {
    await navigator.clipboard.writeText(text)
    toast(done)
    return true
  } catch {
    toast('Tu navegador no deja copiar. Selecciona el texto a mano.')
    return false
  }
}
