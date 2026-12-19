import { useState, useEffect, useCallback } from 'react'
import { Heart, ExternalLink, Search, Undo2, EyeOff, RotateCcw } from 'lucide-react'

const API = import.meta.env.VITE_API_URL || 'http://localhost:3002/api'

const ACTIONS = { curti: 'Curti', comentei: 'Comentei', abordei: 'Abordei' }

const FILTERS = [
  { key: 'todos', label: 'Todos', test: (p) => !p.ignored },
  { key: 'frequentes', label: 'Viu em 3+ dias', test: (p) => !p.ignored && p.days >= 3 },
  { key: 'curtiu', label: 'Curtiu', test: (p) => !p.ignored && p.likes > 0 },
  { key: 'interagindo', label: 'Interagindo', test: (p) => !p.ignored && p.actions.length > 0 && !p.actions.some((a) => a.type === 'abordei') },
  { key: 'abordados', label: 'Abordados', test: (p) => !p.ignored && p.actions.some((a) => a.type === 'abordei') },
  { key: 'ignorados', label: 'Ignorados', test: (p) => p.ignored },
]

const short = (iso) => new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })

/** Quem acompanha mais aparece primeiro: dias diferentes, depois stories e curtidas. */
const byHeat = (a, b) => b.days - a.days || b.stories - a.stories || b.likes - a.likes || a.username.localeCompare(b.username)

export default function StoryPeople({ refreshKey }) {
  const [data, setData] = useState(null)
  const [filter, setFilter] = useState('todos')
  const [search, setSearch] = useState('')
  const [limit, setLimit] = useState(100)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    try {
      const res = await fetch(`${API}/social-selling/stories/people`)
      if (!res.ok) throw new Error(`Erro ${res.status}`)
      setData(await res.json())
    } catch (err) {
      setError(err.message)
    }
  }, [])

  useEffect(() => { load() }, [load, refreshKey])

  const mark = async (username, type) => {
    setError('')
    try {
      const res = await fetch(`${API}/social-selling/stories/people/${encodeURIComponent(username)}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type }),
      })
      if (!res.ok) throw new Error(`Não salvou (erro ${res.status})`)
      const saved = await res.json()
      setData((d) => ({ ...d, people: d.people.map((p) => (p.username === saved.username ? { ...p, ...saved } : p)) }))
    } catch (err) {
      setError(`@${username}: ${err.message}`)
    }
  }

  if (!data) return <p className="text-sm text-slate-400">{error || 'Carregando…'}</p>

  const term = search.trim().toLowerCase().replace(/^@/, '')
  const test = FILTERS.find((f) => f.key === filter).test
  const list = data.people
    .filter((p) => test(p) && (!term || p.username.includes(term) || (p.fullName || '').toLowerCase().includes(term)))
    .sort(byHeat)

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {FILTERS.map((f) => (
          <button key={f.key} onClick={() => { setFilter(f.key); setLimit(100) }}
            className={`px-3 py-1 rounded-full text-xs border ${filter === f.key ? 'bg-violet-600 border-violet-600 text-white' : 'bg-white border-slate-200 text-slate-600'}`}>
            {f.label} ({data.people.filter(f.test).length})
          </button>
        ))}
        <label className="relative ml-auto">
          <Search className="w-4 h-4 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar @ ou nome"
            className="pl-8 pr-3 py-1.5 text-sm border border-slate-200 rounded-lg" />
        </label>
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}

      <ul className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
        {list.slice(0, limit).map((p) => (
          <li key={p.username} className="px-4 py-3 flex flex-wrap items-center gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <a href={`https://www.instagram.com/${p.username}/`} target="_blank" rel="noreferrer"
                  className="text-sm font-semibold text-slate-800 hover:text-violet-700 inline-flex items-center gap-1">
                  @{p.username} <ExternalLink className="w-3 h-3 text-slate-400" />
                </a>
                {p.fullName && <span className="text-xs text-slate-500">{p.fullName}</span>}
                {p.followed && <span className="text-[11px] px-2 py-0.5 rounded-full bg-violet-50 text-violet-700">seguiu</span>}
                {p.comments > 0 && <span className="text-[11px] px-2 py-0.5 rounded-full bg-violet-50 text-violet-700">comentou</span>}
                {p.isLead && <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700">já é lead</span>}
              </div>
              <p className="mt-0.5 text-xs text-slate-500 flex flex-wrap items-center gap-x-2">
                <span>{p.stories} de {data.totalStories} stories · {p.days} {p.days === 1 ? 'dia' : 'dias'} · último {short(p.lastSeen)}</span>
                {p.likes > 0 && <span className="inline-flex items-center gap-1 text-rose-600"><Heart className="w-3 h-3 fill-rose-500" /> {p.likes}</span>}
              </p>
              {p.actions.length > 0 && (
                <p className="mt-0.5 text-xs text-slate-600">
                  {p.actions.map((a) => `${ACTIONS[a.type]} ${short(a.at)}`).join(' · ')}
                  <button onClick={() => mark(p.username, 'desfazer')} aria-label="Desfazer a última marcação" title="Desfazer a última"
                    className="ml-1.5 align-middle text-slate-400 hover:text-slate-700"><Undo2 className="w-3.5 h-3.5" /></button>
                </p>
              )}
            </div>
            {p.ignored ? (
              <button onClick={() => mark(p.username, 'restaurar')}
                className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 text-slate-600 inline-flex items-center gap-1">
                <RotateCcw className="w-3.5 h-3.5" /> Restaurar
              </button>
            ) : (
              <div className="flex items-center gap-1.5">
                {Object.entries(ACTIONS).map(([type, label]) => (
                  <button key={type} onClick={() => mark(p.username, type)}
                    className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 text-slate-700 hover:bg-violet-50 hover:border-violet-300">
                    {label}
                  </button>
                ))}
                <button onClick={() => mark(p.username, 'ignorar')} aria-label={`Ignorar @${p.username}`} title="Ignorar"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50"><EyeOff className="w-4 h-4" /></button>
              </div>
            )}
          </li>
        ))}
        {!list.length && <li className="px-4 py-6 text-sm text-slate-400 text-center">Ninguém aqui ainda.</li>}
      </ul>
      {list.length > limit && (
        <button onClick={() => setLimit((l) => l + 100)} className="text-sm text-violet-700">Mostrar mais ({list.length - limit})</button>
      )}
    </div>
  )
}
