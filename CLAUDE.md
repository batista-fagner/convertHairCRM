# CLAUDE.md — convertHairCRM

## 📋 Visão Geral do Projeto

**convertHairCRM** é um fork do funnel-platform adaptado para o sócio (Sofia como agente IA).
Funil: Ad Meta → ConvertHairPage (redirect) → Grupo WhatsApp → Sofia (IA) → MQL → Meta CAPI

**Tech Stack:** NestJS 11, TypeORM, PostgreSQL (Supabase), React 18 + Vite + shadcn/ui + Tailwind

**Integrações:**
- Meta Ads API (pixel `26684736604534893`)
- uazapi (WhatsApp — token do sócio)
- OpenAI GPT-4o-mini (compartilhado com funnel-platform)
- RapidAPI Instagram (compartilhado)

---

## 🏗️ Estrutura

```
convertHairCRM/
├── CLAUDE.md
├── backend/         # NestJS na porta 3002 (local)
│   ├── src/
│   └── .env         # NÃO commitar
└── frontend/        # React CRM na porta 5174 (local)
    └── .env         # VITE_API_URL=http://localhost:3002/api
```

---

## 🚀 Como Rodar Local

```bash
# Backend (porta 3002)
cd convertHairCRM/backend
npm install
npm start

# Frontend CRM (porta 5174)
cd convertHairCRM/frontend
npm install
npm run dev
```

---

## 🌐 Infraestrutura

- **Backend:** Railway → `convertHairCRM/backend/` (root directory = `backend/`)
- **Landing page:** `ConvertHairPage` → Vercel (`batista-fagner/ConvertHairPage`)
- **Banco:** Supabase próprio — projeto `bsajckksdesgwsyzutnc` (migrado em 2026-09-01, o antigo `lvnljmxppizafpbgolss` estava estourando limite de egress). ⚠️ **Sempre usar o pooler** (`aws-0-us-east-1.pooler.supabase.com`, usuário `postgres.bsajckksdesgwsyzutnc`) — o host direto (`db.<ref>.supabase.co`) só resolve em IPv6 e o Railway não tem saída IPv6 (`ENETUNREACH`), já causou downtime uma vez.
- **Storage:** mesmo projeto novo, bucket `lead-avatars` (avatares de lead, migrado junto). Carrossel usa Cloudflare R2 (`R2_BUCKET=converthair-ig`), não Supabase Storage.

---

## 🔄 Fluxo do Funil

```
Ad Meta (com UTMs) → ConvertHairPage (Vercel)
  → captura fbclid + fbp + fbc + UTMs
  → POST /api/track/click (Railway)
  → redirect automático pro grupo WhatsApp

Pessoa entra no grupo
  → SSE uazapi detecta (GroupJoinService)
  → busca nome no WhatsApp (/contacts/info)
  → cria Lead no banco
  → envia Lead event ao Meta (CAPI)
  → Sofia aborda: coleta nome (se não tiver) + faturamento

Faturamento 30k+ → MQL
  → evento MQL-CA01 enviado ao Meta (CAPI)
  → notificação WhatsApp pro sócio
  → lead marcado como MQL no CRM
```

---

## ⚙️ Variáveis de Ambiente

### Backend (Railway)

| Variável | Status | Descrição |
|----------|--------|-----------|
| `SUPABASE_DATABASE_URL` | ✅ configurado | Pooler do projeto `bsajckksdesgwsyzutnc` (migrado 2026-09-01) — nunca usar o host direto (IPv6, ver seção Infraestrutura) |
| `UAZAPI_TOKEN` | ⚠️ pendente | Token instância WhatsApp dele |
| `MQL_NOTIFICATION_PHONE` | ⚠️ pendente | Número pra receber notificação MQL |
| `FB_PIXEL_ID` | ✅ `1749062199421538` | Pixel/dataset "Convert hair" do sócio (corrigido em 2026-08-09 — valor antigo estava errado nesta doc) |
| `FB_ACCESS_TOKEN` | ✅ configurado | Token CAPI (SYSTEM_USER, não expira) |
| `OPENAI_API_KEY` | ✅ compartilhado | Mesmo do funnel-platform |
| `UAZAPI_BASE_URL` | ✅ `https://labsai.uazapi.com` | |
| `NODE_ENV` | ✅ `production` | |
| `DISABLE_GROUP_JOIN_SSE` | ✅ não colocar | SSE ativo em prod por padrão |
| `FB_LEADS_TOKEN` | ✅ configurado | Token de usuário de longa duração (~60 dias) com `leads_retrieval` — busca os dados do Formulário Instantâneo. **Expira em 2026-12-13 — renovar antes** (ver seção Formulário Instantâneo) |
| `FB_LEADS_FORM_ID` | ✅ `1947596935912490` | ID do formulário "ConvertHair50" |
| `LEADGEN_WEBHOOK_VERIFY_TOKEN` | ✅ `converthair-leadgen-2026` | Verify token do webhook de Lead Ads — precisa bater com o cadastrado no App Dashboard (Meta) |
| `SCRAPECREATORS_API_KEY` | ⚠️ pendente | Scrape Creators (análise do Instagram do lead). Sem ela o enriquecimento fica parado |
| `JWT_SECRET` | ⚠️ obrigatório | Assina o login do CRM. **Sem ele o backend nem sobe** (AuthModule lança erro no boot) |
| `JWT_EXPIRES_IN` | opcional | Duração da sessão, padrão `30d` |
| `RESEND_API_KEY` | ⚠️ pendente | Mesma chave do fisio-secretary — envia os dados de acesso dos usuários |
| `RESEND_FROM_EMAIL` | opcional | Padrão `Convert Hair <contato@converthair.com.br>` (domínio já verificado no Resend) |
| `CRM_URL` | opcional | URL do front (sem `/login`) — vira o link "Entrar no CRM" no email de acesso |

