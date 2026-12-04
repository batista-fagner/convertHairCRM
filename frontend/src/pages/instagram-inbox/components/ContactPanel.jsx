import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Sparkles, PauseCircle, RotateCcw, MessageCircle, ExternalLink, Mail, Clock, UserPlus, CheckCircle2 } from 'lucide-react'
import { getAvatarColor, getInitials, formatDuration, timeAgo, igDisplayName, igHandle } from '../../../lib/format'
import { igInboxApi } from '../../../lib/igInboxApi'

function Field({ label, children }) {
  return (
    <div>
      <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-widest mb-1">{label}</p>
      {children}
    </div>
  )
}

function OriginBlock({ contact, originEvent }) {
  if (contact.originType === 'comment') {
    return (
      <div className="rounded-xl border border-slate-200 p-3 space-y-2">
        {originEvent?.postThumbnail ? (
          <img src={originEvent.postThumbnail} alt="" className="w-full h-28 object-cover rounded-lg" />
        ) : null}
        <p className="text-xs text-slate-600">
          Comentou: <span className="italic text-slate-500">"{contact.originCommentText || 'sem texto salvo'}"</span>
        </p>
        {originEvent?.postPermalink && (
          <a
            href={originEvent.postPermalink}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-1 text-[11px] text-fuchsia-600 hover:text-fuchsia-700 font-semibold"
          >
            Ver post <ExternalLink className="w-3 h-3" />
          </a>
        )}
      </div>
    )
  }
  return (
    <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
      <p className="text-xs text-slate-500 flex items-center gap-1.5">
        <MessageCircle className="w-3.5 h-3.5" />
        Iniciou via DM direta (sem post/anúncio de origem)
      </p>
    </div>
  )
}

function CommentTimeline({ events }) {
  if (events === null) return <p className="text-xs text-slate-400">Carregando…</p>
  if (events.length === 0) return null

  return (
    <Field label="Jornada (comentários)">
      <div className="space-y-2">
        {events.map((e) => (
          <div key={e.id} className="flex items-start gap-2 text-xs">
            <span className="text-slate-300 mt-0.5">•</span>
            <div className="min-w-0">
              <p className="text-slate-600 truncate">"{e.commentText}"</p>
              <p className="text-[10px] text-slate-400">
                {timeAgo(e.createdAt)} {e.matchedAutomationId ? '· disparou automação' : '· sem automação'}
              </p>
            </div>
          </div>
        ))}
      </div>
    </Field>
  )
}

const STAGE_LABEL = {
  novo: 'Novo',
  atendimento: 'Atendimento',
  'nao-qualificado': 'Não qualificado',
  qualificado: 'Qualificado',
  'ja-fez-prompt': 'Já fez prompt',
  'ja-apresentado': 'Já apresentado',
  'em-negociacao': 'Em negociação',
  vendeu: 'Vendeu',
  perdido: 'Perdido',
}

