import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';

export interface QuizOption {
  id: string;
  label: string;
  // true = escolher essa opção conta como MQL para o evento configurado na
  // pergunta (isMqlQuestion + mqlEventName). Independente por opção — a mesma
  // pergunta pode ter respostas que qualificam e outras que não.
  isMqlAnswer?: boolean;
  // Template Clean — o que acontece ao escolher esta opção:
  //  'continue' (padrão) segue o quiz; 'lowTicket' sai pra oferta low ticket
  //  (precisa lowTicketPage.enabled); 'end' encerra com a página de agradecimento
  //  (closePage). Em 'lowTicket' e 'end' a pessoa não deixa contato nem dispara evento.
  action?: 'continue' | 'lowTicket' | 'end';
  // Legado (antes do `action`): true = 'lowTicket'.
  goesToLowTicket?: boolean;
}

// Campo de uma etapa 'contact' (template Clean). `key` diz o que o campo
// captura — o submit usa pra preencher name/phone/email/instagram da
// submissão; 'custom' só entra nas respostas.
export type QuizContactFieldKey = 'name' | 'phone' | 'email' | 'instagram' | 'company' | 'custom';

export interface QuizContactField {
  id: string;
  key: QuizContactFieldKey;
  label?: string;
  placeholder?: string;
  required?: boolean;
}

export interface QuizQuestion {
  id: string;
  order: number;
  question: string;
  // Texto de apoio abaixo da pergunta (usado pelo template Clean).
  subtitle?: string;
  // "pergunta matadora" — quando true, cada opção marcada isMqlAnswer dispara
  // o evento mqlEventName ao ser escolhida.
  isMqlQuestion?: boolean;
  mqlEventName?: string;
  options: QuizOption[];
  // 'phone' = campo de texto livre pra capturar WhatsApp/telefone do lead, em
  // vez de opções de múltipla escolha. Ausente/'choice' = comportamento atual.
  // `options` continua presente (vazio) nesse caso só pra não quebrar o tipo.
  // 'contact' = etapa com 1+ campos de texto (nome, telefone, instagram...),
  // configuráveis em `fields` — só o template Clean renderiza esse tipo.
  type?: 'choice' | 'phone' | 'contact';
  fields?: QuizContactField[];
}

export interface QuizPresentation {
  badgeTitle?: string;
  badgeSubtitle?: string;
  badgeDateLine?: string;
  photoUrl?: string;
  // altura máxima da foto em px — null/undefined usa o padrão do layout (340).
  photoMaxHeight?: number | null;
  title?: string;
  titleHighlight?: string;
  // tamanho da fonte do título em px — null/undefined usa o padrão do layout.
  titleFontSize?: number | null;
  subtitleBox?: string;
  subtitleBoxFontSize?: number | null;
  // trecho dentro de subtitleBox pra deixar com peso mais forte (font-black,
  // 900) que o resto do texto (que já é font-bold, 700).
  subtitleBoxBold?: string;
  bodyText?: string;
  bodyTextFontSize?: number | null;
  // trecho dentro de bodyText pra deixar com peso mais forte (font-black,
  // 900) que o resto do texto (que é normal, sem peso extra).
  bodyTextBold?: string;
  buttonLabel?: string;
  // Template Clean: frase pequena no rodapé de cada etapa.
  footerNote?: string;
  // segundos até redirecionar direto pro grupo se a pessoa não clicar no
  // botão da apresentação. null/0 = sem auto-redirect.
  autoRedirectSeconds?: number | null;
}

export interface SalesPageDor {
  titulo: string;
  texto: string;
}

export interface SalesPageFornecedor {
  numero: number;
  diferencial: string;
  detalhe: string;
  imagem?: string;
  // Valor percebido individual (ex: "R$ 2.000") — usado na escada de valor
  // da seção de ancoragem (cada fornecedor riscado, somando até o preço
  // "de", antes de revelar o preço "por" real). Texto livre, não numérico,
  // pra permitir qualquer formatação; a soma ignora entradas que não
  // parseiam como número.
  valor?: string;
}

export interface SalesPageFaq {
  pergunta: string;
  resposta: string;
}

export interface SalesPageJornadaPasso {
  titulo: string;
  texto?: string;
}