### 🔐 Login (JWT) — `backend/src/auth/`
- Tabela `users` (email, nome, senha bcrypt, `role` = `socio` | `sdr`, `active`). Sócio gerencia usuários em **Sistema → Usuários** (`/usuarios`): cria (senha gerada e enviada por email via Resend; se o email falhar, a senha aparece na tela), reenvia acesso (gera senha nova), troca papel, desativa.
- **Guard global**: toda rota da API exige `Authorization: Bearer <jwt>`. **Rota chamada de fora do CRM (webhook novo, página pública do ConvertHairPage) precisa de `@Public()`** (`auth/auth.decorators.ts`), senão passa a responder 401. GET também aceita `?token=` (links de download / conectar Google Calendar).
- O guard confere no banco se o usuário segue ativo (cache 60s, invalidado ao editar) — desativar corta o acesso na hora.
- Socket.IO (`RealtimeGateway`) recusa conexão sem JWT em `handshake.auth.token`.
- Front: `frontend/src/lib/auth.js` intercepta o `fetch` global (anexa o token, 401 → volta pro login). Sessão em `localStorage`. Não há mais bypass de login em dev.
- Primeiro sócio (a tela exige estar logado): `npm run create-user -- email@x.com "Nome" socio [senha]` no `backend/`.
- Pendente: troca de senha pelo próprio usuário.

### Backend Local (.env)
- Porta: `3002`
- `DISABLE_GROUP_JOIN_SSE=true` (não escuta SSE local)

### Frontend (.env)
```
VITE_API_URL=http://localhost:3002/api
```

### ConvertHairPage (Vercel)
```
VITE_API_URL=https://<url-railway-do-socio>/api
VITE_WA_URL=https://chat.whatsapp.com/<link-do-grupo>
```

---

## 🤖 Sofia — Agente SDR WhatsApp

**Agente IA de qualificação** via WhatsApp. Conversa natural, coleta dados, qualifica leads e encaminha ao especialista.

**Webhook:** `POST /api/webhooks/sdr` (instância uazapi separada do Efraim)

**Stages (Kanban):**
1. `novo` — lead acabou de chegar, IA faz 1ª pergunta
2. `atendimento` — lead respondeu (stage=qualificacao), conversa em andamento
3. `nao-qualificado` — IA determinou fora do perfil (stage=frio)
4. `qualificado` — lead passou nos critérios (stage=quente), pronto para especialista (MQL marcado)
5. `ja-fez-prompt`, `ja-apresentado`, `em-negociacao`, `vendeu`, `perdido` — raias do operador
6. Raias **criadas pelo usuário** direto no Kanban (botão "Nova raia") — ver seção "Raias customizadas do Kanban" abaixo. A IA nunca move um lead pra nenhuma delas.

**Fluxo de qualificação (2 perguntas — desde 2026-10-01):**
Abertura = saudação (bolha 1, calculada no código) + já a pergunta 1 (bolha 2).
1. Quantas mensagens recebe por dia no WhatsApp? (`mensagensPorDia`)
2. Faz tráfego pago? (`investeAnuncio`) — só perguntada se volume >= 15

**Critério de QUALIFICADO:** `mensagensPorDia >= 10` (`MIN_MENSAGENS_POR_DIA` em `sdr.service.ts`), faça tráfego ou não. Não pergunta mais se vende cabelo nem Instagram — só desqualifica `vendeCabelo=false` se o lead disser espontaneamente (ou cliente final comprando pra si).

- Volume >= 15 → MQL pro Meta na hora (raia "qualificado")
- Resposta de tráfego (ou Sofia desistiu dela → `stage=encerrado`) → handoff: mensagem de transferência + `aiPaused=true` + notificação ao operador (inclui "Faz tráfego pago: sim/não")
- Não soube estimar volume (`semEstimativaVolume`) → também faz handoff, sem virar MQL
- Volume < 15 / iniciante → encerra, stage=frio, IA pausa

⚠️ O prompt que roda em produção é o salvo no banco (`settings.sdr_prompt`), não o do código — mudança de fluxo exige atualizar os dois (e subir o código ANTES de trocar o do banco, senão a lógica de qualificação/handoff fica desalinhada).

**Prompt:** `backend/src/sdr/sdr.prompt.ts` — `DEFAULT_SDR_PROMPT` (editável em Settings, com chat simulador)

**Modelo de IA:** configurável em Settings (GPT-5.4-mini ou GPT-4.1-mini)

**Desqualificação automática:** stage=frio → `aiPaused=true` (IA para de responder)

**Extração de dados:** IA retorna `mensagensPorDia` / `investeAnuncio` no JSON → salvos no lead, exibidos na notificação ao operador

---

## 👩‍💼 Login da SDR (agendamentos por telefone)

**O que é:** um segundo login (`sessionStorage.crm_role = 'sdr'`) pra uma SDR humana ligar pros leads e agendar call — sem envolver a Sofia (IA). Adicionado em 2026-09-23.

