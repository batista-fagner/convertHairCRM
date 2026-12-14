import { useEffect, useState } from 'react'
import { CheckCircle2, AlertCircle, X } from 'lucide-react'
import { TOAST_EVENT } from '../lib/toast'

// Avisos de ação no canto da tela. Renderize uma vez por página e dispare com
// toast.ok('...') / toast.error('...') de lib/toast.
export default function Toaster() {
  const [items, setItems] = useState([])

  const dismiss = (id) => setItems((prev) => prev.filter((t) => t.id !== id))

  useEffect(() => {
    const onToast = (e) => {
      const item = e.detail
      setItems((prev) => [...prev.slice(-3), item])
      setTimeout(() => dismiss(item.id), item.ok ? 4000 : 7000)
    }
    window.addEventListener(TOAST_EVENT, onToast)
    return () => window.removeEventListener(TOAST_EVENT, onToast)
  }, [])

  return (
    <div aria-live="polite" className="fixed top-4 right-4 z-[200] flex flex-col gap-2 w-[min(360px,calc(100vw-2rem))] pointer-events-none">
      {items.map((t) => (
        <div
          key={t.id}
          role={t.ok ? 'status' : 'alert'}
          className={`pointer-events-auto flex items-start gap-2 rounded-xl px-4 py-3 text-sm font-medium text-white shadow-lg ${t.ok ? 'bg-emerald-600' : 'bg-red-600'}`}
        >
          {t.ok ? <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" /> : <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />}
          <span className="flex-1">{t.text}</span>
          <button onClick={() => dismiss(t.id)} aria-label="Fechar aviso" className="opacity-80 hover:opacity-100">
            <X className="w-4 h-4" />
          </button>
        </div>
      ))}
    </div>
  )
}
