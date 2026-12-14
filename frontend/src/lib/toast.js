export const TOAST_EVENT = 'crm:toast'

let seq = 0
const emit = (ok, text) =>
  window.dispatchEvent(new CustomEvent(TOAST_EVENT, { detail: { id: ++seq, ok, text } }))

export const toast = {
  ok: (text) => emit(true, text),
  error: (text) => emit(false, text),
}