**Como funciona:**
- `frontend/src/pages/Login.jsx` — segundo par de credenciais via env (`VITE_SDR_USER` / `VITE_SDR_PASSWORD_HASH`, mesmo esquema SHA-256 client-side do login do sócio — **não é autenticação real de backend**, é o mesmo nível de proteção que já existia). Login como SDR grava `crm_role='sdr'` no `sessionStorage` e manda direto pro `/kanban`.
- `frontend/src/App.jsx` (`RequireRole`) — com `crm_role='sdr'`, qualquer rota fora de `/kanban` redireciona de volta pra lá (mesmo digitando a URL direto).
- `frontend/src/components/Layout.jsx` — menu lateral da SDR só mostra "Kanban" (array `SDR_NAV_GROUPS`); o sócio continua vendo o menu completo.
- A SDR enxerga o **mesmo board** de leads que o sócio (não é uma view filtrada) — só o menu é mais curto.
- Fluxo de trabalho sugerido: SDR liga pro lead → se agendar, arrasta o card pra uma raia tipo "Agendamentos"; enquanto está no meio da ligação/tentativa, usa uma raia tipo "Atendimento pelo SDR" (essas raias não existem prontas — o sócio cria pelo Kanban, ver seção abaixo). Se a Sofia (IA) ainda estiver ativa nesse lead, ela continua respondendo normalmente — a SDR precisa pausar manualmente (switch que já existe no card/modal do Kanban) antes de assumir a conversa.

**Agendamento de reunião pro closer** (adicionado em 2026-10-01): no modal do lead (Kanban), botão "Reunião" abre um campo de data/hora. Salvar chama `PATCH /leads/:id/meeting` (`leads.controller.ts`), grava `leads.meeting_at` e manda WhatsApp (instância do CRM, `SDR_UAZAPI_TOKEN`) pros números de Configurações → "Aviso de Reunião Agendada (closer)" (setting `meeting_notify_phones`). Avisa ao agendar, remarcar e desmarcar; o card mostra um selo com a data. Não move o card de raia sozinho e não manda lembrete antes da reunião.

⚠️ **Limitação conhecida (mesma do login do sócio):** é só uma trava de UI. Nenhum endpoint do backend valida token/role — quem tiver a URL da API pode chamar qualquer rota direto. Não é um problema novo introduzido aqui, é a mesma superfície que o CRM já tinha.

---

## 🧩 Raias customizadas do Kanban

**O que é:** qualquer raia além das fixas listadas acima pode ser criada, renomeada e excluída **pelo próprio usuário**, direto no Kanban — sem precisar de deploy. Adicionado em 2026-09-23 (ex.: as raias de trabalho da SDR).

**Como funciona:**
- `backend/src/common/entities/kanban-custom-stage.entity.ts` — tabela `kanban_custom_stages` (`id`, `stage_key`, `title`, `created_at`). `stage_key` é gerado (slug do título) na criação e **nunca muda** depois — mesmo que o título seja renomeado, senão todo lead que já está na raia ficaria com `kanban_stage` apontando pra uma chave inexistente.
- `LeadsService.getCustomStages/createCustomStage/renameCustomStage/deleteCustomStage` (`leads.service.ts`) + rotas em `leads.controller.ts`: `GET/POST /leads/kanban-stages`, `PATCH/DELETE /leads/kanban-stages/:id`.
- `LeadsService.findKanban()` une `KANBAN_STAGES` (fixas) com as raias customizadas antes de montar o board — uma raia nova aparece automaticamente pra quem abrir o Kanban, sem mexer em nenhum código.
- Excluir uma raia é bloqueado (409) enquanto ela tiver leads dentro — precisa mover os leads pra outra raia antes.
- Frontend: `frontend/src/pages/KanbanLeads.jsx` — botão "Nova raia" no fim do board; raias customizadas ganham ícone/cor genéricos (ciclam por `CUSTOM_COLUMN_STYLES`) e mostram lápis (renomear) e lixeira (excluir) no cabeçalho — as raias fixas não têm esses controles.
- A IA (Sofia) nunca move um lead pra uma raia customizada — `deriveKanbanStage` (`sdr.service.ts`) só conhece as fixas. São raias 100% manuais (drag-and-drop).

---

## ⏰ Follow-up Automático

**O que faz:** Cron a cada 5 min verifica leads SDR com IA ativada que não responderam há X minutos (configurável).

**Regras:**
- IA enviou a última mensagem + lead não respondeu há X minutos → dispara 1x
- Lead responde → `followupSentAt=null` (ciclo reinicia)
- IA desativada (`aiPaused=true`) → não envia follow-up
- Stage = encerrado → pula (operador assumiu)

**Modos:**
- **Texto fixo:** você define a mensagem em Configurações
- **IA gera:** Sofia analisa histórico e cria mensagem personalizada

**Configurável em Settings → Follow-up Automático:**
- Toggle ativar/desativar
- Tempo de inatividade (minutos) — atalhos: 30min, 1h, 2h, 6h, 12h
- Modo: Texto fixo ou IA gera
- Textarea pra editar mensagem (se modo fixo)

---

## ⚙️ Settings — Configurações da Sofia

**Página de Configurações** (`/settings` no CRM):

**1. Prompt da IA SDR**
- Editor de texto grande (680px altura) com textarea
- Simulador ao lado: chat WhatsApp-style pra testar o prompt em tempo real
- Botão "Restaurar padrão" → refill textarea com DEFAULT_SDR_PROMPT
- Botão "Salvar" → persiste no banco
- Badge "Personalizado" / "Padrão" mostra status

**2. Seletor de Modelo**
- Dois botões: GPT-5.4 Mini (padrão) | GPT-4.1 Mini
- Salva automaticamente em Settings

**3. Follow-up Automático** (veja seção acima)

---

## 📋 Formulário Instantâneo (Lead Ads) — campanha "Tráfego pago" (serviço de tráfego)

Segundo funil, **separado** do WhatsApp/Sofia — usa Meta Lead Ads (formulário nativo do Instagram/Facebook, "ConvertHair - Trafego Pago") em vez de Click-to-WhatsApp. O formulário é **condicional**: quem desqualifica cai numa página de "não lead" e nada é enviado; só chega ao CRM quem completa e envia (e é esse que o Meta cobra como lead). **Não há evento de qualificação** (o antigo `MQL+30` foi removido em 2026-10-14 — o filtro de qualidade é o próprio formulário). Nome, e-mail e telefone vêm **preenchidos automaticamente** do perfil.

