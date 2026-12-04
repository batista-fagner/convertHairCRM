import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import { createHash } from 'crypto';
import { Lead } from '../common/entities/lead.entity';

/** Pixel/token próprios de uma campanha; `disabled` = não manda o evento (link orgânico). */
export type PixelOverride = { pixelId?: string; accessToken?: string; disabled?: boolean };

@Injectable()
export class FacebookService {
  private readonly logger = new Logger(FacebookService.name);

  constructor(private config: ConfigService) {}

  private sha256(value: string): string {
    return createHash('sha256').update(value.trim().toLowerCase()).digest('hex');
  }

  // Telefone no formato que o Meta espera antes do hash: só dígitos, com DDI.
  // Os leads já são salvos com 55 na frente (CTWA/quiz) — antes o código somava
  // outro 55 e mandava "5555…", e o Meta nunca casava o telefone.
  private normalizePhone(phone: string): string | null {
    const digits = (phone || '').replace(/\D/g, '');
    if (digits.length < 10) return null;
    if (digits.startsWith('55') && digits.length >= 12) return digits;
    return digits.length <= 11 ? `55${digits}` : digits;
  }

  // Formato do Meta: fb.1.<creationTime em MILISSEGUNDOS>.<fbclid>. Em segundos
  // (como estava até 2026-11-14) o Meta trata o fbc como malformado e pode
  // descartá-lo — o clique deixa de casar com o anúncio e o Lead não aparece
  // na campanha.
  private buildFbc(fbclid: string): string {
    return `fb.1.${Date.now()}.${fbclid}`;
  }