// Conteúdo da página de venda pós-quiz (fora deste repo, ver
// ConvertHairPage/src/pages/Oferta5Fornecedores.tsx) — existe pra quizzes que
// vendem um produto (checkoutUrl preenchido) em vez de só direcionar pro
// grupo do WhatsApp. Layout/cores ficam fixos no código da página; só o
// CONTEÚDO abaixo é editável aqui no builder, no mesmo espírito de
// presentation/finalStep.
export interface SalesPage {
  headlineBadge?: string;
  headlineTitle?: string;
  headlineHighlight?: string;
  headlineSubtitle?: string;
  dores?: SalesPageDor[];
  ofertaBadge?: string;
  ofertaTitle?: string;
  ofertaSubtitle?: string;
  criterios?: string[];
  fornecedores?: SalesPageFornecedor[];
  valorAncoragemTexto?: string;
  precoDe?: string;
  precoPor?: string;
  valorRodape?: string;
  valorRodapeTitulo?: string;
  depoimentoTexto?: string;
  depoimentoAutor?: string;
  garantiaTitulo?: string;
  garantiaTexto?: string;
  // Linha do tempo pós-compra ("você garante sua vaga" -> ... -> promessa
  // final) — quando preenchida, substitui o card simples de
  // garantiaTitulo/garantiaTexto na página pública pelo passo a passo visual.
  // O último item da lista é sempre tratado como o "destino" (destaque
  // visual diferente dos demais).
  jornada?: SalesPageJornadaPasso[];
  ctaTitulo?: string;
  ctaBotaoLabel?: string;
  faq?: SalesPageFaq[];
}

// Página pós-quiz com mini VSL (ConvertHairPage /q/:slug/obrigado). Desligada
// = ao terminar o quiz vai direto pro whatsappUrl (comportamento padrão).
export interface QuizThankYouPage {
  enabled?: boolean;
  badge?: string;
  title?: string;
  titleHighlight?: string;
  subtitle?: string;
  // MP4 enviado pelo builder (R2) — tem prioridade sobre o link.
  videoUrl?: string;
  // Link de YouTube/Vimeo/Panda (embed) — usado quando não há upload.
  videoEmbedUrl?: string;
  buttonLabel?: string;
  // Destino do botão; vazio = whatsappUrl do quiz (hoje o Calendly).
  buttonUrl?: string;
  footerText?: string;
  // Só funciona com vídeo enviado (MP4): ao terminar, redireciona sozinho.
  autoRedirectOnEnd?: boolean;
}

// Página de oferta low ticket pra quem marca uma opção goesToLowTicket
// (ConvertHairPage /q/:slug/oferta). Botão de compra → checkout da Greenn.
export interface QuizLowTicketPage {
  enabled?: boolean;
  badge?: string;
  title?: string;
  titleHighlight?: string;
  subtitle?: string;
  bullets?: string[];
  priceFrom?: string;
  priceTo?: string;
  priceNote?: string;
  buttonLabel?: string;
  checkoutUrl?: string;
  guarantee?: string;
}

// Página de agradecimento de quem escolhe uma opção com action 'end'
// (ConvertHairPage /q/:slug/agradecimento). Sempre disponível — só aparece pra
// quem marcar uma opção que encerra.
export interface QuizClosePage {
  badge?: string;
  title?: string;
  titleHighlight?: string;
  message?: string;
  buttonLabel?: string;
  buttonUrl?: string;
}

export interface QuizFinalStep {
  title?: string;
  titleHighlight?: string;
  progressLabel?: string;
  bodyText?: string;
  buttonLabel?: string;
  // segundos que a barra "Falta pouco!" leva animando até 100% na página
  // pública — o auto-redirect pro whatsappUrl dispara junto (ver Quiz.tsx no
  // repo da ConvertHairPage). O botão da tela final também redireciona a
  // qualquer momento, adiantando o auto-redirect.
  autoRedirectSeconds?: number | null;
}