### Fluxo

```
Anúncio (formulário instantâneo) → lead envia
  → Meta chama POST /api/webhooks/leadgen (Page webhook do app "ConvertHair Leads")
  → backend busca os dados completos (Graph API + FB_LEADS_TOKEN): respostas + campanha/conjunto/anúncio/plataforma
  → salva no CRM (utm_source=formulario-instantaneo) e cria o card na raia "Novo" do Kanban
     com a Sofia PAUSADA (agentMode='sdr', aiPaused=true) — abordagem pessoal (SDR/closer liga)
```

**Rastreamento do anúncio:** campanha → `utm_campaign`, conjunto → `utm_term`, anúncio → `utm_content`, plataforma (instagram/facebook) → `utm_medium`; os IDs (`anuncio_id | conjunto_id | campanha_id`) ficam no início do `notes`. Se o lead já existia (mesmo telefone, outro canal), mantém a origem original e só preenche o que estava vazio. Se o Meta recusar os campos de anúncio, o backend repete só com os básicos (o lead não se perde). Leads de teste do Meta não trazem campanha/anúncio.

### Arquitetura (backend)

- `backend/src/instant-forms/instant-forms.controller.ts` — webhook (`GET` verify + `POST` receive) em `/api/webhooks/leadgen` (`@Public()`)
- `backend/src/instant-forms/instant-forms.service.ts` — busca `field_data`, faz matching por substring do nome da pergunta (nome: `full_name`/`nome`; telefone: `número`/`numero`/`phone`/`telefone` — **o 1º campo que casar vence**), salva o lead e grava a origem do anúncio
- `backend/src/instant-forms/instant-form-leads.controller.ts` — leitura pra tela: `GET /api/instant-form-leads` e `/stats`
- `Lead.formAnswers` (jsonb, `field_data` bruto). A coluna `form_mql_30` ficou no banco sem uso.
- `FacebookService.sendCrmLeadEvent()` existe mas **não é mais chamado** (evento de CRM genérico, `action_source: system_generated`).

### Tela no CRM

O lead também aparece no **Kanban** (raia Novo, IA pausada, **tag "Form" + borda azul** no card — `KanbanLeads.jsx`, condição `utmSource === 'formulario-instantaneo'`, também no modal do lead; constante `KANBAN_ENTRY` em `instant-forms.service.ts` — pra ligar a Sofia nesse funil, tirar o `aiPaused`). A tela `/instant-form-leads` (menu "Formulário Instantâneo") continua como relatório com as respostas completas — total, tabela com nome/telefone/status/campanha›anúncio/data e modal "Ver respostas". **Não atualiza sozinha** (recarregar). Não é Kanban de propósito.

### Setup no Meta (refeito em 2026-10-14)

- **App novo: "ConvertHair Leads" (ID `2843338079378067`)**, dono = portfólio "BM - afiliado" (o mesmo da Página). O app antigo CRM-CLAUDE (`985107870705224`) pertence a outro portfólio e **nunca recebeu leads reais** (Página não estava ligada a ele, app em modo desenvolvimento) — não usar.
- Permissões do app: `leads_retrieval`, `pages_manage_metadata`, `pages_show_list`, `pages_read_engagement`, `pages_manage_ads`, `business_management`. **App publicado** (sem isso só chegam leads de teste).
- Webhook: App Dashboard → Casos de uso → Webhooks → objeto **Page** → URL `https://converthaircrm-production.up.railway.app/api/webhooks/leadgen`, verify token `LEADGEN_WEBHOOK_VERIFY_TOKEN`, campo `leadgen` assinado.
- **Página ligada ao app:** `POST /{page_id}/subscribed_apps?subscribed_fields=leadgen` com token de Página (Página `Convert hair` = `1169787736220659`). Conferir com `GET /{page_id}/subscribed_apps` — se não listar o app, nenhum lead chega.
- Teste: developers.facebook.com/tools/lead-ads-testing → "Ver prévia do formulário" (envio real com dados preenchidos; o botão "Criar lead" gera dados fictícios, telefone "9", e vem como `is_organic`; só 1 lead por formulário, excluir antes de refazer). O status "Pending" da ferramenta é só atraso da tela — o que vale é o log `POST /api/webhooks/leadgen 201` + `[InstantForms] Lead … capturado` no Railway. Lead de teste apagado no Meta não pode mais ser buscado na Graph API ("does not exist"). Leads de teste no CRM: apagar à mão (banco).
- Gotchas do setup: (1) o app antigo estava em portfólio diferente da Página — "Conectar um ID do app" no BM falhou com erro genérico, por isso o app novo; (2) sem a Página ligada ao app (`subscribed_apps`) e o app publicado, o webhook só funciona com payload de teste do App Dashboard; (3) depois de um deploy do front, a aba do CRM aberta continua com a versão antiga — Cmd+Shift+R.
- `FB_LEADS_TOKEN`: token de usuário (~60 dias) com `leads_retrieval`, **expira 2026-12-13**. Renovar: Graph API Explorer → gerar token → depurador de token → "Estender token de acesso" (pede a senha do Facebook).

## 🧩 Quiz — template Clean, páginas pós-quiz e lead parcial (2026-10-15)

