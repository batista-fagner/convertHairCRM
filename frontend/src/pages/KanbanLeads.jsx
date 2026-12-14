import { useState, useEffect, useRef, useCallback, useMemo, useSyncExternalStore } from 'react'
import { DndContext, DragOverlay, useDraggable, useDroppable, PointerSensor, useSensor, useSensors } from '@dnd-kit/core'
import { io } from 'socket.io-client'
import { socketOptions, getUser } from '../lib/auth'
import { ClipboardList, ListChecks, Flame, Snowflake, UserPlus, XCircle, Phone, Mail, UserCheck, Loader2, X, MessageCircle, PauseCircle, Bot, MoreVertical, Pencil, Trash2, Play, Eye, EyeOff, Handshake, Trophy, HeadphonesIcon, Paperclip, Send, FileText, Video, StickyNote, ChevronDown, ChevronUp, Plus, CheckCircle2, Megaphone, Search, Layers, Mic, Square, Check, CalendarClock, Zap, RefreshCw, Share2 } from 'lucide-react'

import Toaster from '../components/Toaster'
import { toast } from '../lib/toast'

const API = import.meta.env.VITE_API_URL || 'http://localhost:3002/api'
const SOCKET_URL = API.replace(/\/api\/?$/, '') || 'http://localhost:3002'

// Precisa bater com ORPHAN_CAMPAIGN_FILTER do backend (leads.service.ts)
const ORPHAN_CAMPAIGN = 'orfao'
const ALL_CAMPAIGNS = '__all__'
// Precisa bater com ORGANIC_FILTER do backend (leads.service.ts)
const ORGANIC = '__organico'

const COLUMNS = [
  { id: 'novo',            title: 'Novo Lead',       icon: UserPlus,        accent: 'slate',   dot: 'bg-slate-400' },
  { id: 'atendimento',     title: 'Atendimento',     icon: HeadphonesIcon,  accent: 'indigo',  dot: 'bg-indigo-400' },
  { id: 'nao-qualificado', title: 'Não qualificado', icon: Snowflake,       accent: 'cyan',    dot: 'bg-cyan-400' },
  { id: 'qualificado',     title: 'Qualificado',     icon: Flame,           accent: 'rose',    dot: 'bg-rose-500' },
  { id: 'contactado',      title: 'Contactado',      icon: Phone,           accent: 'teal',    dot: 'bg-teal-400' },
  { id: 'ja-fez-prompt',   title: 'Já fez prompt',   icon: Play,            accent: 'violet',  dot: 'bg-violet-400' },
  { id: 'ja-apresentado',  title: 'Já apresentado',  icon: Eye,             accent: 'blue',    dot: 'bg-blue-400' },
  { id: 'em-negociacao',   title: 'Em negociação',   icon: Handshake,       accent: 'amber',   dot: 'bg-amber-400' },
  { id: 'vendeu',          title: 'Vendeu',           icon: Trophy,          accent: 'emerald', dot: 'bg-emerald-500' },
  { id: 'perdido',         title: 'Lead perdido',    icon: XCircle,         accent: 'red',     dot: 'bg-red-400' },
]

const COLUMN_STYLES = {
  slate:   'bg-slate-50 border-slate-200',
  indigo:  'bg-indigo-50/60 border-indigo-200',
  cyan:    'bg-cyan-50/60 border-cyan-200',
  rose:    'bg-rose-50/60 border-rose-200',
  violet:  'bg-violet-50/60 border-violet-200',
  blue:    'bg-blue-50/60 border-blue-200',
  amber:   'bg-amber-50/60 border-amber-200',
  teal:    'bg-teal-50/60 border-teal-200',
  emerald: 'bg-emerald-50/60 border-emerald-200',
  red:     'bg-red-50/60 border-red-200',
  fuchsia: 'bg-fuchsia-50/60 border-fuchsia-200',
  lime:    'bg-lime-50/60 border-lime-200',
}

// Estilo genérico pras raias que o usuário cria pelo botão "Nova raia" — cicla
// por essa paleta na ordem de criação. Sem ícone por raia (não faz sentido pra
// um título arbitrário), usa Layers pra todas.
const CUSTOM_COLUMN_STYLES = [
  { accent: 'fuchsia', dot: 'bg-fuchsia-400' },
  { accent: 'lime',    dot: 'bg-lime-500' },
  { accent: 'teal',    dot: 'bg-teal-400' },
  { accent: 'indigo',  dot: 'bg-indigo-400' },
  { accent: 'amber',   dot: 'bg-amber-400' },
  { accent: 'cyan',    dot: 'bg-cyan-400' },
]

// Raias criadas pelo usuário (backend/src/common/entities/kanban-custom-stage.entity.ts)
// — complementam COLUMNS. A IA nunca move um lead pra elas sozinha.
function useCustomKanbanStages() {
  const [stages, setStages] = useState([])
  const [loading, setLoading] = useState(true)
  const load = useCallback(() => {
    return fetch(`${API}/leads/kanban-stages`).then((r) => r.json()).then(setStages).catch(() => {})
  }, [])
  useEffect(() => { load().finally(() => setLoading(false)) }, [load])
  return { stages, loading, reload: load, setStages }
}

const AVATAR_COLORS = [
  'bg-violet-500', 'bg-emerald-500', 'bg-amber-500', 'bg-cyan-500',
  'bg-blue-500', 'bg-rose-500', 'bg-indigo-500', 'bg-teal-500',
]

function getInitials(name) {
  if (!name) return '?'
  const parts = name.trim().split(/\s+/)
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase()
  return name.slice(0, 2).toUpperCase()
}

function getAvatarColor(name) {
  if (!name) return AVATAR_COLORS[0]
  let hash = 0
  for (const c of name) hash = c.charCodeAt(0) + ((hash << 5) - hash)
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length]
}

// Foto do Instagram (análise do perfil) primeiro, depois a do WhatsApp; se a
// imagem não abrir, tenta a próxima e por fim as iniciais.
function Avatar({ lead, size = 'w-8 h-8 text-xs' }) {
  const sources = [lead.enrichmentData?.profilePicUrl, lead.avatarUrl].filter(Boolean)
  const [failed, setFailed] = useState(0)
  const src = sources[failed]
  if (src) {
    return (
      <img
        src={src}
        alt={lead.name}
        onError={() => setFailed((n) => n + 1)}
        className={`${size.split(' ').slice(0, 2).join(' ')} rounded-full object-cover shrink-0`}
      />
    )
  }
  return (
    <div className={`${size} rounded-full ${getAvatarColor(lead.name)} flex items-center justify-center text-white font-bold shrink-0`}>
      {getInitials(lead.name)}
    </div>
  )
}

function timeAgo(date) {
  if (!date) return ''
  const diff = Date.now() - new Date(date).getTime()
  const mins = Math.floor(diff / 60000)
  if (mins < 1) return 'agora'
  if (mins < 60) return `há ${mins} min`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `há ${hours}h`
  const days = Math.floor(hours / 24)
  return `há ${days}d`
}

function formatPhone(phone) {
  // `ig:<id>` = veio da inbox do Instagram sem WhatsApp (telefone provisório).
  if (!phone || phone.startsWith('ig:')) return null
  const d = phone.replace(/\D/g, '')
  const local = d.startsWith('55') ? d.slice(2) : d
  if (local.length === 11) return `(${local.slice(0, 2)}) ${local.slice(2, 7)}-${local.slice(7)}`
  if (local.length === 10) return `(${local.slice(0, 2)}) ${local.slice(2, 6)}-${local.slice(6)}`
  return phone
}

// Modo demonstração: oculta o número do lead na tela (ex.: print/tela compartilhada),
// sem precisar de deploy pra ligar/desligar. Estado global simples (não é dado
// sensível de servidor, só uma preferência de UI), persistido só neste navegador.
let demoModeValue = typeof localStorage !== 'undefined' && localStorage.getItem('crm_demo_mode') === '1'
const demoModeListeners = new Set()
function setDemoMode(value) {
  demoModeValue = value
  try { localStorage.setItem('crm_demo_mode', value ? '1' : '0') } catch {}
  demoModeListeners.forEach((fn) => fn())
}
function useDemoMode() {
  return useSyncExternalStore(
    (cb) => { demoModeListeners.add(cb); return () => demoModeListeners.delete(cb) },
    () => demoModeValue,
  )
}

function maskPhone(phone) {
  const formatted = formatPhone(phone)
  return formatted ? formatted.replace(/\d/g, '•') : formatted
}

function displayPhone(phone, demoMode) {
  return demoMode ? maskPhone(phone) : formatPhone(phone)
}

const waLink = (phone) => `https://wa.me/${String(phone).replace(/\D/g, '')}`

// Ligação: disca no formato nacional (DDD + número, sem +55) — mesmo do Cold Call;
// o +55 falhava em alguns números via iPhone/Continuity.
const telLink = (phone) => {
  const digits = String(phone).replace(/\D/g, '')
  return `tel:${digits.startsWith('55') && digits.length >= 12 ? digits.slice(2) : digits}`
}

const stopDrag = (e) => e.stopPropagation()

function CardPhone({ phone, demoMode }) {
  const shown = displayPhone(phone, demoMode)
  if (!shown) return null
  if (demoMode) {
    return (
      <p className="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5">
        <Phone className="w-3 h-3" /> {shown}
      </p>
    )
  }
  return (
    <div className="flex items-center gap-1 mt-1 flex-wrap">
      <a
        href={telLink(phone)}
        onClick={stopDrag}
        onPointerDown={stopDrag}
        title="Ligar"
        className="flex items-center gap-0.5 text-[10px] font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded px-1.5 py-0.5"
      >
        <Phone className="w-3 h-3" /> {shown}
      </a>
      <a
        href={waLink(phone)}
        target="_blank"
        rel="noopener noreferrer"
        onClick={stopDrag}
        onPointerDown={stopDrag}
        title="Abrir no WhatsApp"
        className="flex items-center gap-0.5 text-[10px] font-medium text-green-700 bg-green-50 hover:bg-green-100 rounded px-1.5 py-0.5"
      >
        <MessageCircle className="w-3 h-3" /> WhatsApp
      </a>
    </div>
  )
}

function lastMessage(lead) {
  const ctx = Array.isArray(lead.aiContext) ? lead.aiContext : []
  for (let i = ctx.length - 1; i >= 0; i--) {
    if (ctx[i]?.content) return ctx[i].content
  }
  return null
}

const TEMP_BADGE = {
  quente: { label: '🔥 Quente', className: 'bg-rose-100 text-rose-700' },
  morno:  { label: '🌤 Morno',  className: 'bg-amber-100 text-amber-700' },
  frio:   { label: '❄️ Frio',   className: 'bg-cyan-100 text-cyan-700' },
}

function formatMeeting(value) {
  return new Date(value).toLocaleString('pt-BR', {
    timeZone: 'America/Sao_Paulo', weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
  })
}