  /** Dados pessoais hasheados (em, ph, fn, ln, country) — o que mais pesa na qualidade de correspondência do pixel. */
  private buildContactMatch(contact: { email?: string; phone?: string; name?: string }): Record<string, string> {
    const out: Record<string, string> = {};
    if (contact.email?.includes('@')) out['em'] = this.sha256(contact.email);
    const phone = this.normalizePhone(contact.phone || '');
    if (phone) {
      out['ph'] = this.sha256(phone);
      if (phone.startsWith('55')) out['country'] = this.sha256('br');
    }
    // Nome genérico ("Lead 1234", placeholder) não é nome de verdade — não manda.
    const name = (contact.name || '').trim();
    if (name && !/^lead( \d+)?$/i.test(name) && !/^<test lead/i.test(name)) {
      const parts = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/\s+/);
      out['fn'] = this.sha256(parts[0]);
      if (parts.length > 1) out['ln'] = this.sha256(parts[parts.length - 1]);
    }
    return out;
  }

  private buildUserData(lead: Lead): Record<string, string> {
    return this.buildUserDataFromContact({
      email: lead.email,
      phone: lead.phone,
      name: lead.name,
      fbclid: lead.fbclid,
      fbc: lead.fbc,
      fbp: lead.fbp,
      ctwaClid: lead.ctwaClid,
      externalId: lead.id,
    });
  }

  /** Mesma montagem de user_data do buildUserData, mas a partir de campos soltos
   * — usada por fluxos que não têm (ou não precisam de) um Lead no banco, como
   * o webhook de venda da Greenn (comprador não passa necessariamente pelo
   * WhatsApp/CRM). */
  private buildUserDataFromContact(contact: {
    email?: string;
    phone?: string;
    name?: string;
    fbclid?: string;
    fbc?: string;
    fbp?: string;
    ctwaClid?: string;
    externalId?: string;
  }): Record<string, string> {
    const userData: Record<string, string> = { ...this.buildContactMatch(contact) };
    if (contact.fbc) userData['fbc'] = contact.fbc;
    else if (contact.fbclid) userData['fbc'] = this.buildFbc(contact.fbclid);
    if (contact.fbp) userData['fbp'] = contact.fbp;
    // ctwa_clid: atribuição de lead vindo de anúncio Click-to-WhatsApp. Vai em
    // texto puro (NÃO hasheado) no user_data, conforme o CAPI espera pra CTWA.
    // O Meta também exige page_id nesse caso (validado via teste direto na API
    // em 2026-07-11 — sem isso o evento de mensagens é rejeitado).
    if (contact.ctwaClid) {
      userData['ctwa_clid'] = contact.ctwaClid;
      const pageId = this.config.get('FB_PAGE_ID');
      if (pageId) userData['page_id'] = pageId;
    }
    if (contact.externalId) userData['external_id'] = contact.externalId;
    return userData;
  }

  private async sendEvent(
    eventName: string,
    userData: Record<string, string>,
    customData?: Record<string, any>,
    eventSourceUrl?: string,
    opts?: { ctwa?: boolean; eventId?: string; pixelId?: string; accessToken?: string; disabled?: boolean },
  ): Promise<void> {
    // Quiz marcado como link orgânico: nada vai pro Meta.
    if (opts?.disabled) {
      this.logger.log(`Evento "${eventName}" não enviado — link orgânico (eventos do Meta desligados)`);
      return;
    }
    // Override por chamada (ex: quiz com pixel próprio de campanha) — cai pro
    // par global (FB_PIXEL_ID/FB_ACCESS_TOKEN) se não for passado.
    const pixelId = opts?.pixelId || this.config.get('FB_PIXEL_ID');
    const accessToken = opts?.accessToken || this.config.get('FB_ACCESS_TOKEN');

    if (!pixelId || !accessToken) {
      this.logger.warn('FB_PIXEL_ID ou FB_ACCESS_TOKEN não configurados — evento não enviado');
      return;
    }

    // Leads de anúncio Click-to-WhatsApp exigem action_source=business_messaging
    // + messaging_channel=whatsapp pro Meta atribuir o evento ao clique no anúncio
    // (o ctwa_clid no user_data casa com o clique). Demais fluxos (LP/form) seguem
    // action_source=website.
    const isCtwa = Boolean(opts?.ctwa && userData['ctwa_clid']);

    const payload = {
      data: [
        {
          event_name: eventName,
          event_time: Math.floor(Date.now() / 1000),
          // event_id determinístico (lead.id + tipo de evento) — permite ao Meta
          // deduplicar reenvios do mesmo evento de negócio (ex.: duplo clique em
          // "Converter Agora", retry de rede) sem contar a mesma conversão 2x.
          ...(opts?.eventId ? { event_id: opts.eventId } : {}),
          action_source: isCtwa ? 'business_messaging' : 'website',
          ...(isCtwa ? { messaging_channel: 'whatsapp' } : {}),
          user_data: userData,
          // event_source_url é rejeitado pelo Meta em eventos business_messaging
          // (validado via teste direto na API em 2026-07-11 — erro 400 "Please
          // remove all invalid arguments... event_source_url"). Só envia no fluxo
          // de site (LP/form).
          ...(!isCtwa && eventSourceUrl ? { event_source_url: eventSourceUrl } : {}),
          ...(customData ? { custom_data: customData } : {}),
        },
      ],
    };

    try {
      await axios.post(
        `https://graph.facebook.com/v21.0/${pixelId}/events`,
        payload,
        { params: { access_token: accessToken } },
      );
      this.logger.log(`Evento "${eventName}" enviado ao Facebook`);
    } catch (err: any) {
      const metaError = err?.response?.data?.error?.error_user_msg || err?.response?.data?.error?.message;
      this.logger.error(`Erro ao enviar evento "${eventName}" ao Facebook: ${err.message}${metaError ? ` — ${metaError}` : ''}`);
    }
  }

  async getAdCreative(adId: string): Promise<any> {
    const accessToken = this.config.get('FB_ADS_TOKEN');
    const adAccountId = this.config.get('FB_AD_ACCOUNT_ID');
    if (!accessToken) throw new Error('FB_ADS_TOKEN não configurado');

    // Busca o anúncio com creative e asset_feed_spec para pegar hashes de imagem.
    // thumbnail_width/height(1080) pede o thumbnail em alta resolução — sem isso
    // o Meta devolve um recorte de 64x64 (fica borrado/pixelado ao exibir grande,
    // principalmente em anúncios de vídeo, onde é o único preview disponível
    // sem permissão de Página).
    const adResponse = await axios.get(`https://graph.facebook.com/v21.0/${adId}`, {
      params: {
        fields: 'name,creative.thumbnail_width(1080).thumbnail_height(1080){thumbnail_url,title,body,asset_feed_spec,video_id,object_type}',
        access_token: accessToken,
      },
    });

    const data = adResponse.data;
    const imageHash = data.creative?.asset_feed_spec?.images?.[0]?.hash;

    // Se tem hash e account ID, busca a imagem em alta resolução
    if (imageHash && adAccountId) {
      try {
        const imgResponse = await axios.get(`https://graph.facebook.com/v21.0/${adAccountId}/adimages`, {
          params: {
            hashes: JSON.stringify([imageHash]),
            fields: 'url,width,height',
            access_token: accessToken,
          },
        });
        const fullImage = imgResponse.data?.data?.[0];
        if (fullImage?.url) {
          data.creative.image_url = fullImage.url;
          data.creative.image_width = fullImage.width;
          data.creative.image_height = fullImage.height;
        }
      } catch {
        // fallback para thumbnail se falhar
      }
    }

    // Anúncio de vídeo: busca o arquivo completo (com áudio) via token de Página
    // — o vídeo pertence à Página, não à conta de anúncio, e precisa de
    // pages_read_engagement (FB_ADS_TOKEN sozinho não acessa o "source" do vídeo).
    // A URL retornada expira (assinada pelo Meta), por isso não é cacheada —
    // buscada sob demanda toda vez que o modal "Ver criativo" abre.
    if (data.creative?.object_type === 'VIDEO' && data.creative?.video_id) {
      try {
        const pageToken = await this.getPageAccessToken(accessToken);
        if (pageToken) {
          const videoResponse = await axios.get(`https://graph.facebook.com/v21.0/${data.creative.video_id}`, {
            params: { fields: 'source,length', access_token: pageToken },
          });
          data.creative.video_url = videoResponse.data.source;
          data.creative.video_length = videoResponse.data.length;
        }
      } catch (err: any) {
        this.logger.warn(`Erro ao buscar vídeo completo do anúncio ${adId}: ${err.message}`);
      }
    }

    return data;
  }

  /** Gasto (spend) de um anúncio na Marketing API, usado pra calcular custo por lead qualificado. */
  async getAdSpend(adId: string, range?: { since: string; until: string }): Promise<number> {
    const accessToken = this.config.get('FB_ADS_TOKEN');
    if (!accessToken) return 0;
    try {
      const params: Record<string, string> = { fields: 'spend', access_token: accessToken };
      if (range) {
        params.time_range = JSON.stringify(range);
      } else {
        params.date_preset = 'maximum';
      }
      const response = await axios.get(`https://graph.facebook.com/v21.0/${adId}/insights`, { params });
      const spend = response.data?.data?.[0]?.spend;
      return spend ? parseFloat(spend) : 0;
    } catch (err: any) {
      this.logger.warn(`Erro ao buscar gasto do anúncio ${adId}: ${err.message}`);
      return 0;
    }
  }

  /**
   * Gasto por campanha direto da Marketing API (nível conta), independente de a campanha
   * ter gerado leads no banco ou não — usado na tela de Analytics pra bater com o Ads Manager.
   */
  async getCampaignSpend(range?: { since: string; until: string }): Promise<{ campaignId: string; campaignName: string; spend: number }[]> {
    const accessToken = this.config.get('FB_ADS_TOKEN');
    const adAccountId = this.config.get('FB_AD_ACCOUNT_ID');
    if (!accessToken || !adAccountId) return [];

    try {
      const params: Record<string, string | number> = {
        level: 'campaign',
        fields: 'campaign_id,campaign_name,spend',
        limit: 500,
        access_token: accessToken,
      };
      if (range) {
        params.time_range = JSON.stringify(range);
      } else {
        params.date_preset = 'maximum';
      }
      const response = await axios.get(`https://graph.facebook.com/v21.0/${adAccountId}/insights`, { params });
      return (response.data?.data || []).map((row: any) => ({
        campaignId: row.campaign_id,
        campaignName: row.campaign_name,
        spend: row.spend ? parseFloat(row.spend) : 0,
      }));
    } catch (err: any) {
      this.logger.warn(`Erro ao buscar gasto por campanha: ${err.message}`);
      return [];
    }
  }

  /** Resolve o access token da Página (FB_PAGE_ID) a partir de um token de usuário/sistema. */
  private async getPageAccessToken(userToken: string): Promise<string | null> {
    const pageId = this.config.get('FB_PAGE_ID');
    if (!pageId) return null;
    const response = await axios.get('https://graph.facebook.com/v21.0/me/accounts', {
      params: { access_token: userToken },
    });
    const page = (response.data?.data || []).find((p: any) => p.id === pageId);
    return page?.access_token ?? null;
  }

  /**
   * Busca nome real de anúncio/conjunto/campanha via Marketing API, a partir do
   * Ad ID (source_id do referral CTWA). Usado só pra atribuição de leads vindos
   * de WhatsApp — não mexe no fluxo de LP/site, que já resolve isso via UTM da URL.
   */
  async getAdDetails(adId: string): Promise<{ adName: string; adsetName: string; adsetId: string; campaignName: string } | null> {
    const accessToken = this.config.get('FB_ADS_TOKEN');
    if (!accessToken) return null;

    try {
      const response = await axios.get(`https://graph.facebook.com/v21.0/${adId}`, {
        params: {
          fields: 'name,adset{name,id},campaign{name}',
          access_token: accessToken,
        },
      });
      const data = response.data;
      return {
        adName: data.name,
        adsetName: data.adset?.name,
        adsetId: data.adset?.id,
        campaignName: data.campaign?.name,
      };
    } catch (err: any) {
      this.logger.warn(`Erro ao buscar detalhes do anúncio ${adId}: ${err.message}`);
      return null;
    }
  }

  async sendLeadEvent(
    lead: Lead,
    extra?: { fbp?: string; fbc?: string; userAgent?: string; clientIp?: string },
    pixelOverride?: PixelOverride,
  ): Promise<void> {
    const userData = this.buildUserData(lead);
    if (extra?.fbp) userData['fbp'] = extra.fbp;
    // Prefere o _fbc cookie do browser (timestamp correto do clique) sobre o construído no backend
    if (extra?.fbc) userData['fbc'] = extra.fbc;
    if (extra?.clientIp) userData['client_ip_address'] = extra.clientIp;
    if (extra?.userAgent) userData['client_user_agent'] = extra.userAgent;
    const ctwa = Boolean(lead.ctwaClid);
    // WhatsApp CTWA (business_messaging) só aceita "LeadSubmitted"/"Purchase" como
    // nome de evento — "Lead" customizado só é aceito no fluxo de site (LP/form).
    const eventName = ctwa ? 'LeadSubmitted' : 'Lead';
    await this.sendEvent(eventName, userData, undefined, lead.ctwaSourceUrl, {
      ctwa,
      eventId: `lead-${lead.id}`,
      pixelId: pixelOverride?.pixelId,
      accessToken: pixelOverride?.accessToken,
      disabled: pixelOverride?.disabled,
    });
  }

  // pixelOverride: pixel/token dedicados de campanha (ex: lead veio de um quiz com pixel
  // próprio) — sem isso, a conversão real cairia no par global e o algoritmo daquela
  // campanha nunca aprenderia com a venda de verdade. Quem resolve o override é o
  // chamador (LeadsController, olhando lead.quizSlug), pra não criar dependência
  // circular entre FacebookModule e QuizModule.
  async sendPurchaseEvent(
    lead: Lead,
    value: number,
    pixelOverride?: PixelOverride,
  ): Promise<void> {
    const userData = this.buildUserData(lead);
    // Discriminador "purchase-" (não "mql-") pra não colidir com o Purchase
    // simbólico do sendMqlEvent (CTWA) — são 2 eventos de negócio distintos pro
    // mesmo lead, cada um com seu próprio event_id de dedup.
    await this.sendEvent('Purchase', userData, { value, currency: 'BRL' }, lead.ctwaSourceUrl, {
      ctwa: Boolean(lead.ctwaClid),
      eventId: `purchase-${lead.id}`,
      pixelId: pixelOverride?.pixelId,
      accessToken: pixelOverride?.accessToken,
      disabled: pixelOverride?.disabled,
    });
  }

  /**
   * Purchase real vindo de um checkout externo (Greenn/Kiwify/Hotmart), sem
   * Lead correspondente no banco — o comprador pode nunca ter passado pelo
   * WhatsApp/CRM. eventId determinístico (ex: id da venda na plataforma) evita
   * contar a mesma venda 2x se o provedor reenviar o webhook.
   */
  async sendExternalPurchaseEvent(
    contact: { email?: string; phone?: string; name?: string },
    value: number,
    eventId: string,
    eventSourceUrl?: string,
    pixelOverride?: PixelOverride,
  ): Promise<void> {
    await this.sendExternalEvent('Purchase', contact, { value, currency: 'BRL' }, eventId, eventSourceUrl, pixelOverride);
  }

  /**
   * Evento arbitrário (ex: InitiateCheckout) vindo de um contato externo sem
   * Lead no banco — mesma ideia do sendExternalPurchaseEvent, generalizada
   * pra outros nomes de evento (ex: carrinho abandonado na Greenn).
   */
  async sendExternalEvent(
    eventName: string,
    contact: { email?: string; phone?: string; name?: string },
    customData: Record<string, any> | undefined,
    eventId: string,
    eventSourceUrl?: string,
    pixelOverride?: PixelOverride,
  ): Promise<void> {
    const userData = this.buildUserDataFromContact(contact);
    await this.sendEvent(eventName, userData, customData, eventSourceUrl, {
      eventId,
      pixelId: pixelOverride?.pixelId,
      accessToken: pixelOverride?.accessToken,
      disabled: pixelOverride?.disabled,
    });
  }

  async sendMqlEvent(lead: Lead, extra?: { fbp?: string; fbc?: string; userAgent?: string; clientIp?: string }): Promise<void> {
    const userData = this.buildUserData(lead);
    if (extra?.fbp) userData['fbp'] = extra.fbp;
    if (extra?.fbc) userData['fbc'] = extra.fbc;
    if (extra?.clientIp) userData['client_ip_address'] = extra.clientIp;
    if (extra?.userAgent) userData['client_user_agent'] = extra.userAgent;
    // CTWA (anúncio direto pro WhatsApp) usa business_messaging + source_url do
    // anúncio; leads de LP/form seguem website + a URL da landing.
    const ctwa = Boolean(lead.ctwaClid);
    // WhatsApp CTWA não aceita evento customizado "MQL" (só LeadSubmitted/Purchase
    // são válidos pra business_messaging) — usa "Purchase" com valor simbólico
    // como sinal de lead qualificado nesse canal. Fluxo de site continua com "MQL".
    const eventName = ctwa ? 'Purchase' : 'MQL';
    const customData = ctwa ? { value: 1, currency: 'BRL' } : undefined;
    await this.sendEvent(eventName, userData, customData, lead.ctwaSourceUrl ?? 'https://leadscomia.vercel.app/', { ctwa, eventId: `mql-${lead.id}` });
  }

  /**
   * Evento genérico de site (action_source: website), sem depender de um Lead
   * já existente no banco — usado pelo QuizService pra disparar o evento MQL
   * (ou o de conclusão) no exato momento da resposta, antes da pessoa entrar
   * no grupo (e possivelmente antes dela existir como Lead). Match por
   * fbc/fbp/IP/user-agent e, quando a pessoa já deixou contato no quiz,
   * telefone/nome/e-mail hasheados.
   */
  async sendCustomEvent(
    eventName: string,
    data: {
      fbclid?: string; fbc?: string; fbp?: string; clientIp?: string; userAgent?: string; externalId?: string;
      // Contato deixado no quiz (etapa de dados) — hasheado antes de sair.
      phone?: string; email?: string; name?: string;
    },
    eventSourceUrl?: string,
    eventId?: string,
    // pixel/token próprios de campanha (ex: quiz com pixel dedicado) — cai pro
    // par global se não passado (ver sendEvent).
    pixelOverride?: PixelOverride,
    customData?: Record<string, any>,
  ): Promise<void> {
    const userData: Record<string, string> = this.buildContactMatch(data);
    if (data.fbc) userData['fbc'] = data.fbc;
    else if (data.fbclid) userData['fbc'] = this.buildFbc(data.fbclid);
    if (data.fbp) userData['fbp'] = data.fbp;
    if (data.clientIp) userData['client_ip_address'] = data.clientIp;
    if (data.userAgent) userData['client_user_agent'] = data.userAgent;
    if (data.externalId) userData['external_id'] = data.externalId;
    await this.sendEvent(eventName, userData, customData, eventSourceUrl, { eventId, ...pixelOverride });
  }

  /**
   * Evento de CRM (action_source: system_generated) — único jeito de mandar um
   * event_name LIVRE (ex: "MQL+30") pro Meta, ao contrário do CAPI normal, que
   * pra business_messaging só aceita Purchase/LeadSubmitted. Usado pro funil de
   * Formulário Instantâneo: o lead_id é o identificador que o próprio Meta gerou
   * pra esse lead (leadgen_id), não o nosso UUID interno.
   */
  async sendCrmLeadEvent(leadgenId: string, phone: string, eventName: string): Promise<void> {
    const pixelId = this.config.get('FB_PIXEL_ID');
    const accessToken = this.config.get('FB_ACCESS_TOKEN');
    if (!pixelId || !accessToken) {
      this.logger.warn('FB_PIXEL_ID ou FB_ACCESS_TOKEN não configurados — evento de CRM não enviado');
      return;
    }

    const payload = {
      data: [
        {
          event_source: 'crm',
          lead_event_source: 'ConvertHairCRM',
          event_name: eventName,
          event_time: Math.floor(Date.now() / 1000),
          action_source: 'system_generated',
          event_id: `crm-${eventName}-${leadgenId}`,
          user_data: {
            lead_id: leadgenId,
            ph: this.normalizePhone(phone) ? [this.sha256(this.normalizePhone(phone)!)] : undefined,
          },
        },
      ],
    };

    try {
      await axios.post(`https://graph.facebook.com/v21.0/${pixelId}/events`, payload, { params: { access_token: accessToken } });
      this.logger.log(`Evento de CRM "${eventName}" enviado ao Facebook (lead ${leadgenId})`);
    } catch (err: any) {
      const metaError = err?.response?.data?.error?.error_user_msg || err?.response?.data?.error?.message;
      this.logger.error(`Erro ao enviar evento de CRM "${eventName}" ao Facebook: ${err.message}${metaError ? ` — ${metaError}` : ''}`);
    }
  }
}