- Builder: Quizzes → editar → **Visual da página pública** (Clássico | Clean). Clean = fundo branco/dourado, passos numerados, etapas `type: 'contact'` com campos configuráveis (nome, telefone, e-mail, instagram, empresa, outro). Página: `ConvertHairPage/src/pages/CleanQuiz.tsx` (Clássico continua em `Quiz.tsx`).
- **Lead parcial:** ao passar da etapa com telefone a página chama `POST /api/quiz/:slug/lead` (`@Public`, `QuizService.captureLead`) → cria/atualiza o lead (mesmo telefone) na raia Novo, IA pausada, `utm_source='quiz'`, tag `quiz_contato` (card com tag "Quiz" + borda dourada no Kanban). O submit final atualiza o mesmo lead. Não manda evento pro Meta (eventos só no submit).
- **Página do vídeo (mini VSL)** `/q/:slug/obrigado` (`QuizThankYou.tsx`, visual escuro): `quiz.thankYouPage` — liga/desliga no builder; desligada = vai direto pro `whatsappUrl` (hoje Calendly). Vídeo por upload (URL assinada R2, `POST /quiz/video-upload-url`) ou link YouTube/Vimeo/Panda; "ao terminar o vídeo, redireciona" só com arquivo.
- **Oferta low ticket** `/q/:slug/oferta` (`QuizLowTicket.tsx`, RASCUNHO até o desenho final): `quiz.lowTicketPage` + checkbox "↪ Oferta" por opção (`goesToLowTicket`). Desligada = o quiz segue normal. Botão → `checkoutUrl` (Greenn).
- Quiz `trafego-pago`: pixel Convert hair, MQL `mql-form-trafego` (perguntas 2/3/4), as duas páginas **desligadas** com rascunho, opção "Infelizmente não é o meu momento" já marcada pra oferta.
- **Link orgânico** (2026-12-04): checkbox no builder "Link orgânico: não enviar nenhum evento para o Meta" (`quizzes.meta_events_disabled`). ⚠️ Pixel vazio **não** desliga nada — cai no pixel global (`FB_PIXEL_ID`); só essa opção bloqueia (`quizPixelOverride()` → `{ disabled: true }`, respeitado no `FacebookService.sendEvent`, inclusive Lead do grupo e Purchase do "Converter Agora"). Dispensa o token CAPI. Leads ganham a tag `organico` (selo verde 🌱 Orgânico no Kanban). Hoje: `trafego-pago-copia-2` (link da bio), **fora do Efraim** de propósito — o sócio responde esses leads à mão.

## 🤝 Efraim — agente do funil do quiz (2026-11-02)

Agente separado da Sofia, pra quem termina o quiz (hoje `trafego-pago`). **Fala primeiro**, se apresenta **como o Fagner** e só quer deixar marcada a reunião de apresentação. Sai pelo **mesmo número da Sofia** (`SDR_UAZAPI_TOKEN`).

- **Configurações → Efraim**: liga/desliga (padrão **desligado**), quais quizzes, prompt editável (`settings.efraim_prompt`) e simulador que começa pela abertura. Formato JSON fica no código (`efraim-quiz.prompt.ts`), modelo = o mesmo da Sofia.
- **Fluxo:** a pessoa passa da etapa do telefone (`captureLead`) ou manda o submit → `QuizService.scheduleEfraimOpening` marca `leads.efraim_opening_at` (+3 min). **Deixar o contato já basta**: quem abandona o quiz no meio também entra (decisão do sócio em 2026-11-02); a 2ª chamada não remarca, então ninguém recebe duas aberturas → cron de 1 em 1 min (`EfraimQuizService.sendDueOpenings`, só 8h–21h BRT, reserva atômica por `efraim_opening_sent_at`) gera a abertura em 3 bolhas: (1) saudação calculada no código, (2) apresentação + faturamento do quiz, (3) dia + turno **afirmando** (sem hora — a pessoa escolhe o turno e aí ele diz as horas) ou confirmação se `meeting_at` já existe. Cada bolha é uma mensagem no WhatsApp: a 1ª sai só com o tempo de "digitando", as seguintes com **5s** de intervalo (`BUBBLE_GAP_MS`). Fecha com `ai_agent='efraim'`, `ai_paused=false`.
- **Respostas (depois da abertura): no máximo 2 bolhas**, curtas, sem cumprimentar nem se apresentar de novo. Além da regra no prompt, o contexto leva `openingSent: true` e o código corta pelo `trimReply()` — o modelo reenviou a abertura inteira quando o lead só respondeu "boa tarde" (2026-11-02), instrução no prompt sozinha não bastou.
- **Respostas:** `SdrController.processMessage` desvia pra `EfraimQuizService.handleReply` quando `ai_agent='efraim'`. Ignora resposta automática / IA de atendimento da loja (`botDoLead`). `agendado` → grava `meeting_at`, pausa a IA e avisa os números de "Aviso de Reunião Agendada". `humano` → pausa e avisa os números do SDR. `sem_interesse` → pausa, `temperature='frio'`, card pra **"Não qualificado"** (respeitando `kanban_stage_manual`) e avisa o SDR.
- **Follow-up** (`sendDueFollowups`, cron de 5 min, mesma janela 8h–21h, desligável em Configurações → Efraim): **2 toques** — 3h depois da última mensagem sem resposta (`EFRAIM_FOLLOWUP_HOURS`) e às 9h do dia seguinte (`EFRAIM_FOLLOWUP_2_HOUR`). Controlado por `leads.efraim_followup_at` (vence) + `efraim_followup_count`; **cada resposta do lead zera a contagem** (`handleReply`), reunião/sem interesse/humano cancelam. Depois do 2º toque a IA **segue ativa**, só para de puxar — decisão do sócio: sem notificação e sem mover o card. 1 bolha só, gerada pela IA com os horários **atualizados** da agenda, e textos diferentes pra quem nunca respondeu e pra quem conversou e parou. Se a última mensagem do lead era recusa, o follow-up não sai: desqualifica e pausa.
- **Não chama:** quem respondeu "Quero comprar cabelo" ou "não é o meu momento", quem já tem conversa, card fora de "Novo", abertura pendente há mais de 14h. Lead sem a resposta de faturamento (parou antes) recebe a abertura sem o gancho de número.
- **Horários oferecidos vêm da agenda interna** (`/agenda`, ver seção abaixo); sem horário livre ele não cita nenhum. Calendly não avisa o CRM (sem webhook).
- Follow-up da Sofia exclui `ai_agent='efraim'` — o Efraim tem o seu próprio (acima).
- Existe um `efraim/` antigo (live "funil com IA", rota `webhooks/uazapi`) — sem uso, não tem relação com este.