// Quiz de captação (apresentação → até 6 perguntas de múltipla escolha, 1
// resposta por pergunta → tela final com botão pro grupo). Cada pergunta pode
// ser marcada como "MQL" com um nome de evento próprio (ex: MQL-workshop-1),
// disparado ao Meta via FacebookService.sendCustomEvent no momento da resposta
// (não espera o lead entrar no grupo) — é o que permite otimizar a campanha
// pelo evento de qualificação.
@Entity('quizzes')
export class Quiz {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'name', type: 'varchar' })
  name: string;

  @Column({ name: 'slug', type: 'varchar', unique: true })
  slug: string;

  @Column({ name: 'active', type: 'boolean', default: true })
  active: boolean;

  @Column({ name: 'whatsapp_url', type: 'varchar', nullable: true })
  whatsappUrl?: string | null;

  // Link de pagamento externo (Kiwify/Hotmart/Stripe Payment Link etc) — usado
  // pela página final de venda (fora deste repo) como destino do botão de
  // compra, quando esse quiz vende um produto em vez de só direcionar pro
  // grupo do WhatsApp. Null/vazio = quiz sem oferta de checkout.
  @Column({ name: 'checkout_url', type: 'varchar', nullable: true })
  checkoutUrl?: string | null;

  // Pixel/CAPI dedicados dessa campanha — null/vazio usa o par global
  // (FB_PIXEL_ID/FB_ACCESS_TOKEN) usado pelo resto do CRM (Lead/MQL do
  // WhatsApp etc). Existe pra campanhas que precisam de um pixel próprio,
  // sem misturar sinal com o pixel principal.
  @Column({ name: 'fb_pixel_id', type: 'varchar', nullable: true })
  fbPixelId?: string | null;

  @Column({ name: 'fb_access_token', type: 'varchar', nullable: true })
  fbAccessToken?: string | null;

  // Link orgânico (bio/stories do Instagram): não manda NENHUM evento pro Meta
  // (nem o pixel padrão do CRM) e marca os leads com a tag "organico".
  // Pixel vazio NÃO desliga nada — sem pixel próprio cai no pixel global.
  @Column({ name: 'meta_events_disabled', type: 'boolean', default: false })
  metaEventsDisabled: boolean;

  // Visual da página pública: null/'classic' = layout original (fundo preto,
  // apresentação + perguntas + tela final); 'clean' = fundo branco, cabeçalho
  // fixo com passos numerados, etapas de contato com campos e redirect direto
  // pro whatsappUrl ao terminar (ver ConvertHairPage/src/pages/CleanQuiz.tsx).
  @Column({ name: 'template', type: 'varchar', nullable: true })
  template?: 'classic' | 'clean' | null;

  @Column({ name: 'presentation', type: 'jsonb' })
  presentation: QuizPresentation;

  // Variações do título/subtítulo da 1ª tela, escolhidas pelo link (?v=chave) —
  // permite casar a página com a promessa de cada criativo. Só troca título,
  // destaque e subtítulo; o resto da página é igual. Sem ?v= (ou chave
  // desconhecida) vale o título de `presentation`.
  @Column({ name: 'title_variants', type: 'jsonb', nullable: true })
  titleVariants?: { key: string; title: string; titleHighlight?: string; subtitleBox?: string }[] | null;

  @Column({ name: 'questions', type: 'jsonb', default: '[]' })
  questions: QuizQuestion[];

  @Column({ name: 'final_step', type: 'jsonb' })
  finalStep: QuizFinalStep;

  @Column({ name: 'thank_you_page', type: 'jsonb', nullable: true })
  thankYouPage?: QuizThankYouPage | null;

  @Column({ name: 'low_ticket_page', type: 'jsonb', nullable: true })
  lowTicketPage?: QuizLowTicketPage | null;

  @Column({ name: 'close_page', type: 'jsonb', nullable: true })
  closePage?: QuizClosePage | null;

  @Column({ name: 'sales_page', type: 'jsonb', nullable: true })
  salesPage?: SalesPage | null;

  // Mensagem individual (privada) enviada ao lead quando ele entra no grupo do
  // WhatsApp vindo deste quiz — em vez da abertura padrão do Efraim/Sofia, que
  // é pulada pra leads de quiz (ver GroupJoinService, cameFromQuiz). Suporta
  // placeholders {nome} e {resposta_1}..{resposta_6} (respostas do quiz, na
  // ordem em que a pessoa respondeu — ver Lead.quizResponses). Null/vazio =
  // nenhuma mensagem individual é enviada (comportamento atual).
  //
  // Serve de mensagem PADRÃO — usada quando nenhuma regra de
  // welcomeMessageVariants bate com a resposta do lead.
  @Column({ name: 'welcome_message_template', type: 'text', nullable: true })
  welcomeMessageTemplate?: string | null;

  // Mensagens condicionais por resposta — permite personalizar a mensagem de
  // boas-vindas de acordo com o que o lead respondeu numa pergunta específica
  // (ex: quem respondeu "Acima de 50" na pergunta de volume de mensagens/dia
  // recebe uma mensagem diferente de quem respondeu "5 - 10"). Avaliadas na
  // ordem da lista — a primeira regra cujo questionIndex/optionLabel bate com
  // lead.quizResponses vence; nenhuma bate → cai no welcomeMessageTemplate.
  @Column({ name: 'welcome_message_variants', type: 'jsonb', nullable: true })
  welcomeMessageVariants?: { questionIndex: number; optionLabel: string; template: string }[] | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
