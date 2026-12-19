import { useState, useEffect, useCallback } from 'react'
import StoryPeople from './StoryPeople'
import { Eye, Send, Heart, Loader2, ExternalLink, AlertTriangle, ChevronDown, ChevronUp, Search } from 'lucide-react'

const API = import.meta.env.VITE_API_URL || 'http://localhost:3002/api'

async function api(path, options = {}) {
  const res = await fetch(`${API}/social-selling${path}`, { headers: { 'Content-Type': 'application/json' }, ...options })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data?.message || `Erro ${res.status}`)
  return data
}

const fmt = (iso) =>
  new Date(iso).toLocaleString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })

/** Curtiu primeiro, depois quem mais viu stories: são os perfis mais quentes. */
const byHeat = (a, b) => Number(b.liked) - Number(a.liked) || b.seen - a.seen || a.username.localeCompare(b.username)

export default function SocialStories() {
  const [mode, setMode] = useState('pessoas')
  const [data, setData] = useState(null)
  const [openId, setOpenId] = useState(null)
  const [search, setSearch] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [posting, setPosting] = useState(false)

  const load = useCallback(async () => {
    try {
      setData(await api('/stories'))
    } catch (err) {
      setError(err.message)
    }
  }, [])

  const request = data?.request || {}
  const waiting = !!request.requestedAt && !request.finishedAt && Date.now() - new Date(request.requestedAt).getTime() < 15 * 60_000

  useEffect(() => { load() }, [load])
  useEffect(() => {
    const t = setInterval(load, waiting ? 5000 : 30000)
    return () => clearInterval(t)
  }, [load, waiting])

  const capture = async () => {
    setSending(true)
    setError('')
    try {
      await api('/stories/capture', { method: 'POST' })
      await load()
    } catch (err) {
      setError(err.message)
    } finally {
      setSending(false)
    }
  }

  const posted = async () => {
    setPosting(true)
    setError('')
    setNotice('')
    try {
      const r = await api('/stories/posted', { method: 'POST' })
      await load()
      setNotice(!r.live
        ? 'O Instagram não mostra nenhum story no ar. Espere um minuto e clique de novo.'
        : r.added ? `${r.added} story(ies) registrado(s). A captura fica para 22h depois da postagem.`
          : 'Esse story já estava registrado.')
    } catch (err) {
      setError(err.message)
    } finally {
      setPosting(false)
    }
  }

  const stories = data?.stories || []
  const term = search.trim().toLowerCase().replace(/^@/, '')

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <button onClick={posted} disabled={posting}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-violet-600 text-white hover:bg-violet-700 disabled:opacity-60">
          {posting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          Postei story
        </button>
        <button onClick={capture} disabled={sending || waiting}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-60">
          {sending || waiting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Eye className="w-4 h-4" />}
          {waiting ? (request.startedAt ? 'Lendo os stories…' : 'Aguardando a extensão…') : 'Capturar quem viu'}
        </button>
        <p className="text-xs text-slate-500">
          {waiting
            ? 'Deixe o Chrome aberto e não mexa na aba que a extensão abrir.'
            : request.finishedAt
              ? `Última captura: ${fmt(request.finishedAt)} · ${request.captured || 0} story(ies)`
              : 'Postou? Clique em “Postei story”. A captura sai 22h depois.'}
        </p>
      </div>

      {notice && <p className="text-sm text-slate-600">{notice}</p>}

      {(error || (!waiting && request.error)) && (
        <p className="px-3 py-2 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" /> {error || request.error}
        </p>
      )}

      <div className="flex gap-4 border-b border-slate-200">
        {[['pessoas', 'Acompanhamento'], ['stories', 'Por story']].map(([key, label]) => (
          <button key={key} onClick={() => setMode(key)}
            className={`pb-2 -mb-px text-sm border-b-2 ${mode === key ? 'border-violet-600 text-violet-700 font-medium' : 'border-transparent text-slate-500'}`}>
            {label}
          </button>
        ))}
      </div>

      {mode === 'pessoas' ? <StoryPeople refreshKey={request.finishedAt} /> : (<>
      {stories.length > 0 && (
        <label className="relative block max-w-xs">
          <Search className="w-4 h-4 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar @ ou nome"
            className="w-full pl-8 pr-3 py-1.5 text-sm border border-slate-200 rounded-lg" />
        </label>
      )}

      {!data ? (
        <p className="text-sm text-slate-400">Carregando…</p>
      ) : stories.length === 0 ? (
        <p className="text-sm text-slate-500 bg-white border border-slate-200 rounded-xl px-4 py-6 text-center">
          Nenhum story capturado ainda. Com um story no ar, clique em “Capturar quem viu”.
        </p>
      ) : stories.map((story) => {
        const open = term ? true : openId === story.id
        const list = story.viewers
          .filter((v) => !term || v.username.includes(term) || (v.fullName || '').toLowerCase().includes(term))
          .sort(byHeat)
        const likes = story.viewers.filter((v) => v.liked).length
        return (
          <section key={story.id} className="bg-white border border-slate-200 rounded-xl">
            <button onClick={() => setOpenId(open ? null : story.id)} className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left">
              <span>
                <span className="block text-sm font-semibold text-slate-800">Story de {fmt(story.takenAt)}</span>
                <span className="text-xs text-slate-500">
                  {story.capturedAt ? `${story.viewCount} viram · ${story.viewers.length} listados${likes ? ` · ${likes} curtiram` : ''}` : story.scheduledFor ? 'Ainda não capturado' : 'Expirou sem captura'}
                  {story.scheduledFor ? ` · captura agendada para ${fmt(story.scheduledFor)}` : ''}
                </span>
              </span>
              {open ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
            </button>
            {open && (
              <ul className="border-t border-slate-100 divide-y divide-slate-100">
                {list.map((v) => (
                  <li key={v.username} className="px-4 py-2 flex flex-wrap items-center gap-2">
                    <a href={`https://www.instagram.com/${v.username}/`} target="_blank" rel="noreferrer"
                      className="text-sm font-medium text-slate-800 hover:text-violet-700 inline-flex items-center gap-1">
                      @{v.username} <ExternalLink className="w-3 h-3 text-slate-400" />
                    </a>
                    {v.fullName && <span className="text-xs text-slate-500">{v.fullName}</span>}
                    {v.liked && <Heart className="w-3.5 h-3.5 text-rose-500 fill-rose-500" aria-label="Curtiu" />}
                    {v.seen > 1 && <span className="text-[11px] px-2 py-0.5 rounded-full bg-orange-50 text-orange-700">viu {v.seen} stories</span>}
                    {v.isLead && <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700">já é lead</span>}
                  </li>
                ))}
                {!list.length && <li className="px-4 py-3 text-xs text-slate-400">Ninguém encontrado</li>}
              </ul>
            )}
          </section>
        )
      })}
      </>)}
    </div>
  )
}