## 📅 Agenda interna (2026-11-02)

Substitui o Calendly como fonte dos horários: o sócio cadastra a disponibilidade no CRM e o Efraim oferece **só** o que está lá.

- **Tela:** `/agenda` → aba **"Minha disponibilidade"** (`frontend/src/components/AgendaAvailability.jsx`). A aba "Calendário" é a agenda de reuniões que já existia.
- **Tabelas** (criadas pelo `synchronize: true` — ⚠️ as entidades novas precisam entrar também na lista `entities` do `TypeOrmModule.forRootAsync` em `app.module.ts`, `forFeature` sozinho não cria a tabela):
  - `agenda_availability` — 1 linha por dia da semana, `hours` jsonb (`[10,11,14,15]`). Vazio = não atende nesse dia.
  - `agenda_blocks` — exceção por data (`date` varchar `YYYY-MM-DD`, não timestamp, pra não sofrer fuso); `hours` null = dia inteiro.
- **Settings:** `agenda_min_notice_hours` (padrão 3) e `agenda_max_days_ahead` (padrão 14).
- **`AgendaService`** (`backend/src/agenda/agenda.service.ts`): `availableDays()` expande a semana no horizonte, descontando antecedência mínima, bloqueios e **reuniões já marcadas** (`leads.meeting_at`, inclusive as que a SDR marcou à mão). `openingSlots()` = todas as horas livres dos 2 dias mais próximos, que `formatDayShiftHuman` vira "amanhã (terça, 03/11) de manhã ou à tarde, ou quarta (04/11) à tarde" (a abertura **não diz hora**: a pessoa escolhe o turno e só então ele lista as horas daquele turno); `agendaSummary()` = o resumo que vai pro prompt; `checkSlot()` valida um horário.
- **Rotas:** `GET/PUT /agenda/availability`, `GET/POST/DELETE /agenda/blocks`, `GET /agenda/slots` (prévia do que o Efraim vai oferecer).
- **Efraim:** `offeredSlots()` lê a agenda; **sem horário livre não cita dia nem hora** (pergunta dia e turno e passa pra equipe confirmar, `stage: humano`). O sorteio antigo foi removido em 2026-12-01 (ofereceu manhã com a agenda só à tarde). O contexto do lead ganhou a linha "AGENDA (únicos horários que existem)" e o prompt proíbe inventar horário — recusou o dia? ele pula pro próximo dia da agenda (não insiste em outra hora do mesmo dia); a agenda acabou? `stage: humano`.
- Reunião marcada fora da agenda (a pessoa já combinou na conversa) **não é cancelada**: entra no log e no aviso do closer com ⚠️.
- Helpers de data de Brasília ficam em `backend/src/common/brt.util.ts` (o Efraim importa de lá; a agenda não pode importar do Efraim, é ele que importa a agenda).
- **Não trata ainda:** dois leads em conversa ao mesmo tempo podem receber o mesmo horário (só reunião **já gravada** sai da agenda); não há duração configurável (slot = 1h cheia) nem lembrete antes da reunião.

## 📸 Enriquecimento do Instagram (2026-11-04)

Quando o lead tem Instagram, o CRM analisa o perfil e grava o resultado como nota **"Análise do Instagram"** no painel de notas do card (id fixo `ig-analysis`: reanalisar troca a nota, não empilha).

- **Quem dispara:** cron de 2 em 2 min (`EnrichmentService.enrichPending`) pega leads **criados nos últimos 3 dias** com Instagram ainda não analisado (ou que trocaram o @) — cobre quiz, Sofia, formulário. A Sofia também chama direto quando o lead informa o @. Lead mais antigo: botão **"Analisar Instagram"** no cabeçalho do painel de notas (`POST /leads/:id/enrich`, força reanálise).
- **Scrape Creators** (`enrichment/scrape-creators.client.ts`): perfil completo pelo @ → se o Instagram bloquear (500), tenta de novo e cai no **básico** (precisa do userId, que vem da busca) → **reels** do perfil (só os dela, o endpoint também traz collabs). Se não veio um @ válido: tenta o nome sem espaço/acento ou a parte antes do @ do e-mail ("Sheila Alongamentos" → `sheilaalongamentos`), e por último a **busca**, que só aceita resultado que bate com segurança — senão a nota lista os possíveis perfis pra conferir. Perfil achado por palpite/busca leva aviso "confira se é o certo". ~2 a 4 créditos por lead.
- **IA** (`AiAnalysisService.analyzeHairProfile`, modelo da Sofia): nicho, tipo de negócio, conteúdo, ponto forte, gargalo e **ganchos pra abordagem** — só do negócio, nunca vida pessoal/assunto sensível. Vai pra `leads.ai_insight` (a Sofia já lê `niche`/`selling_angle` no contexto) e a nota.
- **Controle** em `leads.enrichment_data` (`status` running/ok/private/not_found/error, `input` = o que a pessoa digitou, `attempts`): reserva atômica, então cron/Sofia/botão nunca rodam em dobro; erro tenta até 3x.
- **Não manda mensagem nenhuma** (o fluxo antigo via Apify mandava a "msg 1 do Efraim" do funil antigo — removido). Usar a análise na abordagem é o próximo passo, estilo da mensagem ainda a definir.