/** Operador identificou que a conversa é lead → cria o card na raia "Novo" do Kanban. */
function KanbanLeadBlock({ contact }) {
  const [lead, setLead] = useState(undefined) // undefined = carregando, null = ainda não é lead
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  useEffect(() => {
    let cancelled = false
    setLead(undefined)
    setOpen(false)
    igInboxApi
      .getLead(contact.id)
      .then((res) => !cancelled && setLead(res.lead))
      .catch(() => !cancelled && setLead(null))
    return () => {
      cancelled = true
    }
  }, [contact.id])

  function startForm() {
    setName(contact.igName || contact.igUsername || '')
    setPhone('')
    setNote('')
    setError(null)
    setOpen(true)
  }

  async function save() {
    setSaving(true)
    setError(null)
    try {
      const res = await igInboxApi.createLead(contact.id, { name, phone, note })
      setLead(res.lead)
      setOpen(false)
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  if (lead === undefined) return null

  if (lead) {
    return (
      <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2.5 space-y-1">
        <p className="text-xs font-semibold text-emerald-700 flex items-center gap-1.5">
          <CheckCircle2 className="w-3.5 h-3.5" />
          Já está no Kanban
        </p>
        <p className="text-[11px] text-emerald-700/80">
          {lead.name} · raia {STAGE_LABEL[lead.kanbanStage] || lead.kanbanStage}
          {lead.phone?.startsWith('ig:') && ' · sem WhatsApp'}
        </p>
        <Link to="/kanban" className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:text-emerald-800">
          Abrir Kanban <ExternalLink className="w-3 h-3" />
        </Link>
      </div>
    )
  }

  if (!open) {
    return (
      <button
        onClick={startForm}
        className="w-full flex items-center justify-center gap-1.5 py-2 rounded-lg bg-fuchsia-500 text-white text-xs font-semibold hover:bg-fuchsia-600 transition"
      >
        <UserPlus className="w-3.5 h-3.5" />
        Mandar pro Kanban como lead
      </button>
    )
  }

  const input =
    'w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-700 focus:outline-none focus:ring-2 focus:ring-fuchsia-200 focus:border-fuchsia-400'

  return (
    <div className="rounded-xl border border-fuchsia-200 bg-fuchsia-50/40 p-3 space-y-2.5">
      <p className="text-xs font-semibold text-slate-700">Novo lead no Kanban (raia Novo)</p>
      <div className="space-y-1">
        <label htmlFor="ig-lead-name" className="text-[10px] font-semibold text-slate-500 uppercase tracking-wide">Nome</label>
        <input id="ig-lead-name" value={name} onChange={(e) => setName(e.target.value)} className={input} />
      </div>
      <div className="space-y-1">
        <label htmlFor="ig-lead-phone" className="text-[10px] font-semibold text-slate-500 uppercase tracking-wide">
          WhatsApp <span className="normal-case font-normal text-slate-400">(opcional)</span>
        </label>
        <input
          id="ig-lead-phone"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="71 99999-8888"
          inputMode="tel"
          className={input}
        />
      </div>
      <div className="space-y-1">
        <label htmlFor="ig-lead-note" className="text-[10px] font-semibold text-slate-500 uppercase tracking-wide">
          Nota <span className="normal-case font-normal text-slate-400">(opcional)</span>
        </label>
        <textarea
          id="ig-lead-note"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={2}
          placeholder="Ex.: vende mega hair, quer saber o preço"
          className={`${input} resize-none`}
        />
      </div>
      {error && <p className="text-[11px] text-rose-600">{error}</p>}
      <div className="flex gap-2">
        <button
          onClick={save}
          disabled={saving}
          className="flex-1 py-1.5 rounded-lg bg-fuchsia-500 text-white text-xs font-semibold hover:bg-fuchsia-600 disabled:opacity-60 transition"
        >
          {saving ? 'Salvando…' : 'Criar lead'}
        </button>
        <button
          onClick={() => setOpen(false)}
          disabled={saving}
          className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-600 text-xs font-semibold hover:bg-slate-50 transition"
        >
          Cancelar
        </button>
      </div>
    </div>
  )
}

export default function ContactPanel({ contact, onToggleAi, onResetContext }) {
  const name = igDisplayName(contact)
  const handle = igHandle(contact)
  const [events, setEvents] = useState(null)

  useEffect(() => {
    let cancelled = false
    igInboxApi
      .listCommentEvents(contact.id)
      .then((data) => {
        if (!cancelled) setEvents(data)
      })
      .catch(() => {
        if (!cancelled) setEvents([])
      })
    return () => {
      cancelled = true
    }
  }, [contact.id])

  const originEvent = events?.find((e) => e.postId === contact.originPostId) || events?.[0]

  const timeToLead =
    contact.email && contact.emailCapturedAt
      ? formatDuration(new Date(contact.emailCapturedAt).getTime() - new Date(contact.createdAt).getTime())
      : null

  return (
    <aside className="w-80 shrink-0 bg-white border-l border-slate-200 overflow-y-auto">
      <div className="p-5 space-y-5">
        {/* Identidade */}
        <div className="flex flex-col items-center text-center gap-2">
          <div
            className={`w-16 h-16 rounded-full ${getAvatarColor(name)} flex items-center justify-center text-white text-xl font-bold`}
          >
            {getInitials(name.replace('@', ''))}
          </div>
          <p className="text-sm font-semibold text-slate-800">{name}</p>
          {handle && <p className="-mt-1.5 text-xs text-slate-400">{handle}</p>}
        </div>

        <KanbanLeadBlock contact={contact} />

        {/* Origem */}
        <Field label="Origem">
          <OriginBlock contact={contact} originEvent={originEvent} />
        </Field>

        {/* Status da IA */}
        <div className="flex items-center justify-between rounded-xl bg-slate-50 border border-slate-200 px-3 py-2.5">
          <div className="flex items-center gap-1.5">
            {contact.aiPaused ? (
              <PauseCircle className="w-4 h-4 text-amber-500" />
            ) : (
              <Sparkles className="w-4 h-4 text-fuchsia-500" />
            )}
            <span className="text-xs font-semibold text-slate-700">Agente IA</span>
          </div>
          <button
            onClick={() => onToggleAi(!contact.aiPaused)}
            className={`relative w-10 h-5 rounded-full transition ${contact.aiPaused ? 'bg-slate-300' : 'bg-fuchsia-500'}`}
            title={contact.aiPaused ? 'Reativar' : 'Pausar'}
          >
            <span
              className={`absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-all ${
                contact.aiPaused ? 'left-0.5' : 'left-[22px]'
              }`}
            />
          </button>
        </div>

        <button
          onClick={onResetContext}
          className="w-full flex items-center justify-center gap-1.5 py-2 rounded-lg bg-slate-100 text-slate-600 text-xs font-semibold hover:bg-slate-200 transition"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Reiniciar contexto
        </button>

        {/* Email / tempo até virar lead */}
        {contact.email && (
          <Field label="Lead capturado">
            <div className="space-y-1">
              <p className="text-xs text-slate-600 flex items-center gap-1.5">
                <Mail className="w-3.5 h-3.5 text-slate-400" />
                {contact.email}
              </p>
              {timeToLead && (
                <p className="text-xs text-emerald-600 flex items-center gap-1.5 font-medium">
                  <Clock className="w-3.5 h-3.5" />
                  Qualificado em {timeToLead}
                </p>
              )}
            </div>
          </Field>
        )}

        <CommentTimeline events={events} />
      </div>
    </aside>
  )
}