function toDatetimeLocalValue(value) {
  if (!value) return ''
  const d = new Date(value)
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function MeetingBadge({ meetingAt }) {
  if (!meetingAt) return null
  const past = new Date(meetingAt).getTime() < Date.now()
  return (
    <span
      className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium flex items-center gap-0.5 ${past ? 'bg-slate-100 text-slate-500' : 'bg-sky-100 text-sky-700'}`}
      title={past ? 'Reunião já passou' : 'Reunião agendada com o closer'}
    >
      <CalendarClock className="w-3 h-3" /> {formatMeeting(meetingAt)}
    </span>
  )
}

// Visual puro do card (reusado no card e no DragOverlay)
function CardContent({ lead, overlay = false }) {
  const msg = lastMessage(lead)
  const temp = TEMP_BADGE[lead.temperature]
  const demoMode = useDemoMode()
  return (
    <div
      className={`bg-white rounded-xl ${lead.utmSource === 'formulario-instantaneo' ? 'border-2 border-blue-500' : lead.tags?.includes('quiz_contato') ? 'border-2 border-amber-500' : 'border border-slate-200'} p-3 select-none ${
        overlay ? 'shadow-xl rotate-2 cursor-grabbing' : 'shadow-sm hover:shadow-md'
      } ${lead._handoff ? 'ring-2 ring-rose-400' : ''}`}
    >
      <div className="flex items-start gap-2.5">
        <Avatar lead={lead} size="w-8 h-8 text-xs" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-1">
            <p className="font-semibold text-slate-800 text-sm truncate">{lead.name}</p>
            <span className="text-[10px] text-slate-400 shrink-0">{timeAgo(lead.waLastMessageAt || lead.updatedAt)}</span>
          </div>
          <CardPhone phone={lead.phone} demoMode={demoMode} />
          {lead.email && (
            <p className="text-[11px] text-slate-500 flex items-center gap-1 truncate">
              <Mail className="w-3 h-3 shrink-0" /> {lead.email}
            </p>
          )}
        </div>
      </div>

      {msg && <p className="text-[11px] text-slate-500 mt-2 line-clamp-2 italic">"{msg}"</p>}

      <div className="flex items-center gap-1.5 mt-2 flex-wrap">
        {lead.tags?.includes('quiz_contato') && (
          <span
            className="text-[10px] px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800 font-medium flex items-center gap-0.5"
            title={`Deixou o contato no quiz${lead.quizSlug ? ` "${lead.quizSlug}"` : ''}${lead.quizVariant ? ` (título ${lead.quizVariant})` : ''}`}
          >
            <ListChecks className="w-3 h-3 shrink-0" /> Quiz
          </span>
        )}
        {lead.tags?.includes('organico') && (
          <span
            className="text-[10px] px-1.5 py-0.5 rounded-full bg-emerald-600 text-white font-semibold"
            title={`Veio do link orgânico${lead.quizSlug ? ` "${lead.quizSlug}"` : ''} (sem anúncio)`}
          >
            🌱 Orgânico
          </span>
        )}
        {lead.tags?.includes('instagram_dm') && (
          <span
            className="text-[10px] px-1.5 py-0.5 rounded-full bg-fuchsia-600 text-white font-semibold"
            title={`Mandado da inbox do Instagram${lead.instagram ? ` (@${lead.instagram})` : ''}${lead.phone?.startsWith('ig:') ? ' — ainda sem WhatsApp' : ''}`}
          >
            📸 Instagram
          </span>
        )}
        {lead.quizVariant && (
          <span
            className="text-[10px] px-1.5 py-0.5 rounded-full bg-violet-600 text-white font-semibold"
            title={`Veio da página com o título "${lead.quizVariant}"`}
          >
            🎯 {lead.quizVariant}
          </span>
        )}
        {lead.aiAgent === 'efraim' && (
          <span
            className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium ${lead.aiPaused ? 'bg-slate-100 text-slate-500' : 'bg-amber-500 text-white'}`}
            title={lead.aiPaused ? 'Efraim já passou a conversa pra equipe' : 'Efraim (IA do quiz) está conversando'}
          >
            Efraim
          </span>
        )}
        {lead.utmSource === 'formulario-instantaneo' && (
          <span
            className="text-[10px] px-1.5 py-0.5 rounded-full bg-indigo-100 text-indigo-700 font-medium flex items-center gap-0.5"
            title="Veio do Formulário Instantâneo (Meta Lead Ads)"
          >
            <ClipboardList className="w-3 h-3 shrink-0" /> Form
          </span>
        )}
        {lead.isMql && <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700 font-medium">🎯 MQL</span>}
        {lead.tags?.includes('mql_premium') && <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-700 font-medium">⭐ Premium</span>}
        {lead.tags?.includes('entrou_no_grupo') && <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-violet-100 text-violet-700 font-medium">🎟️ No grupo</span>}
        {lead.tags?.includes('greenn_comprou') && <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-green-100 text-green-700 font-medium">🛒 Comprou</span>}
        {lead.tags?.includes('greenn_pix_pendente') && <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-orange-100 text-orange-700 font-medium">⏳ Pix pendente</span>}
        {lead.tags?.includes('greenn_carrinho_abandonado') && <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-rose-100 text-rose-700 font-medium">🛑 Abandonou carrinho</span>}
        {temp && <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium ${temp.className}`}>{temp.label}</span>}
        {(lead.ctwaAdTitle || lead.ctwaClid) && (
          <span
            className="text-[10px] px-1.5 py-0.5 rounded-full bg-blue-100 text-blue-700 font-medium flex items-center gap-0.5 max-w-[140px]"
            title={lead.ctwaAdTitle ? `Anúncio: ${lead.ctwaAdTitle}` : 'Veio de anúncio (Click-to-WhatsApp)'}
          >
            <Megaphone className="w-3 h-3 shrink-0" /> <span className="truncate">{lead.ctwaAdTitle || 'Anúncio'}</span>
          </span>
        )}
        {lead._handoff && (
          <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-rose-600 text-white font-medium flex items-center gap-0.5">
            <UserCheck className="w-3 h-3" /> Passar pro closer
          </span>
        )}
        {lead.assignedTo && (
          <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-violet-100 text-violet-700 font-medium">
            👤 {lead.assignedTo}
          </span>
        )}
        <MeetingBadge meetingAt={lead.meetingAt} />
        {lead.followupSentAt && (
          <span
            className="text-[10px] px-1.5 py-0.5 rounded-full bg-teal-100 text-teal-700 font-medium flex items-center gap-0.5"
            title={`Follow-up enviado em ${new Date(lead.followupSentAt).toLocaleString('pt-BR')}`}
          >
            <Send className="w-3 h-3" /> Follow-up enviado
          </span>
        )}
      </div>
    </div>
  )
}

function LeadCard({ lead, onOpen, onEdit, onDelete }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: lead.id })
  const [menu, setMenu] = useState(false)
  const msg = lastMessage(lead)
  const temp = TEMP_BADGE[lead.temperature]
  const demoMode = useDemoMode()
  const stop = (e) => { e.stopPropagation() }

  return (
    <div
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      onClick={onOpen}
      className={`bg-white rounded-xl ${lead.utmSource === 'formulario-instantaneo' ? 'border-2 border-blue-500' : lead.tags?.includes('quiz_contato') ? 'border-2 border-amber-500' : 'border border-slate-200'} p-3 shadow-sm hover:shadow-md cursor-pointer select-none transition ${isDragging ? 'opacity-30' : ''} ${lead._handoff ? 'ring-2 ring-rose-400' : ''}`}
    >
      <div className="flex items-start gap-2.5">
        <Avatar lead={lead} size="w-8 h-8 text-xs" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1">
            <p className="font-semibold text-slate-800 text-sm truncate flex-1">{lead.name}</p>
            <span className="text-[10px] text-slate-400 shrink-0">{timeAgo(lead.waLastMessageAt || lead.updatedAt)}</span>
            {/* Menu fixo ao lado do timestamp */}
            <div className="relative shrink-0" onPointerDown={stop} onClick={stop}>
              <button
                onClick={() => setMenu((v) => !v)}
                className="p-0.5 rounded text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition"
                title="Ações"
              >
                <MoreVertical className="w-3.5 h-3.5" />
              </button>
              {menu && (
                <>
                  <div className="fixed inset-0 z-10" onClick={() => setMenu(false)} />
                  <div className="absolute right-0 mt-1 w-36 bg-white rounded-lg border border-slate-200 shadow-lg py-1 z-20">
                    <button
                      onClick={() => { setMenu(false); onEdit(lead) }}
                      className="w-full flex items-center gap-2 px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-50"
                    >
                      <Pencil className="w-3.5 h-3.5" /> Editar nome
                    </button>
                    <button
                      onClick={() => { setMenu(false); onDelete(lead) }}
                      className="w-full flex items-center gap-2 px-3 py-1.5 text-xs text-red-600 hover:bg-red-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Excluir
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
          <CardPhone phone={lead.phone} demoMode={demoMode} />
          {lead.email && (
            <p className="text-[11px] text-slate-500 flex items-center gap-1 truncate">
              <Mail className="w-3 h-3 shrink-0" /> {lead.email}
            </p>
          )}
        </div>
      </div>

      {msg && <p className="text-[11px] text-slate-500 mt-2 line-clamp-2 italic">"{msg}"</p>}

      <div className="flex items-center gap-1.5 mt-2 flex-wrap">
        {lead.tags?.includes('quiz_contato') && (
          <span
            className="text-[10px] px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800 font-medium flex items-center gap-0.5"
            title={`Deixou o contato no quiz${lead.quizSlug ? ` "${lead.quizSlug}"` : ''}${lead.quizVariant ? ` (título ${lead.quizVariant})` : ''}`}
          >
            <ListChecks className="w-3 h-3 shrink-0" /> Quiz
          </span>
        )}
        {lead.tags?.includes('organico') && (
          <span
            className="text-[10px] px-1.5 py-0.5 rounded-full bg-emerald-600 text-white font-semibold"
            title={`Veio do link orgânico${lead.quizSlug ? ` "${lead.quizSlug}"` : ''} (sem anúncio)`}
          >
            🌱 Orgânico
          </span>
        )}
        {lead.tags?.includes('instagram_dm') && (
          <span
            className="text-[10px] px-1.5 py-0.5 rounded-full bg-fuchsia-600 text-white font-semibold"
            title={`Mandado da inbox do Instagram${lead.instagram ? ` (@${lead.instagram})` : ''}${lead.phone?.startsWith('ig:') ? ' — ainda sem WhatsApp' : ''}`}
          >
            📸 Instagram
          </span>
        )}
        {lead.quizVariant && (
          <span
            className="text-[10px] px-1.5 py-0.5 rounded-full bg-violet-600 text-white font-semibold"
            title={`Veio da página com o título "${lead.quizVariant}"`}
          >
            🎯 {lead.quizVariant}
          </span>
        )}
        {lead.aiAgent === 'efraim' && (
          <span
            className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium ${lead.aiPaused ? 'bg-slate-100 text-slate-500' : 'bg-amber-500 text-white'}`}
            title={lead.aiPaused ? 'Efraim já passou a conversa pra equipe' : 'Efraim (IA do quiz) está conversando'}
          >
            Efraim
          </span>
        )}
        {lead.utmSource === 'formulario-instantaneo' && (
          <span
            className="text-[10px] px-1.5 py-0.5 rounded-full bg-indigo-100 text-indigo-700 font-medium flex items-center gap-0.5"
            title="Veio do Formulário Instantâneo (Meta Lead Ads)"
          >
            <ClipboardList className="w-3 h-3 shrink-0" /> Form
          </span>
        )}
        {lead.isMql && <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700 font-medium">🎯 MQL</span>}
        {lead.tags?.includes('mql_premium') && <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-700 font-medium">⭐ Premium</span>}
        {lead.tags?.includes('entrou_no_grupo') && <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-violet-100 text-violet-700 font-medium">🎟️ No grupo</span>}
        {lead.tags?.includes('greenn_comprou') && <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-green-100 text-green-700 font-medium">🛒 Comprou</span>}
        {lead.tags?.includes('greenn_pix_pendente') && <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-orange-100 text-orange-700 font-medium">⏳ Pix pendente</span>}
        {lead.tags?.includes('greenn_carrinho_abandonado') && <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-rose-100 text-rose-700 font-medium">🛑 Abandonou carrinho</span>}
        {temp && <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium ${temp.className}`}>{temp.label}</span>}
        {(lead.ctwaAdTitle || lead.ctwaClid) && (
          <span
            className="text-[10px] px-1.5 py-0.5 rounded-full bg-blue-100 text-blue-700 font-medium flex items-center gap-0.5 max-w-[140px]"
            title={lead.ctwaAdTitle ? `Anúncio: ${lead.ctwaAdTitle}` : 'Veio de anúncio (Click-to-WhatsApp)'}
          >
            <Megaphone className="w-3 h-3 shrink-0" /> <span className="truncate">{lead.ctwaAdTitle || 'Anúncio'}</span>
          </span>
        )}
        {lead._handoff && (
          <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-rose-600 text-white font-medium flex items-center gap-0.5">
            <UserCheck className="w-3 h-3" /> Passar pro closer
          </span>
        )}
        {lead.assignedTo && (
          <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-violet-100 text-violet-700 font-medium">
            👤 {lead.assignedTo}
          </span>
        )}
        <MeetingBadge meetingAt={lead.meetingAt} />
        {lead.followupSentAt && (
          <span
            className="text-[10px] px-1.5 py-0.5 rounded-full bg-teal-100 text-teal-700 font-medium flex items-center gap-0.5"
            title={`Follow-up enviado em ${new Date(lead.followupSentAt).toLocaleString('pt-BR')}`}
          >
            <Send className="w-3 h-3" /> Follow-up enviado
          </span>
        )}
      </div>
    </div>
  )
}

function Column({ column, leads, onOpen, onEdit, onDelete, custom, onRenameStage, onDeleteStage }) {
  const { setNodeRef, isOver } = useDroppable({ id: column.id })
  const Icon = column.icon
  const [renaming, setRenaming] = useState(false)
  const [titleDraft, setTitleDraft] = useState(column.title)

  const startRename = () => { setTitleDraft(column.title); setRenaming(true) }
  const submitRename = () => {
    const trimmed = titleDraft.trim()
    setRenaming(false)
    if (trimmed && trimmed !== column.title) onRenameStage(column, trimmed)
  }

  return (
    <div className="flex flex-col w-72 shrink-0">
      <div className="flex items-center justify-between px-2 mb-2 gap-1">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <span className={`w-2 h-2 rounded-full shrink-0 ${column.dot}`} />
          {renaming ? (
            <input
              autoFocus
              value={titleDraft}
              onChange={(e) => setTitleDraft(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') submitRename(); if (e.key === 'Escape') setRenaming(false) }}
              onBlur={submitRename}
              maxLength={40}
              className="min-w-0 flex-1 text-sm font-semibold text-slate-700 border border-violet-300 rounded px-1.5 py-0.5 focus:outline-none focus:ring-2 focus:ring-violet-300"
            />
          ) : (
            <h3 className="font-semibold text-slate-700 text-sm flex items-center gap-1.5 min-w-0">
              <Icon className="w-4 h-4 text-slate-400 shrink-0" /> <span className="truncate">{column.title}</span>
            </h3>
          )}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {custom && !renaming && (
            <>
              <button onClick={startRename} title="Renomear raia" className="p-1 text-slate-300 hover:text-violet-500 transition">
                <Pencil className="w-3.5 h-3.5" />
              </button>
              <button onClick={() => onDeleteStage(column)} title="Excluir raia" className="p-1 text-slate-300 hover:text-red-500 transition">
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </>
          )}
          <span className="text-xs font-medium text-slate-400 bg-slate-100 rounded-full px-2 py-0.5">{leads.length}</span>
        </div>
      </div>
      <div
        ref={setNodeRef}
        className={`flex-1 rounded-xl border border-dashed p-2 space-y-2 min-h-[120px] overflow-y-auto transition ${COLUMN_STYLES[column.accent]} ${
          isOver ? 'ring-2 ring-violet-300' : ''
        }`}
      >
        {leads.map((lead) => <LeadCard key={lead.id} lead={lead} onOpen={() => onOpen(lead)} onEdit={onEdit} onDelete={onDelete} />)}
        {leads.length === 0 && (
          <p className="text-[11px] text-slate-400 text-center py-6">Sem leads</p>
        )}
      </div>
    </div>
  )
}

// Botão "+ Nova raia" no fim do board — cria uma raia manual (backend
// KanbanCustomStage), que passa a existir pra todo mundo que abrir o Kanban.
function NewStageColumn({ onCreate }) {
  const [open, setOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const submit = async () => {
    const trimmed = title.trim()
    if (!trimmed) { setOpen(false); return }
    setSaving(true)
    setError('')
    try {
      await onCreate(trimmed)
      setTitle('')
      setOpen(false)
    } catch (e) {
      setError(e.message || 'Erro ao criar raia')
    } finally {
      setSaving(false)
    }
  }

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="flex items-center gap-2 w-72 shrink-0 h-11 self-start px-3 rounded-xl border border-dashed border-slate-300 text-slate-400 hover:border-violet-300 hover:text-violet-500 transition text-sm font-medium"
      >
        <Plus className="w-4 h-4" /> Nova raia
      </button>
    )
  }

  return (
    <div className="flex flex-col w-72 shrink-0 gap-2 bg-white rounded-xl border border-slate-200 p-3 h-fit">
      <input
        autoFocus
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter') submit(); if (e.key === 'Escape') setOpen(false) }}
        placeholder="Nome da raia"
        maxLength={40}
        className="text-sm border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-violet-300"
      />
      {error && <p className="text-[11px] text-red-500">{error}</p>}
      <div className="flex items-center gap-2">
        <button
          onClick={submit}
          disabled={saving}
          className="flex items-center gap-1.5 text-xs font-medium text-white bg-violet-600 hover:bg-violet-700 disabled:opacity-50 px-3 py-1.5 rounded-lg"
        >
          {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />} Criar
        </button>
        <button onClick={() => setOpen(false)} className="text-xs font-medium text-slate-500 hover:text-slate-700 px-2 py-1.5">Cancelar</button>
      </div>
    </div>
  )
}

const MAX_MEDIA_BYTES = 5 * 1024 * 1024 // 5 MB

function mediaIcon(type) {
  if (type === 'image') return null // rendered as <img>
  if (type === 'video') return <Video className="w-4 h-4" />
  if (type === 'audio') return <Mic className="w-4 h-4" />
  return <FileText className="w-4 h-4" />
}

function ConversationModal({ lead, onClose, onTogglePause, onAssign, onNoteRequest, onSaveMeeting }) {
  if (!lead) return null
  const ctx = Array.isArray(lead.aiContext) ? lead.aiContext : []
  const paused = !!lead.aiPaused
  const [assignedTo, setAssignedTo] = useState(lead.assignedTo || '')
  // Abre o painel de notas direto quando o lead já tem nota (remonta por key={lead.id})
  const [notesOpen, setNotesOpen] = useState(() => !!(lead.noteEntries?.length || lead.notes))
  const [meetingOpen, setMeetingOpen] = useState(false)
  const [meetingValue, setMeetingValue] = useState(toDatetimeLocalValue(lead.meetingAt))
  const [meetingSaving, setMeetingSaving] = useState(false)
  const [meetingResult, setMeetingResult] = useState(null) // { ok, text }
  const [shareOpen, setShareOpen] = useState(false)
  const [shareContacts, setShareContacts] = useState([])
  const [sharePicked, setSharePicked] = useState([])
  const [shareName, setShareName] = useState('')
  const [sharePhone, setSharePhone] = useState('')
  const [shareRemember, setShareRemember] = useState(true)
  const [shareSending, setShareSending] = useState(false)
  const [shareResult, setShareResult] = useState(null) // { ok, text }
  const [draft, setDraft] = useState('')
  const [pendingMedia, setPendingMedia] = useState(null) // { type, base64, dataUrl, filename, mimeType }
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState('')
  const [isRecording, setIsRecording] = useState(false)
  const [recordSeconds, setRecordSeconds] = useState(0)
  // "Apagar para todos": índice da mensagem selecionada no ai_context
  const [selectedMsg, setSelectedMsg] = useState(null)
  const [deletingMsg, setDeletingMsg] = useState(false)
  const [deleteMsgError, setDeleteMsgError] = useState('')
  const [curiosityLoading, setCuriosityLoading] = useState(false)
  const [curiosityResult, setCuriosityResult] = useState(null)
  const chatBottomRef = useRef(null)
  const textareaRef = useRef(null)
  const fileInputRef = useRef(null)
  const mediaRecorderRef = useRef(null)
  const recordedChunksRef = useRef([])
  const recordTimerRef = useRef(null)

  // Scroll para o final sempre que chegar nova mensagem
  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [ctx.length])

  // Lead ainda sem foto de perfil ou com nome placeholder ("Lead 3333") —
  // busca uma vez ao abrir a conversa; o resultado chega via socket (lead:updated).
  useEffect(() => {
    if (!lead.avatarUrl || /^Lead \d+$/.test(lead.name || '')) {
      fetch(`${API}/leads/${lead.id}/fetch-avatar`, { method: 'POST' }).catch(() => {})
    }
  }, [lead.id])

  const saveAssign = () => {
    const val = assignedTo.trim() || null
    if (val !== (lead.assignedTo || null)) onAssign(lead.id, val)
  }

  const saveMeeting = async (clear = false) => {
    const iso = clear ? null : (meetingValue ? new Date(meetingValue).toISOString() : null)
    if (!clear && !iso) return
    const current = lead.meetingAt ? new Date(lead.meetingAt).getTime() : null
    if ((iso ? new Date(iso).getTime() : null) === current) {
      setMeetingResult({ ok: true, text: 'Nada mudou — reunião já está nesse horário' })
      return
    }
    setMeetingSaving(true)
    setMeetingResult(null)
    try {
      const notified = await onSaveMeeting(lead.id, iso)
      if (clear) setMeetingValue('')
      const result = notified > 0
        ? { ok: true, text: clear ? 'Desmarcada — closer avisado no WhatsApp' : 'Salva — closer avisado no WhatsApp' }
        : { ok: false, text: 'Salva, mas o aviso não saiu — confira o telefone do closer em Configurações' }
      setMeetingResult(result)
      toast[result.ok ? 'ok' : 'error'](`Reunião: ${result.text}`)
    } catch {
      setMeetingResult({ ok: false, text: 'Erro ao salvar a reunião. Tente de novo.' })
      toast.error('Erro ao salvar a reunião. Tente de novo.')
    } finally {
      setMeetingSaving(false)
    }
  }

  useEffect(() => {
    if (!shareOpen) return
    fetch(`${API}/settings/share-contacts`).then(r => r.json()).then(d => Array.isArray(d) && setShareContacts(d)).catch(() => {})
  }, [shareOpen])

  const toggleSharePick = (phone) => {
    setShareResult(null) // nova seleção: o botão volta a ser "Enviar"
    setSharePicked(p => p.includes(phone) ? p.filter(x => x !== phone) : [...p, phone])
  }

  const sendShare = async () => {
    const typed = sharePhone.replace(/\D/g, '')
    const phones = [...sharePicked]
    if (typed) phones.push(typed.length <= 11 ? `55${typed}` : typed)
    if (!phones.length) return
    setShareSending(true)
    setShareResult(null)
    try {
      const res = await fetch(`${API}/leads/${lead.id}/share`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phones }),
      })
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).message || 'Erro')
      const data = await res.json()
      if (typed && shareRemember) {
        const full = typed.length <= 11 ? `55${typed}` : typed
        if (!shareContacts.some(c => c.phone === full)) {
          const next = [...shareContacts, { name: shareName.trim() || full, phone: full }]
          fetch(`${API}/settings/share-contacts`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ contacts: next }),
          }).then(r => r.json()).then(d => Array.isArray(d) && setShareContacts(d)).catch(() => {})
        }
      }
      const sentText = `Contato de ${lead.name} enviado pra ${data.sent} ${data.sent === 1 ? 'pessoa' : 'pessoas'}`
      setShareResult({ ok: true, text: `${sentText} (resumo + cartão de contato)` })
      // parte dos números pode ter falhado (o backend só dá erro se falharem todos)
      if (data.total > data.sent) toast.error(`${sentText}, mas falhou em ${data.total - data.sent}`)
      else toast.ok(sentText)
      setSharePhone('')
      setShareName('')
      setSharePicked([])
    } catch (err) {
      const reason = err.message && err.message !== 'Erro' ? err.message : 'Não consegui enviar. Tente de novo.'
      setShareResult({ ok: false, text: reason })
      toast.error(`Contato não enviado: ${reason}`)
    } finally {
      setShareSending(false)
    }
  }

  const handleFileSelect = (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    e.target.value = ''

    if (file.size > MAX_MEDIA_BYTES) {
      setSendError('Arquivo muito grande (máx. 5 MB)')
      return
    }

    const reader = new FileReader()
    reader.onload = (ev) => {
      const dataUrl = ev.target.result // "data:image/jpeg;base64,..."
      const base64 = dataUrl.split(',')[1]
      const type = file.type.startsWith('image/') ? 'image'
        : file.type.startsWith('video/') ? 'video'
        : file.type.startsWith('audio/') ? 'audio'
        : 'document'
      setPendingMedia({ type, base64, dataUrl, filename: file.name, mimeType: file.type })
      setSendError('')
    }
    reader.readAsDataURL(file)
  }

  const startRecording = async () => {
    if (isRecording) return
    setSendError('')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/ogg;codecs=opus')
        ? 'audio/ogg;codecs=opus'
        : 'audio/webm'
      const recorder = new MediaRecorder(stream, { mimeType })
      recordedChunksRef.current = []
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) recordedChunksRef.current.push(e.data)
      }
      recorder.onstop = () => {
        stream.getTracks().forEach(t => t.stop())
        clearInterval(recordTimerRef.current)
        const blob = new Blob(recordedChunksRef.current, { type: mimeType })
        if (blob.size === 0) {
          setRecordSeconds(0)
          return
        }
        if (blob.size > MAX_MEDIA_BYTES) {
          setSendError('Áudio muito longo (máx. 5 MB)')
          setRecordSeconds(0)
          return
        }
        const reader = new FileReader()
        reader.onload = (ev) => {
          const dataUrl = ev.target.result
          const base64 = dataUrl.split(',')[1]
          const ext = mimeType.includes('ogg') ? 'ogg' : 'webm'
          setPendingMedia({ type: 'audio', base64, dataUrl, filename: `audio.${ext}`, mimeType })
        }
        reader.readAsDataURL(blob)
        setRecordSeconds(0)
      }
      mediaRecorderRef.current = recorder
      recorder.start()
      setIsRecording(true)
      recordTimerRef.current = setInterval(() => setRecordSeconds(s => s + 1), 1000)
    } catch (err) {
      setSendError('Não foi possível acessar o microfone')
    }
  }

  const stopRecording = () => {
    mediaRecorderRef.current?.stop()
    setIsRecording(false)
  }

  useEffect(() => {
    return () => clearInterval(recordTimerRef.current)
  }, [])

  const handleSend = async () => {
    if (sending) return
    const hasText = draft.trim().length > 0
    const hasMedia = !!pendingMedia
    if (!hasText && !hasMedia) return

    setSending(true)
    setSendError('')

    try {
      let body
      if (hasMedia) {
        body = {
          type: pendingMedia.type,
          base64: pendingMedia.base64,
          mimeType: pendingMedia.mimeType,
          filename: pendingMedia.filename,
          caption: draft.trim(),
        }
      } else {
        body = { type: 'text', text: draft.trim() }
      }

      const res = await fetch(`${API}/leads/${lead.id}/send-message`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })

      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.message || `Erro ${res.status}`)
      }

      setDraft('')
      setPendingMedia(null)
    } catch (err) {
      setSendError(err.message || 'Falha ao enviar')
    } finally {
      setSending(false)
    }
  }

  const handleDeleteForAll = async (index, m) => {
    if (deletingMsg) return
    setDeletingMsg(true)
    setDeleteMsgError('')
    try {
      const res = await fetch(`${API}/leads/${lead.id}/messages/delete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ index, timestamp: m.timestamp }),
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.message || `Erro ${res.status}`)
      }
      setSelectedMsg(null)
      toast.ok('Mensagem apagada para todos')
    } catch (err) {
      toast.error(`Não apagou a mensagem: ${err.message}`)
      setDeleteMsgError(err.message || 'Falha ao apagar')
    } finally {
      setDeletingMsg(false)
    }
  }

  const handleCuriosityBlast = async () => {
    if (curiosityLoading) return
    setCuriosityLoading(true)
    setCuriosityResult(null)
    try {
      const res = await fetch(`${API}/leads/${lead.id}/curiosity-blast`, { method: 'POST' })
      const d = await res.json()
      if (!res.ok) throw new Error(d.message || `Erro ${res.status}`)
      setCuriosityResult({ ok: true, text: `${d.deleted}/${d.total} apagadas` })
      toast.ok(`Disparo concluído: ${d.deleted}/${d.total} apagadas`)
    } catch (err) {
      setCuriosityResult({ ok: false, text: err.message || 'Falha ao disparar' })
      toast.error(err.message || 'Falha ao disparar')
    } finally {
      setCuriosityLoading(false)
      setTimeout(() => setCuriosityResult(null), 4000)
    }
  }

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSend()
    }
  }

  // Auto-height do textarea
  const handleDraftChange = (e) => {
    setDraft(e.target.value)
    const ta = textareaRef.current
    if (ta) { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight, 96) + 'px' }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div
        className={`bg-white rounded-2xl w-full ${notesOpen ? 'max-w-6xl' : 'max-w-3xl'} h-[88vh] flex flex-col shadow-2xl overflow-hidden transition-[max-width] duration-200`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center gap-3 px-5 py-4 border-b border-slate-200">
          <Avatar lead={lead} size="w-11 h-11 text-sm" />
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-slate-800 truncate text-[15px]">{lead.name}</p>
            {lead.phone && (
              <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                <span className="text-xs text-slate-500">{formatPhone(lead.phone)}</span>
                <a
                  href={telLink(lead.phone)}
                  title="Ligar"
                  className="flex items-center gap-1 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-lg px-2 py-1 transition"
                >
                  <Phone className="w-3.5 h-3.5" /> Ligar
                </a>
                <a
                  href={waLink(lead.phone)}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Abrir no WhatsApp"
                  className="flex items-center gap-1 text-xs font-medium text-green-700 bg-green-50 hover:bg-green-100 rounded-lg px-2 py-1 transition"
                >
                  <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
                </a>
              </div>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            {lead.tags?.includes('quiz_contato') && (
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-medium flex items-center gap-1">
                <ListChecks className="w-3 h-3" /> Quiz{lead.quizSlug ? ` · ${lead.quizSlug}` : ''}{lead.quizVariant ? ` · título ${lead.quizVariant}` : ''}
              </span>
            )}
            {lead.tags?.includes('organico') && (
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-600 text-white font-semibold">🌱 Orgânico</span>
            )}
            {lead.aiAgent === 'efraim' && (
              <span className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${lead.aiPaused ? 'bg-slate-100 text-slate-500' : 'bg-amber-500 text-white'}`}>
                Efraim{lead.aiPaused ? ' · pausado' : ' · ativo'}
              </span>
            )}
            {lead.utmSource === 'formulario-instantaneo' && (
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700 font-medium flex items-center gap-1">
                <ClipboardList className="w-3 h-3" /> Formulário Instantâneo
              </span>
            )}
            {lead.isMql && <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 font-medium">🎯 MQL</span>}
            {TEMP_BADGE[lead.temperature] && (
              <span className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${TEMP_BADGE[lead.temperature].className}`}>
                {TEMP_BADGE[lead.temperature].label}
              </span>
            )}
          </div>
          <button onClick={onClose} className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition ml-1">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Controles */}
        <div className="flex flex-wrap items-center justify-between px-5 py-3 border-b border-slate-200 bg-slate-50 gap-x-4 gap-y-2">
          <div className="flex items-center gap-3 text-sm">
            {paused ? (
              <span className="flex items-center gap-1.5 text-amber-600 font-medium">
                <PauseCircle className="w-4 h-4" /> IA pausada — você assume a conversa
              </span>
            ) : (
              <span className="flex items-center gap-1.5 text-emerald-600 font-medium">
                <Bot className="w-4 h-4" /> IA respondendo automaticamente
              </span>
            )}
            <button
              onClick={() => onTogglePause(lead)}
              className="flex items-center gap-2 text-xs font-medium text-slate-600 shrink-0"
              title={paused ? 'Reativar IA' : 'Pausar IA'}
            >
              <span>{paused ? 'Pausada' : 'Ativa'}</span>
              <span className={`relative inline-flex h-6 w-11 items-center rounded-full transition ${paused ? 'bg-slate-300' : 'bg-emerald-500'}`}>
                <span className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${paused ? 'translate-x-0.5' : 'translate-x-[22px]'}`} />
              </span>
            </button>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2">
            <input
              type="text"
              value={assignedTo}
              onChange={e => setAssignedTo(e.target.value)}
              onBlur={saveAssign}
              onKeyDown={e => e.key === 'Enter' && saveAssign()}
              placeholder="Vendedor responsável..."
              className="text-xs border border-slate-200 rounded-lg px-2.5 py-1.5 w-44 focus:outline-none focus:ring-2 focus:ring-violet-300 bg-white"
            />
            <button
              onClick={() => setNotesOpen(o => !o)}
              className={`flex items-center gap-1.5 text-xs font-medium px-2.5 py-1.5 rounded-lg border transition ${
                notesOpen || lead.notes || lead.noteEntries?.length
                  ? 'bg-amber-50 border-amber-200 text-amber-700'
                  : 'border-slate-200 text-slate-500 hover:bg-slate-100'
              }`}
              title="Anotações internas sobre o lead"
            >
              <StickyNote className="w-3.5 h-3.5" />
              Notas
              {notesOpen ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
            </button>
            <button
              onClick={() => setMeetingOpen(o => !o)}
              className={`flex items-center gap-1.5 text-xs font-medium px-2.5 py-1.5 rounded-lg border transition ${
                meetingOpen || lead.meetingAt
                  ? 'bg-sky-50 border-sky-200 text-sky-700'
                  : 'border-slate-200 text-slate-500 hover:bg-slate-100'
              }`}
              title="Agendar reunião com o closer (avisa no WhatsApp)"
            >
              <CalendarClock className="w-3.5 h-3.5" />
              {lead.meetingAt ? formatMeeting(lead.meetingAt) : 'Reunião'}
              {meetingOpen ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
            </button>
            <button
              onClick={() => setShareOpen(o => !o)}
              className={`flex items-center gap-1.5 text-xs font-medium px-2.5 py-1.5 rounded-lg border transition ${
                shareOpen
                  ? 'bg-violet-50 border-violet-200 text-violet-700'
                  : 'border-slate-200 text-slate-500 hover:bg-slate-100'
              }`}
              title="Enviar o contato deste lead pra outra pessoa pelo WhatsApp"
            >
              <Share2 className="w-3.5 h-3.5" />
              Compartilhar
              {shareOpen ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
            </button>
            <button
              onClick={handleCuriosityBlast}
              disabled={curiosityLoading}
              className="flex items-center gap-1.5 text-xs font-medium px-2.5 py-1.5 rounded-lg border border-orange-200 text-orange-600 hover:bg-orange-50 disabled:opacity-50 transition shrink-0"
              title="Manda 5 mensagens e apaga na hora (pra todos) — gera curiosidade pro lead responder"
            >
              {curiosityLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Flame className="w-3.5 h-3.5" />}
              Gerar curiosidade
            </button>
            {curiosityResult && (
              <span className={`text-[11px] font-medium ${curiosityResult.ok ? 'text-emerald-600' : 'text-red-600'}`}>
                {curiosityResult.text}
              </span>
            )}
          </div>
        </div>

        {/* Agendamento da reunião com o closer */}
        {meetingOpen && (
          <div className="px-5 py-3 border-b border-slate-200 bg-sky-50/50">
            <label htmlFor="meeting-at" className="text-xs font-medium text-slate-600 block mb-1.5">
              Data e horário da reunião com o closer
            </label>
            <div className="flex items-center gap-2 flex-wrap">
              <input
                id="meeting-at"
                type="datetime-local"
                value={meetingValue}
                onChange={e => setMeetingValue(e.target.value)}
                className="text-sm border border-sky-200 rounded-lg px-3 py-1.5 bg-white focus:outline-none focus:ring-2 focus:ring-sky-300"
              />
              <button
                onClick={() => saveMeeting(false)}
                disabled={meetingSaving || !meetingValue}
                className="flex items-center gap-1.5 text-xs font-medium text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-50 px-3 py-2 rounded-lg transition"
              >
                {meetingSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                Salvar e avisar closer
              </button>
              {lead.meetingAt && (
                <button
                  onClick={() => saveMeeting(true)}
                  disabled={meetingSaving}
                  className="text-xs font-medium text-red-600 hover:bg-red-50 border border-red-200 disabled:opacity-50 px-3 py-2 rounded-lg transition"
                >
                  Desmarcar
                </button>
              )}
            </div>
            {meetingResult && (
              <p className={`text-[11px] mt-1.5 flex items-center gap-1 ${meetingResult.ok ? 'text-emerald-600' : 'text-amber-700'}`}>
                {meetingResult.ok && <CheckCircle2 className="w-3 h-3" />} {meetingResult.text}
              </p>
            )}
          </div>
        )}

        {/* Compartilhar contato do lead */}
        {shareOpen && (
          <div className="px-5 py-3 border-b border-slate-200 bg-violet-50/50">
            <p className="text-xs font-medium text-slate-600 mb-1.5">
              Enviar o contato de {lead.name} pelo WhatsApp (resumo + cartão de contato)
            </p>
            {shareContacts.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mb-2">
                {shareContacts.map(c => (
                  <button
                    key={c.phone}
                    onClick={() => toggleSharePick(c.phone)}
                    className={`text-xs px-2.5 py-1 rounded-full border transition ${
                      sharePicked.includes(c.phone)
                        ? 'bg-violet-600 border-violet-600 text-white'
                        : 'bg-white border-violet-200 text-violet-700 hover:bg-violet-100'
                    }`}
                  >
                    {c.name}
                  </button>
                ))}
              </div>
            )}
            <div className="flex items-center gap-2 flex-wrap">
              <input
                id="share-name"
                type="text"
                value={shareName}
                onChange={e => setShareName(e.target.value)}
                placeholder="Nome (opcional)"
                className="text-sm border border-violet-200 rounded-lg px-3 py-1.5 bg-white w-36 focus:outline-none focus:ring-2 focus:ring-violet-300"
              />
              <input
                id="share-phone"
                type="tel"
                value={sharePhone}
                onChange={e => setSharePhone(e.target.value)}
                placeholder="WhatsApp com DDD"
                className="text-sm border border-violet-200 rounded-lg px-3 py-1.5 bg-white w-44 focus:outline-none focus:ring-2 focus:ring-violet-300"
              />
              <label htmlFor="share-remember" className="flex items-center gap-1 text-[11px] text-slate-500">
                <input id="share-remember" type="checkbox" checked={shareRemember} onChange={e => setShareRemember(e.target.checked)} />
                Lembrar
              </label>
              <button
                onClick={sendShare}
                disabled={shareSending || (!sharePicked.length && sharePhone.replace(/\D/g, '').length < 10)}
                className={`flex items-center gap-1.5 text-xs font-medium text-white px-3 py-2 rounded-lg transition ${
                  shareResult?.ok && !sharePicked.length && !sharePhone
                    ? 'bg-emerald-600'
                    : 'bg-violet-600 hover:bg-violet-700 disabled:opacity-50'
                }`}
              >
                {shareSending ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  : shareResult?.ok && !sharePicked.length && !sharePhone ? <CheckCircle2 className="w-3.5 h-3.5" />
                  : <Send className="w-3.5 h-3.5" />}
                {shareSending ? 'Enviando…' : shareResult?.ok && !sharePicked.length && !sharePhone ? 'Enviado' : 'Enviar'}
              </button>
            </div>
            {!shareResult && !shareSending && !sharePicked.length && !sharePhone && (
              <p className="text-[11px] mt-1.5 text-slate-500">Toque num número acima (ou digite um) pra liberar o Enviar.</p>
            )}
            {shareResult && (
              <p role="status" className={`text-sm font-medium mt-2 flex items-center gap-1.5 rounded-lg px-3 py-2 ${shareResult.ok ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'}`}>
                {shareResult.ok && <CheckCircle2 className="w-4 h-4 shrink-0" />} {shareResult.text}
              </p>
            )}
          </div>
        )}

        <div className="flex-1 flex min-h-0">
        <div className="flex-1 flex flex-col min-w-0">
        {/* Conversa */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3 bg-slate-50">
          {ctx.length === 0 && (
            <div className="flex flex-col items-center justify-center text-slate-400 py-16 gap-2">
              <MessageCircle className="w-9 h-9" />
              <p className="text-sm">Nenhuma mensagem ainda</p>
            </div>
          )}
          {ctx.map((m, i) => {
            if (m.whatsappDeleted) {
              return (
                <div key={i} className="flex justify-end">
                  <div className="max-w-[72%] px-3.5 py-2 rounded-2xl rounded-tr-sm bg-slate-700 text-slate-300 flex items-center gap-1.5 text-sm italic">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="shrink-0">
                      <circle cx="12" cy="12" r="9" />
                      <path d="M5.5 5.5l13 13" />
                    </svg>
                    Mensagem apagada
                  </div>
                </div>
              )
            }
            const isLead = m.role === 'user'
            const isOperator = m.role === 'assistant' && m.source === 'operator'
            // Só mensagens enviadas por nós e com ID do WhatsApp guardado
            // (as anteriores a essa função não têm) podem ser apagadas.
            const canDelete = !isLead && Array.isArray(m.waMessageIds) && m.waMessageIds.length > 0
            const isSelected = canDelete && selectedMsg === i
            return (
              <div key={i} className={`flex flex-col ${isLead ? 'items-start' : 'items-end'}`}>
                <div
                  onClick={canDelete ? () => { setDeleteMsgError(''); setSelectedMsg(isSelected ? null : i) } : undefined}
                  title={canDelete ? 'Clique pra apagar para todos' : undefined}
                  className={`max-w-[72%] px-3.5 py-2 rounded-2xl text-sm break-words ${canDelete ? 'cursor-pointer' : ''} ${isSelected ? 'ring-2 ring-red-400 ring-offset-1' : ''} ${
                    isLead
                      ? 'bg-white border border-slate-200 text-slate-700 rounded-tl-sm'
                      : isOperator
                      ? 'bg-violet-500 text-white rounded-tr-sm'
                      : 'bg-emerald-500 text-white rounded-tr-sm'
                  }`}
                >
                  {/* Mídia inline */}
                  {m.mediaType === 'image' && m.base64 && (
                    <img
                      src={m.base64.startsWith('data:') ? m.base64 : `data:image/jpeg;base64,${m.base64}`}
                      alt="imagem"
                      className="rounded-lg mb-1.5 max-w-full max-h-48 object-cover"
                    />
                  )}
                  {m.mediaType === 'video' && m.mediaUrl && (
                    <video
                      src={m.mediaUrl}
                      controls
                      preload="metadata"
                      className="rounded-lg mb-1.5 max-w-full max-h-56"
                    />
                  )}
                  {m.mediaType === 'audio' && (m.base64 || m.mediaUrl) && (
                    <audio
                      src={m.mediaUrl || (m.base64.startsWith('data:') ? m.base64 : `data:audio/ogg;base64,${m.base64}`)}
                      controls
                      preload="metadata"
                      className="mb-1.5 max-w-full h-9"
                    />
                  )}
                  {m.mediaType && !(m.mediaType === 'image' && m.base64) && !(m.mediaType === 'video' && m.mediaUrl) && !(m.mediaType === 'audio' && (m.base64 || m.mediaUrl)) && (
                    <div className="flex items-center gap-1.5 mb-1 opacity-90">
                      {mediaIcon(m.mediaType)}
                      <span className="text-xs font-medium truncate max-w-[180px]">{m.filename || m.mediaType}</span>
                    </div>
                  )}
                  {(m.mediaType === 'video' || m.mediaType === 'audio') && (m.mediaUrl || m.base64) ? (
                    m.caption && <p className="whitespace-pre-wrap">{m.caption}</p>
                  ) : (
                    m.content && <p className="whitespace-pre-wrap">{m.content}</p>
                  )}
                  <div className={`text-[9px] mt-0.5 ${isLead ? 'text-slate-400' : isOperator ? 'text-violet-200' : 'text-emerald-100'}`}>
                    {isLead ? lead.name.split(' ')[0] : isOperator ? 'Você' : 'SDR IA'}
                    {m.timestamp && (
                      <span className="ml-1.5 opacity-80">
                        {new Date(m.timestamp).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' })}
                      </span>
                    )}
                  </div>
                </div>
                {isSelected && (
                  <div className="mt-1 flex items-center gap-1.5">
                    <button
                      onClick={() => handleDeleteForAll(i, m)}
                      disabled={deletingMsg}
                      className="flex items-center gap-1 text-xs font-medium text-white bg-red-500 hover:bg-red-600 disabled:opacity-50 px-2.5 py-1 rounded-lg transition"
                    >
                      {deletingMsg ? <Loader2 className="w-3 h-3 animate-spin" /> : <Trash2 className="w-3 h-3" />}
                      Apagar para todos
                    </button>
                    <button
                      onClick={() => { setSelectedMsg(null); setDeleteMsgError('') }}
                      disabled={deletingMsg}
                      className="text-xs text-slate-500 hover:text-slate-700 px-2 py-1 rounded-lg transition"
                    >
                      Cancelar
                    </button>
                  </div>
                )}
                {isSelected && deleteMsgError && (
                  <p className="text-[11px] text-red-500 mt-1">{deleteMsgError}</p>
                )}
              </div>
            )
          })}
          <div ref={chatBottomRef} />
        </div>

        {/* Chat Input */}
        <div className="px-4 pt-3 pb-3 border-t border-slate-200 bg-white">
          {/* Preview de mídia pendente */}
          {pendingMedia && (
            <div className="mb-2 flex items-center gap-2 p-2 bg-slate-50 border border-slate-200 rounded-xl">
              {pendingMedia.type === 'image' ? (
                <img src={pendingMedia.dataUrl} alt="" className="h-14 w-14 object-cover rounded-lg shrink-0" />
              ) : pendingMedia.type === 'audio' ? (
                <audio src={pendingMedia.dataUrl} controls className="h-9 max-w-[220px]" />
              ) : (
                <div className="flex items-center gap-1.5 text-slate-600">
                  {mediaIcon(pendingMedia.type)}
                  <span className="text-xs font-medium truncate max-w-[200px]">{pendingMedia.filename}</span>
                </div>
              )}
              <button
                onClick={() => setPendingMedia(null)}
                className="ml-auto p-1 text-slate-400 hover:text-red-500 transition shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {sendError && (
            <p className="text-xs text-red-500 mb-1.5">{sendError}</p>
          )}

          <div className="flex items-end gap-2">
            {/* Botão de mídia */}
            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={isRecording}
              className="p-2 text-slate-400 hover:text-violet-500 disabled:opacity-30 disabled:cursor-not-allowed transition shrink-0"
              title="Enviar imagem, vídeo ou documento (máx. 5 MB)"
            >
              <Paperclip className="w-5 h-5" />
            </button>
            <input
              ref={fileInputRef}
              type="file"
              className="hidden"
              accept="image/*,video/*,audio/*,application/pdf,.doc,.docx,.xls,.xlsx,.txt"
              onChange={handleFileSelect}
            />

            {/* Botão de áudio */}
            <button
              onClick={isRecording ? stopRecording : startRecording}
              disabled={!!pendingMedia}
              className={`p-2 rounded-full transition shrink-0 disabled:opacity-30 disabled:cursor-not-allowed ${
                isRecording ? 'text-white bg-red-500 hover:bg-red-600' : 'text-slate-400 hover:text-violet-500'
              }`}
              title={isRecording ? 'Parar gravação' : 'Gravar áudio'}
            >
              {isRecording ? <Square className="w-4 h-4" /> : <Mic className="w-5 h-5" />}
            </button>

            {isRecording ? (
              <div className="flex-1 flex items-center gap-2 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5 text-sm text-red-600 font-medium">
                <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
                Gravando... {Math.floor(recordSeconds / 60)}:{String(recordSeconds % 60).padStart(2, '0')}
              </div>
            ) : (
              <textarea
                ref={textareaRef}
                value={draft}
                onChange={handleDraftChange}
                onKeyDown={handleKeyDown}
                placeholder={pendingMedia ? 'Legenda (opcional)...' : 'Digite uma mensagem... (Enter envia, Shift+Enter quebra linha)'}
                rows={1}
                className="flex-1 resize-none bg-slate-100 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-violet-300 placeholder:text-slate-400"
                style={{ minHeight: '40px', maxHeight: '96px' }}
              />
            )}

            {/* Botão enviar */}
            <button
              onClick={handleSend}
              disabled={sending || isRecording || (!draft.trim() && !pendingMedia)}
              className="p-2.5 bg-violet-500 hover:bg-violet-600 disabled:bg-slate-200 disabled:cursor-not-allowed text-white rounded-xl transition shrink-0"
              title="Enviar"
            >
              {sending
                ? <Loader2 className="w-4 h-4 animate-spin" />
                : <Send className="w-4 h-4" />
              }
            </button>
          </div>

          <p className="text-[10px] text-slate-400 mt-1.5 text-center">
            Estágio: <span className="font-medium text-slate-500">{lead.waStage || '—'}</span>
            {' · '}Última msg {timeAgo(lead.waLastMessageAt || lead.updatedAt)}
          </p>
        </div>
        </div>
        {notesOpen && <NotesPanel lead={lead} onClose={() => setNotesOpen(false)} onNoteRequest={onNoteRequest} />}
        </div>
      </div>
    </div>
  )
}

const NOTE_MAX = 1000
const NOTE_AUTHOR = 'ConvertHair' // fallback p/ notas antigas; novas usam o nome do usuário logado
const noteAuthor = () => getUser()?.name || NOTE_AUTHOR

function formatNoteDate(iso) {
  if (!iso) return ''
  return new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

function NoteAuthorAvatar() {
  return (
    <div className="w-8 h-8 shrink-0 rounded-full bg-violet-500 flex items-center justify-center" aria-hidden="true">
      <Zap className="w-4 h-4 text-white" />
    </div>
  )
}

function NotesPanel({ lead, onClose, onNoteRequest }) {
  const [draft, setDraft] = useState('')
  const [saving, setSaving] = useState(false)
  const [analyzing, setAnalyzing] = useState(false)
  const [analyzeError, setAnalyzeError] = useState('')
  const igStatus = lead.enrichmentData?.input === lead.instagram?.trim() ? lead.enrichmentData?.status : null

  // @ editável: o lead às vezes digita errado ou põe o e-mail no campo.
  const [igDraft, setIgDraft] = useState(lead.instagram || '')
  useEffect(() => { setIgDraft(lead.instagram || '') }, [lead.id, lead.instagram])
  const igChanged = igDraft.trim() !== (lead.instagram || '').trim()

  // Salva o @ (se mudou) e analisa. A nota "Análise do Instagram" chega pelo
  // socket (lead:updated) quando termina.
  const analyzeInstagram = async () => {
    if (!igDraft.trim()) return
    setAnalyzing(true)
    setAnalyzeError('')
    try {
      if (igChanged) {
        const saved = await fetch(`${API}/leads/${lead.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ instagram: igDraft.trim() }),
        })
        if (!saved.ok) throw new Error()
      }
      const res = await fetch(`${API}/leads/${lead.id}/enrich`, { method: 'POST' })
      if (!res.ok) throw new Error()
      toast.ok('Análise do Instagram pedida — a nota aparece no painel')
    } catch {
      toast.error('Não deu pra analisar o Instagram agora')
      setAnalyzeError('Não deu pra analisar agora. Tente de novo em alguns minutos.')
    } finally {
      setAnalyzing(false)
    }
  }
  const [error, setError] = useState('')
  const [menuId, setMenuId] = useState(null)
  const [editingId, setEditingId] = useState(null)
  const [editText, setEditText] = useState('')
  const [confirmDeleteId, setConfirmDeleteId] = useState(null)

  // Nota antiga (texto único, de antes do painel) aparece como a primeira do histórico.
  const entries = lead.noteEntries?.length
    ? lead.noteEntries
    : lead.notes?.trim()
      ? [{ id: 'legacy', author: NOTE_AUTHOR, content: lead.notes.trim(), createdAt: lead.notesUpdatedAt }]
      : []

  const run = async (fn) => {
    setSaving(true)
    setError('')
    try { await fn(); return true }
    catch { setError('Não foi possível salvar. Tente de novo.'); return false }
    finally { setSaving(false) }
  }

  const addNote = async () => {
    const content = draft.trim()
    if (!content) return
    if (await run(() => onNoteRequest(lead.id, 'POST', '', { content, author: noteAuthor() }))) setDraft('')
  }

  const saveEdit = async (id) => {
    const content = editText.trim()
    if (!content) return
    if (await run(() => onNoteRequest(lead.id, 'PATCH', `/${id}`, { content }))) setEditingId(null)
  }

  const removeNote = async (id) => {
    if (await run(() => onNoteRequest(lead.id, 'DELETE', `/${id}`))) setConfirmDeleteId(null)
  }

  return (
    <aside className="w-[360px] shrink-0 border-l border-slate-200 bg-white flex flex-col min-h-0">
      <div className="flex items-center justify-between px-5 py-4">
        <h3 className="flex items-center gap-2 text-base font-semibold text-slate-800">
          <FileText className="w-5 h-5 text-amber-500" /> Notas
        </h3>
        <button onClick={onClose} className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition" title="Fechar notas">
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="px-5 pb-3">
        <label htmlFor="lead-instagram" className="block text-[11px] font-medium text-slate-500 mb-1">Instagram do lead</label>
        <div className="flex items-center gap-1.5">
          <input
            id="lead-instagram"
            value={igDraft}
            onChange={e => setIgDraft(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') analyzeInstagram() }}
            placeholder="@perfil ou link do Instagram"
            className="flex-1 min-w-0 text-sm border border-slate-200 rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-violet-300"
          />
          <button
            onClick={analyzeInstagram}
            disabled={!igDraft.trim() || analyzing || igStatus === 'running'}
            className="shrink-0 flex items-center gap-1.5 text-xs font-medium text-violet-700 bg-violet-50 hover:bg-violet-100 disabled:opacity-60 disabled:cursor-not-allowed px-2.5 py-2 rounded-lg transition"
            title="Salva o @ e analisa o perfil (posts e reels)"
          >
            {analyzing || igStatus === 'running' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
            {analyzing || igStatus === 'running' ? 'Analisando…' : igChanged ? 'Salvar e analisar' : igStatus && igStatus !== 'error' ? 'Reanalisar' : 'Analisar'}
          </button>
        </div>
        {analyzeError && <p className="mt-1 text-[11px] text-red-600">{analyzeError}</p>}
      </div>

      <div className="flex-1 overflow-y-auto px-5 pb-5 space-y-4">
        <div>
          <div className="relative">
            <label htmlFor="new-note" className="sr-only">Nova nota</label>
            <textarea
              id="new-note"
              value={draft}
              onChange={e => setDraft(e.target.value.slice(0, NOTE_MAX))}
              onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) addNote() }}
              placeholder="Adicione uma nova nota..."
              rows={5}
              className="w-full resize-y min-h-[120px] text-sm border border-amber-300 rounded-xl px-3.5 py-3 pb-7 bg-amber-50/60 focus:outline-none focus:ring-2 focus:ring-amber-300 placeholder:text-slate-400"
            />
            <span className="absolute right-3 bottom-3 text-[11px] text-slate-400 tabular-nums">{draft.length}/{NOTE_MAX}</span>
          </div>
          <button
            onClick={addNote}
            disabled={saving || !draft.trim()}
            className="mt-2 w-full flex items-center justify-center gap-2 text-sm font-medium text-white bg-amber-500 hover:bg-amber-600 disabled:bg-amber-300 disabled:cursor-not-allowed py-2.5 rounded-xl transition"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileText className="w-4 h-4" />}
            Salvar nota
          </button>
          {error && <p className="text-[11px] text-red-600 mt-1.5">{error}</p>}
        </div>

        <div>
          <p className="text-sm font-semibold text-slate-700 mb-2">Notas anteriores ({entries.length})</p>
          {entries.length === 0 && <p className="text-xs text-slate-400">Nenhuma nota ainda.</p>}
          <div className="space-y-2.5">
            {entries.map((n) => (
              <div key={n.id} className="border border-slate-200 rounded-xl p-3.5">
                <div className="flex items-start gap-2.5">
                  <NoteAuthorAvatar />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-slate-700 leading-tight">{n.author || NOTE_AUTHOR}</p>
                    <p className="text-[11px] text-slate-400 tabular-nums">
                      {formatNoteDate(n.createdAt)}{n.updatedAt ? ' · editada' : ''}
                    </p>
                  </div>
                  <div className="relative">
                    <button
                      onClick={() => setMenuId(menuId === n.id ? null : n.id)}
                      className="p-1 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded transition"
                      title="Opções da nota"
                    >
                      <MoreVertical className="w-4 h-4" />
                    </button>
                    {menuId === n.id && (
                      <div className="absolute right-0 top-7 z-10 w-32 bg-white border border-slate-200 rounded-lg shadow-lg py-1 text-sm">
                        <button
                          onClick={() => { setEditingId(n.id); setEditText(n.content); setMenuId(null); setConfirmDeleteId(null) }}
                          className="w-full flex items-center gap-2 px-3 py-1.5 text-slate-600 hover:bg-slate-50"
                        >
                          <Pencil className="w-3.5 h-3.5" /> Editar
                        </button>
                        <button
                          onClick={() => { setConfirmDeleteId(n.id); setMenuId(null); setEditingId(null) }}
                          className="w-full flex items-center gap-2 px-3 py-1.5 text-red-600 hover:bg-red-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> Excluir
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {editingId === n.id ? (
                  <div className="mt-2.5">
                    <label htmlFor={`edit-note-${n.id}`} className="sr-only">Editar nota</label>
                    <textarea
                      id={`edit-note-${n.id}`}
                      value={editText}
                      onChange={e => setEditText(e.target.value.slice(0, NOTE_MAX))}
                      rows={4}
                      className="w-full resize-y text-sm border border-amber-300 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-amber-300"
                    />
                    <div className="flex justify-end gap-2 mt-1.5">
                      <button onClick={() => setEditingId(null)} className="text-xs text-slate-500 px-2.5 py-1.5 rounded-lg hover:bg-slate-100">Cancelar</button>
                      <button onClick={() => saveEdit(n.id)} disabled={saving || !editText.trim()} className="text-xs font-medium text-white bg-amber-500 hover:bg-amber-600 disabled:opacity-50 px-3 py-1.5 rounded-lg">Salvar</button>
                    </div>
                  </div>
                ) : (
                  <>
                    {n.id === 'ig-analysis' && lead.enrichmentData?.profilePicUrl && (
                      <a
                        href={`https://instagram.com/${lead.enrichmentData.username || ''}`}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-2.5 inline-flex items-center gap-2.5 group"
                        title="Abrir o Instagram"
                      >
                        <img
                          src={lead.enrichmentData.profilePicUrl}
                          alt={`Foto de perfil de @${lead.enrichmentData.username || ''}`}
                          className="w-14 h-14 rounded-full object-cover border border-slate-200"
                        />
                        <span className="text-xs text-violet-600 group-hover:underline">@{lead.enrichmentData.username}</span>
                      </a>
                    )}
                    <p className="mt-2.5 text-sm text-slate-600 whitespace-pre-wrap break-words">{n.content}</p>
                  </>
                )}

                {confirmDeleteId === n.id && (
                  <div className="mt-2.5 flex items-center justify-between gap-2 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                    <span className="text-xs text-red-700">Excluir esta nota?</span>
                    <div className="flex gap-1.5">
                      <button onClick={() => setConfirmDeleteId(null)} className="text-xs text-slate-500 px-2 py-1 rounded hover:bg-white">Não</button>
                      <button onClick={() => removeNote(n.id)} disabled={saving} className="text-xs font-medium text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 px-2.5 py-1 rounded">Excluir</button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </aside>
  )
}

function EditNameModal({ lead, onClose, onSave }) {
  const [name, setName] = useState(lead?.name || '')
  const [saving, setSaving] = useState(false)
  if (!lead) return null
  const submit = async () => {
    if (!name.trim()) return
    setSaving(true)
    await onSave(lead, name.trim())
    setSaving(false)
    onClose()
  }
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div className="bg-white rounded-2xl w-full max-w-sm p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-semibold text-slate-800">Editar nome</h3>
          <button onClick={onClose} className="p-1 text-slate-400 hover:text-slate-600 rounded-lg"><X className="w-4 h-4" /></button>
        </div>
        <input
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && submit()}
          className="w-full text-sm text-slate-700 border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-violet-300"
          placeholder="Nome do lead"
        />
        <div className="flex justify-end gap-2 mt-4">
          <button onClick={onClose} className="text-xs font-medium text-slate-500 hover:text-slate-700 px-3 py-2">Cancelar</button>
          <button
            onClick={submit}
            disabled={saving || !name.trim()}
            className="flex items-center gap-1.5 text-xs font-medium text-white bg-violet-600 hover:bg-violet-700 disabled:opacity-50 px-4 py-2 rounded-lg"
          >
            {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Salvar
          </button>
        </div>
      </div>
    </div>
  )
}

function ConfirmDeleteModal({ lead, onClose, onConfirm }) {
  const [deleting, setDeleting] = useState(false)
  if (!lead) return null
  const confirm = async () => {
    setDeleting(true)
    await onConfirm(lead)
    setDeleting(false)
    onClose()
  }
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div className="bg-white rounded-2xl w-full max-w-sm p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-3 mb-3">
          <div className="w-10 h-10 rounded-full bg-red-50 text-red-600 flex items-center justify-center shrink-0">
            <Trash2 className="w-5 h-5" />
          </div>
          <h3 className="font-semibold text-slate-800">Excluir lead</h3>
        </div>
        <p className="text-sm text-slate-500 mb-4">
          Tem certeza que deseja excluir <span className="font-medium text-slate-700">{lead.name}</span>? Essa ação não pode ser desfeita.
        </p>
        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="text-xs font-medium text-slate-500 hover:text-slate-700 px-3 py-2">Cancelar</button>
          <button
            onClick={confirm}
            disabled={deleting}
            className="flex items-center gap-1.5 text-xs font-medium text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 px-4 py-2 rounded-lg"
          >
            {deleting && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Excluir
          </button>
        </div>
      </div>
    </div>
  )
}

function CreateLeadModal({ open, onClose, onCreate }) {
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [instagram, setInstagram] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  if (!open) return null

  const reset = () => { setName(''); setPhone(''); setInstagram(''); setError('') }
  const close = () => { reset(); onClose() }

  const submit = async () => {
    const trimmedName = name.trim()
    const trimmedPhone = phone.replace(/\D/g, '')
    if (!trimmedName || !trimmedPhone) {
      setError('Nome e WhatsApp são obrigatórios')
      return
    }
    setSaving(true)
    setError('')
    try {
      const res = await fetch(`${API}/leads`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: trimmedName, phone: trimmedPhone, instagram: instagram.trim() || undefined }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.message || 'Erro ao criar lead')
      onCreate(data)
      toast.ok('Lead criado')
      close()
    } catch (e) {
      setError(e.message || 'Erro ao criar lead')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4" onClick={close}>
      <div className="bg-white rounded-2xl w-full max-w-sm p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 rounded-full bg-violet-50 text-violet-600 flex items-center justify-center shrink-0">
            <Plus className="w-5 h-5" />
          </div>
          <h3 className="font-semibold text-slate-800">Novo lead</h3>
        </div>

        <div className="space-y-3">
          <div>
            <label className="text-xs font-medium text-slate-500 mb-1 block">Nome *</label>
            <input
              type="text"
              value={name}
              onChange={e => setName(e.target.value)}
              placeholder="Nome do lead"
              className="w-full text-sm border border-slate-200 rounded-xl px-3.5 py-2.5 focus:outline-none focus:ring-2 focus:ring-violet-300"
              autoFocus
            />
          </div>
          <div>
            <label className="text-xs font-medium text-slate-500 mb-1 block">WhatsApp * (com DDI, ex: 5571999999999)</label>
            <input
              type="tel"
              value={phone}
              onChange={e => setPhone(e.target.value.replace(/\D/g, ''))}
              placeholder="5571999999999"
              className="w-full text-sm border border-slate-200 rounded-xl px-3.5 py-2.5 focus:outline-none focus:ring-2 focus:ring-violet-300"
              onKeyDown={e => e.key === 'Enter' && submit()}
            />
          </div>
          <div>
            <label className="text-xs font-medium text-slate-500 mb-1 block">Instagram (opcional)</label>
            <input
              type="text"
              value={instagram}
              onChange={e => setInstagram(e.target.value)}
              placeholder="@usuario"
              className="w-full text-sm border border-slate-200 rounded-xl px-3.5 py-2.5 focus:outline-none focus:ring-2 focus:ring-violet-300"
              onKeyDown={e => e.key === 'Enter' && submit()}
            />
          </div>
          {error && <p className="text-xs text-red-500">{error}</p>}
        </div>

        <div className="flex justify-end gap-2 mt-4">
          <button onClick={close} className="text-xs font-medium text-slate-500 hover:text-slate-700 px-3 py-2">Cancelar</button>
          <button
            onClick={submit}
            disabled={saving}
            className="flex items-center gap-1.5 text-xs font-medium text-white bg-violet-600 hover:bg-violet-700 disabled:opacity-50 px-4 py-2 rounded-lg"
          >
            {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Criar lead
          </button>
        </div>
      </div>
    </div>
  )
}

export default function KanbanLeads() {
  const [board, setBoard] = useState({ novo: [], atendimento: [], 'nao-qualificado': [], qualificado: [], contactado: [], 'ja-fez-prompt': [], 'ja-apresentado': [], 'em-negociacao': [], vendeu: [], perdido: [] })
  const { stages: customStages, reload: reloadCustomStages, setStages: setCustomStages } = useCustomKanbanStages()
  const columns = useMemo(() => [
    ...COLUMNS,
    ...customStages.map((cs, i) => ({
      id: cs.stageKey,
      dbId: cs.id,
      title: cs.title,
      icon: Layers,
      custom: true,
      ...CUSTOM_COLUMN_STYLES[i % CUSTOM_COLUMN_STYLES.length],
    })),
  ], [customStages])
  const columnsRef = useRef(columns)
  columnsRef.current = columns
  const [loading, setLoading] = useState(true)
  const [connected, setConnected] = useState(false)
  const [reloadTick, setReloadTick] = useState(0) // botão Atualizar: refaz o fetch do board sem trocar o board por spinner
  const [refreshing, setRefreshing] = useState(false)
  const [activeId, setActiveId] = useState(null)
  const [selected, setSelected] = useState(null)
  const [editing, setEditing] = useState(null)
  const [deleting, setDeleting] = useState(null)
  const [creating, setCreating] = useState(false)
  const [search, setSearch] = useState('')
  const demoMode = useDemoMode()
  const [campaigns, setCampaigns] = useState([]) // [{ campaign, count, lastLeadAt }]
  const [campaignFilter, setCampaignFilter] = useState(ALL_CAMPAIGNS)
  const boardRef = useRef(board)
  boardRef.current = board
  const selectedRef = useRef(selected)
  selectedRef.current = selected
  const campaignFilterRef = useRef(campaignFilter)
  campaignFilterRef.current = campaignFilter
  const lastDragEnd = useRef(0)
  const lastFetchedFilter = useRef(null)

  // Um lead "pertence" ao filtro atual de campanha? Usado tanto no fetch inicial
  // (via query param) quanto pra decidir se um evento realtime deve entrar no
  // board ou ser ignorado (lead de outra campanha não deve aparecer no meio).
  const matchesCampaignFilter = useCallback((lead, filter) => {
    if (filter === ALL_CAMPAIGNS) return true
    if (filter === ORGANIC) return !!lead.tags?.includes('organico')
    if (filter === ORPHAN_CAMPAIGN) return !lead.utmCampaign
    return lead.utmCampaign === filter
  }, [])

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }))

  const findLead = useCallback((id) => {
    for (const col of columnsRef.current) {
      const f = (boardRef.current[col.id] || []).find((l) => l.id === id)
      if (f) return f
    }
    return null
  }, [])

  // Remove o lead de todas as colunas e o insere no topo da coluna alvo
  const placeLead = useCallback((lead, handoff = false) => {
    setBoard((prev) => {
      const next = {}
      for (const col of columnsRef.current) next[col.id] = (prev[col.id] || []).filter((l) => l.id !== lead.id)
      const target = lead.kanbanStage && next[lead.kanbanStage] ? lead.kanbanStage : 'novo'
      next[target] = [{ ...lead, _handoff: handoff }, ...next[target]]
      return next
    })
    // mantém o modal aberto em sincronia com updates em tempo real
    if (selectedRef.current?.id === lead.id) setSelected((s) => ({ ...s, ...lead }))
  }, [])

  // Atualiza um lead sem trocar de coluna (ex.: pausar IA)
  const updateLeadInPlace = useCallback((updated) => {
    setBoard((prev) => {
      const next = {}
      for (const col of columnsRef.current) next[col.id] = (prev[col.id] || []).map((l) => (l.id === updated.id ? { ...l, ...updated } : l))
      return next
    })
    if (selectedRef.current?.id === updated.id) setSelected((s) => ({ ...s, ...updated }))
  }, [])

  const removeLead = useCallback((id) => {
    setBoard((prev) => {
      const next = {}
      for (const col of columnsRef.current) next[col.id] = (prev[col.id] || []).filter((l) => l.id !== id)
      return next
    })
    if (selectedRef.current?.id === id) setSelected(null)
  }, [])

  // Handler do socket 'lead:updated'. Só reposiciona (topo da coluna) quando o
  // lead REALMENTE mudou de raia ou ainda não está no board. Antes chamava
  // placeLead sempre, então qualquer update — inclusive o fetch-avatar disparado
  // só de abrir a conversa — jogava o card pro topo da própria raia, fazendo o
  // card "fugir" do lugar debaixo do cursor.
  const applyLeadUpdate = useCallback((lead) => {
    const currentStage = Object.keys(boardRef.current).find((stage) =>
      boardRef.current[stage].some((l) => l.id === lead.id),
    )
    const targetStage = lead.kanbanStage && boardRef.current[lead.kanbanStage] ? lead.kanbanStage : 'novo'
    if (currentStage && currentStage === targetStage) {
      updateLeadInPlace(lead)
    } else {
      placeLead(lead)
    }
  }, [placeLead, updateLeadInPlace])

  const saveName = useCallback(async (lead, name) => {
    updateLeadInPlace({ id: lead.id, name }) // otimista
    try {
      const res = await fetch(`${API}/leads/${lead.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name }),
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const fresh = await res.json()
      updateLeadInPlace(fresh)
      toast.ok('Nome salvo')
    } catch (e) {
      console.error('Erro ao salvar nome', e)
      updateLeadInPlace({ id: lead.id, name: lead.name }) // reverte
      toast.error('Não salvou o nome. Tente de novo.')
    }
  }, [updateLeadInPlace])

  const deleteLead = useCallback(async (lead) => {
    removeLead(lead.id) // otimista
    try {
      const res = await fetch(`${API}/leads/${lead.id}`, { method: 'DELETE' })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      toast.ok(`Lead ${lead.name} excluído`)
    } catch (e) {
      console.error('Erro ao excluir lead', e)
      placeLead(lead) // volta o card
      toast.error('Não excluiu o lead. Tente de novo.')
    }
  }, [removeLead, placeLead])

  const assignVendedor = useCallback(async (leadId, assignedTo) => {
    updateLeadInPlace({ id: leadId, assignedTo })
    try {
      const res = await fetch(`${API}/leads/${leadId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ assignedTo }),
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const fresh = await res.json()
      updateLeadInPlace(fresh)
      setSelected(prev => prev?.id === leadId ? { ...prev, assignedTo: fresh.assignedTo } : prev)
      toast.ok('Vendedor salvo')
    } catch (e) {
      console.error('Erro ao salvar vendedor', e)
      toast.error('Não salvou o vendedor. Tente de novo.')
    }
  }, [updateLeadInPlace])

  const createStage = useCallback(async (title) => {
    const res = await fetch(`${API}/leads/kanban-stages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title }),
    })
    if (!res.ok) {
      const err = await res.json().catch(() => null)
      throw new Error(err?.message || 'Erro ao criar raia')
    }
    const stage = await res.json()
    setCustomStages((prev) => [...prev, stage])
    toast.ok('Raia criada')
    setBoard((prev) => ({ ...prev, [stage.stageKey]: [] }))
  }, [setCustomStages])

  const renameStage = useCallback(async (column, title) => {
    setCustomStages((prev) => prev.map((s) => (s.id === column.dbId ? { ...s, title } : s))) // otimista
    try {
      const res = await fetch(`${API}/leads/kanban-stages/${column.dbId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title }),
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const fresh = await res.json()
      setCustomStages((prev) => prev.map((s) => (s.id === column.dbId ? fresh : s)))
      toast.ok('Raia renomeada')
    } catch (e) {
      console.error('Erro ao renomear raia', e)
      toast.error('Não renomeou a raia')
      reloadCustomStages()
    }
  }, [setCustomStages, reloadCustomStages])

  const deleteStage = useCallback(async (column) => {
    if (!window.confirm(`Excluir a raia "${column.title}"? Ela precisa estar vazia.`)) return
    try {
      const res = await fetch(`${API}/leads/kanban-stages/${column.dbId}`, { method: 'DELETE' })
      if (!res.ok) {
        const err = await res.json().catch(() => null)
        toast.error(err?.message || 'Não foi possível excluir a raia.')
        return
      }
      setCustomStages((prev) => prev.filter((s) => s.id !== column.dbId))
      toast.ok('Raia excluída')
      setBoard((prev) => {
        const next = { ...prev }
        delete next[column.id]
        return next
      })
    } catch (e) {
      console.error('Erro ao excluir raia', e)
    }
  }, [setCustomStages])

  // Notas do painel lateral: cria/edita/exclui e já aplica o lead atualizado
  // no board e no modal aberto. Lança erro pro painel mostrar a mensagem.
  const noteRequest = useCallback(async (leadId, method, path = '', body) => {
    const res = await fetch(`${API}/leads/${leadId}/notes${path}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const fresh = await res.json()
    updateLeadInPlace(fresh)
    toast.ok(method === 'DELETE' ? 'Nota excluída' : 'Nota salva')
    return fresh
  }, [updateLeadInPlace])

  // Devolve quantos números receberam o aviso — o modal usa isso pra dizer se o closer foi avisado.
  const saveMeeting = useCallback(async (leadId, meetingAt) => {
    const res = await fetch(`${API}/leads/${leadId}/meeting`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ meetingAt }),
    })
    if (!res.ok) throw new Error('Falha ao salvar reunião')
    const { lead: fresh, notified } = await res.json()
    updateLeadInPlace({ id: leadId, meetingAt: fresh.meetingAt })
    return notified
  }, [updateLeadInPlace])

  const createLead = useCallback((lead) => {
    placeLead(lead)
  }, [placeLead])

  const togglePause = useCallback(async (lead) => {
    const paused = !lead.aiPaused
    updateLeadInPlace({ id: lead.id, aiPaused: paused }) // otimista
    try {
      const res = await fetch(`${API}/leads/${lead.id}/ai-pause`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paused }),
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const fresh = await res.json()
      updateLeadInPlace(fresh)
      toast.ok(paused ? 'IA pausada nesse lead' : 'IA reativada nesse lead')
    } catch (e) {
      console.error('Erro ao alternar pausa da IA', e)
      updateLeadInPlace({ id: lead.id, aiPaused: !paused }) // reverte
      toast.error(paused ? 'Não pausou a IA. Tente de novo.' : 'Não reativou a IA. Tente de novo.')
    }
  }, [updateLeadInPlace])

  // Carrega a lista de campanhas uma vez pro dropdown, e já seleciona a mais
  // recente como filtro padrão (evita abrir o board com campanhas antigas
  // misturadas). Usuário pode trocar pra "Todas" ou "Órfão" quando quiser.
  useEffect(() => {
    let active = true
    fetch(`${API}/leads/kanban/campaigns`)
      .then((r) => r.json())
      .then((rows) => {
        if (!active) return
        setCampaigns(rows || [])
        const latestReal = (rows || []).find((r) => r.campaign && r.campaign !== ORGANIC)
        if (latestReal) setCampaignFilter(latestReal.campaign)
      })
      .catch((e) => console.error('Erro ao carregar campanhas', e))
    return () => { active = false }
  }, [])

  useEffect(() => {
    let active = true
    if (reloadTick === 0 || campaignFilterRef.current !== lastFetchedFilter.current) setLoading(true)
    lastFetchedFilter.current = campaignFilter
    const qs = campaignFilter === ALL_CAMPAIGNS ? '' : `?campaign=${encodeURIComponent(campaignFilter)}`
    fetch(`${API}/leads/kanban${qs}`)
      .then((r) => r.json())
      .then((data) => {
        if (!active) return
        // O backend já devolve uma entrada por raia (fixa + customizada, ver
        // findKanban em leads.service.ts) — não precisa enumerar aqui, e assim
        // uma raia criada depois funciona sem mudar este código.
        setBoard(data || {})
      })
      .catch((e) => console.error('Erro ao carregar Kanban', e))
      .finally(() => { if (active) { setLoading(false); setRefreshing(false) } })
    return () => { active = false }
  }, [campaignFilter, reloadTick])

  // /kanban?lead=<id> (vindo da Agenda) abre direto o modal desse lead.
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('lead')
    if (!id) return
    window.history.replaceState(null, '', window.location.pathname)
    fetch(`${API}/leads/${id}`).then((r) => (r.ok ? r.json() : null)).then((lead) => lead && setSelected(lead)).catch(() => {})
  }, [])

  useEffect(() => {
    const socket = io(SOCKET_URL, socketOptions())
    socket.on('connect', () => setConnected(true))
    socket.on('disconnect', () => setConnected(false))
    // Só reflete no board eventos de leads que pertencem à campanha filtrada
    // no momento — sem isso, um lead de outra campanha "vazaria" pro board
    // filtrado assim que respondesse algo no WhatsApp.
    socket.on('lead:created', (lead) => { if (matchesCampaignFilter(lead, campaignFilterRef.current)) placeLead(lead) })
    socket.on('lead:updated', (lead) => { if (matchesCampaignFilter(lead, campaignFilterRef.current)) applyLeadUpdate(lead) })
    socket.on('lead:handoff', (lead) => { if (matchesCampaignFilter(lead, campaignFilterRef.current)) placeLead(lead, true) })
    socket.on('lead:deleted', ({ id }) => removeLead(id))
    return () => socket.disconnect()
  }, [placeLead, applyLeadUpdate, removeLead, matchesCampaignFilter])

  const handleDragStart = (event) => setActiveId(event.active.id)

  const handleDragEnd = (event) => {
    setActiveId(null)
    lastDragEnd.current = Date.now()
    const { active, over } = event
    if (!over) return
    const leadId = active.id
    const target = over.id
    let current = null
    let lead = null
    for (const col of columnsRef.current) {
      const found = (boardRef.current[col.id] || []).find((l) => l.id === leadId)
      if (found) { current = col.id; lead = found; break }
    }
    if (!lead || current === target) return

    setBoard((prev) => {
      const next = { ...prev }
      next[current] = (prev[current] || []).filter((l) => l.id !== leadId)
      next[target] = [{ ...lead, kanbanStage: target, _handoff: false }, ...(prev[target] || [])]
      return next
    })

    fetch(`${API}/leads/${leadId}/kanban`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kanbanStage: target }),
    })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const title = columnsRef.current.find((c) => c.id === target)?.title || target
        toast.ok(`${lead.name} movido pra ${title}`)
      })
      .catch((e) => {
        console.error('Erro ao mover lead', e)
        placeLead({ ...lead, kanbanStage: current }) // volta pra raia anterior
        toast.error('Não moveu o card. Tente de novo.')
      })
  }

  // Abre o modal só se não acabou de arrastar (evita abrir após soltar)
  const openLead = (lead) => {
    if (Date.now() - lastDragEnd.current < 200) return
    setSelected(lead)
  }

  const activeLead = activeId ? findLead(activeId) : null

  const searchNorm = search.trim().toLowerCase()
  const searchDigits = search.replace(/\D/g, '')
  const matchesSearch = (lead) => {
    if (!searchNorm) return true
    if (lead.name?.toLowerCase().includes(searchNorm)) return true
    if (lead.email?.toLowerCase().includes(searchNorm)) return true
    if (lead.instagram?.toLowerCase().includes(searchNorm)) return true
    if (searchDigits && lead.phone?.replace(/\D/g, '').includes(searchDigits)) return true
    return false
  }
  const filteredBoard = searchNorm
    ? Object.fromEntries(columns.map((col) => [col.id, (board[col.id] || []).filter(matchesSearch)]))
    : board

  return (
    <div className="p-6 h-full flex flex-col">
      <div className="flex items-center justify-between mb-4 gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-800">Kanban de Leads</h2>
          <p className="text-sm text-slate-500">O agente SDR move os cards automaticamente. Você também pode arrastar.</p>
        </div>
        <div className="flex items-center gap-3">
          <div className="relative">
            <Layers className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <select
              value={campaignFilter}
              onChange={(e) => setCampaignFilter(e.target.value)}
              title="Filtrar por campanha"
              className="pl-9 pr-7 py-2 rounded-lg border border-slate-200 bg-white text-sm outline-none focus:ring-2 focus:ring-violet-300 max-w-[220px] appearance-none"
            >
              <option value={ALL_CAMPAIGNS}>Todas as campanhas</option>
              {campaigns.filter((c) => c.campaign && c.campaign !== ORGANIC).map((c) => (
                <option key={c.campaign} value={c.campaign}>{c.campaign} ({c.count})</option>
              ))}
              {campaigns.some((c) => c.campaign === ORGANIC) && (
                <option value={ORGANIC}>
                  🌱 Orgânico (bio) ({campaigns.find((c) => c.campaign === ORGANIC)?.count || 0})
                </option>
              )}
              {campaigns.some((c) => !c.campaign) && (
                <option value={ORPHAN_CAMPAIGN}>
                  Órfão — sem campanha ({campaigns.find((c) => !c.campaign)?.count || 0})
                </option>
              )}
            </select>
          </div>
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Buscar lead..."
              className="pl-9 pr-8 py-2 rounded-lg border border-slate-200 bg-white text-sm outline-none focus:ring-2 focus:ring-violet-300 w-56"
            />
            {search && (
              <button
                onClick={() => setSearch('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <button
            onClick={() => { setRefreshing(true); setReloadTick((t) => t + 1); reloadCustomStages() }}
            disabled={refreshing}
            title="Recarregar o Kanban"
            className="flex items-center gap-1.5 text-xs font-medium px-3 py-2 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-100 transition disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Atualizar
          </button>
          <div className="flex items-center gap-1.5 text-xs">
            <span className={`w-2 h-2 rounded-full ${connected ? 'bg-emerald-500' : 'bg-slate-300'}`} />
            <span className="text-slate-500">{connected ? 'Tempo real' : 'Offline'}</span>
          </div>
          <button
            onClick={() => setDemoMode(!demoMode)}
            title={demoMode ? 'Mostrar números dos leads' : 'Ocultar números dos leads (modo demonstração)'}
            className={`flex items-center gap-1.5 text-xs font-medium px-3 py-2 rounded-lg border transition ${
              demoMode ? 'bg-amber-50 border-amber-200 text-amber-700' : 'border-slate-200 text-slate-500 hover:bg-slate-100'
            }`}
          >
            {demoMode ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            {demoMode ? 'Números ocultos' : 'Ocultar números'}
          </button>
          <button
            onClick={() => setCreating(true)}
            className="flex items-center gap-1.5 text-xs font-medium text-white bg-violet-600 hover:bg-violet-700 px-3.5 py-2 rounded-lg transition"
          >
            <Plus className="w-4 h-4" /> Novo Lead
          </button>
        </div>
      </div>

      {loading ? (
        <div className="flex-1 flex items-center justify-center text-slate-400">
          <Loader2 className="w-6 h-6 animate-spin" />
        </div>
      ) : (
        <DndContext sensors={sensors} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
          <div className="flex gap-4 flex-1 overflow-x-auto pb-2">
            {columns.map((col) => (
              <Column
                key={col.id}
                column={col}
                leads={filteredBoard[col.id] || []}
                onOpen={openLead}
                onEdit={setEditing}
                onDelete={setDeleting}
                custom={col.custom}
                onRenameStage={renameStage}
                onDeleteStage={deleteStage}
              />
            ))}
            <NewStageColumn onCreate={createStage} />
          </div>
          <DragOverlay dropAnimation={null}>
            {activeLead ? <CardContent lead={activeLead} overlay /> : null}
          </DragOverlay>
        </DndContext>
      )}

      <ConversationModal key={selected?.id} lead={selected} onClose={() => setSelected(null)} onTogglePause={togglePause} onAssign={assignVendedor} onNoteRequest={noteRequest} onSaveMeeting={saveMeeting} />
      <EditNameModal key={editing?.id} lead={editing} onClose={() => setEditing(null)} onSave={saveName} />
      <ConfirmDeleteModal lead={deleting} onClose={() => setDeleting(null)} onConfirm={deleteLead} />
      <CreateLeadModal open={creating} onClose={() => setCreating(false)} onCreate={createLead} />
      <Toaster />
    </div>
  )
}