## 🤝 Social Selling (2026-11-21)

Abordagem por DM de quem **comentou** nos posts/anúncios da `converthair` e de quem **começou a seguir**. Tela `/social-selling` (menu Funil). Módulo `backend/src/social-selling/`.

- **Sinais → `social_leads`** (1 linha por @, com temperatura) + histórico em `social_signals`. Temperatura: seguiu = quente; comentário com intenção ("quero", "valor", "eu", "como funciona"…) = quente; comentário genérico = morno; emoji/1 palavra/spam "sigo de volta" = frio (`classifyComment`, regras sem IA); seguiu + comentou de verdade, ou respondeu a DM = muito quente.
- **Comentário:** vem do webhook que já existe (`handleCommentEvent` chama o gancho `onComment`). DM sai pela **resposta privada oficial** (`recipient.comment_id`, só até 7 dias). Não abre se a automação do post já respondeu, se a pessoa já é lead (`leads.instagram`) ou já conversa na inbox. No modo automático vai por job BullMQ (`social-selling` / `comment-dm`) na hora — sem atraso (API oficial); só espera se estiver fora da janela de horário.
- **Seguidor:** a extensão ConvertIQ acha os novos (lista-base no `chrome.storage`) e manda pro CRM (`POST /social-selling/ext/followers`, máx. 40 por varredura — mais que isso é tratado como leitura errada). Depois pede `GET /social-selling/ext/next-dm` (reserva 1 por vez, respeita modo/horário/limite diário) e devolve `POST ext/dm-result`. Rotas `ext/*` são `@Public` + `x-api-key` (mesma `PROSPECTING_API_KEY` da prospecção).
- **Modos por canal:** desligado (só registra) / aprovar (botão Aprovar na tela — **padrão**) / automático. Sem mensagem escrita, nada é enviado.
- **Respostas:** caem na DM Inbox. Comentário: a conversa já é criada no envio (comentário + DM gravados). Seguidor: a DM saiu pelo navegador, então quando ele responde `processMessagingEvent` chama `claimReply`, grava a boas-vindas como 1ª mensagem e a IA (prompt do catch-all) responde com esse contexto — mesmo com o catch-all desligado. `aiReplies=false` deixa a conversa pausada pro humano.
- Ganchos ficam como callbacks em `InstagramAutomationService.setSocialSellingHooks` (o social-selling depende do serviço do Instagram pra mandar DM; injeção nos dois sentidos seria circular).
- Status da extensão (última varredura/erro) em `settings.social_selling_ext_status`; config em `settings.social_selling_config`.

## 📸 Inbox do Instagram → Kanban (2026-12-04)

Na `/ig-inbox`, painel da direita (só aparece em tela ≥ xl): botão **"Mandar pro Kanban como lead"** → nome, WhatsApp (opcional) e nota → `POST /ig-auto/conversations/:id/lead` (`InstagramAutomationService.createLeadFromConversation`). Cria o card na raia **Novo** com a Sofia **pausada**, `utm_source='instagram-dm'`, tag `instagram_dm` (selo rosa 📸 Instagram no Kanban), @ no `instagram` (a análise automática do Instagram **não** roda pra esses leads — o cron pula `utm_source='instagram-dm'`; o botão "Analisar Instagram" do card continua) e a origem como nota.
- Sem WhatsApp o telefone fica provisório **`ig:<IGSID>`** (coluna obrigatória e única) — o Kanban esconde esse número. (O backend troca o provisório pelo real se receber o WhatsApp depois, mas a tela ainda não oferece isso: com o lead já criado ela só mostra "Já está no Kanban".)
- Não duplica: acha o lead pelo @ ou pelo telefone e só completa @/tag. `GET .../lead` diz se a conversa já está no Kanban.
- Não manda evento pro Meta nem mensagem pro lead.

## 📊 Tracking

- UTMs capturados na `ConvertHairPage` (click no botão)
- `fbclid`, `fbp`, `fbc` capturados e enviados via `keepalive: true`
- Fila FIFO no `TrackingService` — UTM consumido quando lead entra no grupo
- Sem `fbclid` → lead salvo com `utmSource: 'whatsapp-grupo'`

---

## ✅ Features Implementadas (2026-06-29)

**Kanban SDR com 9 raias:**
- ✅ Novo Lead → Atendimento → Não qualificado / Qualificado → raias do operador
- ✅ Socket.IO em tempo real (lead:created, lead:updated, lead:handoff)
- ✅ Drag & drop entre raias (operador move manualmente)
- ✅ Modal de conversa com histórico + switch pausar IA

**Sofia — Agente de Qualificação:**
- ✅ 5 perguntas obrigatórias antes de encaminhar
- ✅ Prompt customizável em Settings + chat simulador
- ✅ Seletor de modelo (GPT-5.4 Mini / GPT-4.1 Mini)
- ✅ Extração de Instagram durante conversa
- ✅ Desqualificação automática (stage=frio → IA desliga)
- ✅ Handoff com notificação WhatsApp ao operador

**Follow-up Automático:**
- ✅ Cron a cada 5 min
- ✅ Modos: texto fixo ou IA gera personalizado
- ✅ Tempo configurável + atalhos rápidos
- ✅ Respeita IA desativada (`aiPaused=true`)

**Frontend:**
- ✅ Login seguro (SHA-256 + sessionStorage)
- ✅ Settings preenche tela toda + responsivo
- ✅ Chat simulador com scroll interno
- ✅ `vercel.json` para SPA routing (F5 funciona)

---

## 🖥️ Monitorar logs do Railway (produção)

CLI já instalado e logado nessa máquina (`~/.railway/config.json` já vinculado ao projeto
`stellar-emotion` / serviço `convertHairCRM` — não precisa `railway login` nem `railway link`
de novo, só rodar de dentro da pasta `convertHairCRM`).

**Ver status do deploy:**
```bash
cd /Users/fagnerbatista/Documents/planningPsi/convertHairCRM && railway status
```

**Monitorar logs de aplicação (eventos SDR/CAPI + qualquer erro), sem duplicar histórico a cada reconexão:**
```bash
cd /Users/fagnerbatista/Documents/planningPsi/convertHairCRM && while true; do railway logs 2>&1; sleep 3; done | grep --line-buffered -E "\[SDR\]|LeadSubmitted|Purchase|\bMQL\b|evento.*Meta|qualificado|ERROR|Erro|Exception|Traceback" | awk '!seen[$0]++'
```

**Monitorar logs HTTP (confirma se o webhook `/webhooks/sdr` está chegando), sem duplicar:**
```bash
cd /Users/fagnerbatista/Documents/planningPsi/convertHairCRM && while true; do railway logs --http 2>&1; sleep 3; done | grep --line-buffered -E "webhooks/sdr" | awk '!seen[$0]++'
```

**Ver logs recentes sem ficar monitorando (janela de tempo fixa):**
```bash
cd /Users/fagnerbatista/Documents/planningPsi/convertHairCRM && railway logs --since 15m
```

⚠️ Os dois comandos de monitor ficam rodando indefinidamente (`while true`) — os processos morrem
quando a sessão do Claude Code/computador fecha. Precisa rodar de novo a cada nova sessão se quiser
acompanhar ao vivo.

---

## ⚠️ Pendências

- [ ] **Configurar `VITE_SDR_USER`/`VITE_SDR_PASSWORD_HASH` no Vercel do frontend do CRM** — código já pronto (ver seção "Login da SDR" acima), mas sem essas env vars a SDR não consegue logar em produção. Credenciais geradas nesta sessão: usuário `sdr`, hash em posse do sócio (repassar a senha à SDR por fora, não fica em texto no repositório).
- [ ] Configurar instância uazapi separada do SDR (`SDR_UAZAPI_TOKEN`, `SDR_UAZAPI_BASE_URL`)
- [ ] Preencher `SDR_OPERATOR_PHONE` (número do sócio para notificações)
- [ ] Definir prompt final da Sofia em Settings (baseado no padrão fornecido)
- [ ] Testar end-to-end: lead entra → fluxo completo → MQL
- [ ] Resolver bloqueio de IP da RapidAPI no Railway (ver memória `project_converthaircrm_rapidapi_ip_block`)
- [ ] **Renovar `FB_LEADS_TOKEN`** antes de **2026-12-13** (token de 60 dias) — sem isso o webhook do Formulário Instantâneo para de buscar os dados dos leads
- [ ] **Validar o tracking com o 1º lead real do anúncio**: conferir no Kanban/tela do formulário que campanha, conjunto e anúncio vieram preenchidos (só foi testado com lead de teste, que não traz esses campos). Se vier vazio, olhar o log `Campos de anúncio indisponíveis` no Railway
- [ ] Teste de otimização da campanha direto pra Sofia (CTWA): duplicar o conjunto com meta "Maximizar leads por mensagens" (usa `LeadSubmitted`, dataset "Convert hair" `1749062199421538`) — iniciado em 2026-10-14, não mexer por 5–7 dias e depois comparar no CRM por conjunto (custo por lead, qualificados, agendados)
- [ ] Definir a abordagem humana pós-captura do Formulário Instantâneo (WhatsApp exige template aprovado pra iniciar conversa, já que quem preenche o formulário não manda mensagem primeiro) — só depois definir se vale virar Kanban
- [ ] Separar nos relatórios do Meta o `Purchase` simbólico do MQL (WhatsApp, value=1) da venda real (`Purchase` do botão "Converter Agora") — hoje só têm `event_id` diferentes (evita duplicata), mas aparecem juntos no Ads Manager. Ver opções A/B/C discutidas (Custom Conversion por valor, `content_name`, ou parar de mandar o simbólico). **Escolhida (2026-10-13, ainda não feita): B** — `custom_data.content_name` = `mql_whatsapp` no Purchase simbólico (`sendMqlEvent`) e `venda` no real (`sendPurchaseEvent`). Confirmar antes se o Gerenciador de Eventos aceita Conversão Personalizada sobre evento `business_messaging`; se não aceitar, alternativa é painel de ROAS real no CRM (gasto via API do Meta + vendas do banco). Não muda a otimização (ela segue no Purchase padrão, que soma MQL + venda)
- [ ] **Migração Redis+BullMQ do sdr-followup: trocar scan de 5 em 5 min por job por lead (Opção A do plano)** — hoje (`QUEUE_ENGINE=bullmq`, ativado em 2026-08-22) o `SdrFollowupQueueService` só trocou quem aciona o scan (era `@Cron`, agora é `upsertJobScheduler` do BullMQ), mas o disparo continua sendo uma varredura completa a cada 5 min (`runFollowupScan()` em `sdr-followup.service.ts`), não orientado a evento. Ficou assim de propósito na migração (ver `sdr-followup-scan.processor.ts` e plano em `/Users/fagnerbatista/.claude/plans/spicy-humming-boole.md`, seção "Fase 3") por ser a área de maior risco do sistema (envia WhatsApp real, já causou duplicidade uma vez). Trocar para job por lead — agendado exatamente pro momento do próximo toque de cada lead, sem scan nenhum — elimina esse polling residual. Mexe em 5 pontos de mutação de estado (`sendFollowup`/`sendFollowupVideo`, reset em massa no `followup.controller.ts`, reset por resposta em `sdr.controller.ts`, `broadcastNow()`) — fazer isolado, com bastante teste antes de subir em produção.

---

**Última atualização:** 2026-10-14
