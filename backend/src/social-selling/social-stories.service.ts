import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import axios from 'axios';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, MoreThan, Not, Repository } from 'typeorm';
import { SocialStory, SocialStoryViewer, SocialStoryPerson, StoryAction } from './social-story.entity';
import { SocialLead } from './social-lead.entity';
import { IgTokenService } from '../ig-token/ig-token.service';
import { brt } from '../common/brt.util';
import { Lead } from '../common/entities/lead.entity';
import { SettingsService } from '../settings/settings.service';
import { SocialSellingService } from './social-selling.service';
import { normalizeUsername } from './social-selling.util';

const REQUEST_KEY = 'social_story_request';
/** A extensão pegou o pedido e não devolveu: depois disso pode tentar de novo. */
const RUN_TIMEOUT_MS = 10 * 60_000;
/** Pedido velho (Chrome fechado) não dispara sozinho horas depois. */
const REQUEST_TTL_MS = 2 * 3600_000;
const STORIES_SHOWN = 30;
const HOUR = 3600_000;
/** Story dura 24h: captura quando ele completa 22h. */
const CAPTURE_AGE_MS = 22 * HOUR;
/** Lido a partir desta idade já conta como a captura final (junta stories postados perto um do outro). */
const FINAL_FROM_MS = 21.5 * HOUR;
const STORY_LIFE_MS = 24 * HOUR;
/** Falhou a captura automática: espera isto antes de abrir a aba de novo. */
const AUTO_RETRY_MS = 30 * 60_000;
const ACTIONS: StoryAction['type'][] = ['curti', 'comentei', 'abordei'];

export interface StoryRequest {
  requestedAt?: string;
  startedAt?: string;
  finishedAt?: string;
  error?: string | null;
  captured?: number;
  /** Última vez que o agendamento abriu a aba sozinho. */
  autoAt?: string;
}

export interface IncomingStory {
  takenAt?: string;
  viewCount?: number;
  viewers?: { username?: string; fullName?: string; liked?: boolean }[];
}

/** "Quem viu meu story": o CRM pede, a extensão ConvertIQ lê a lista e devolve. Só lista, não manda nada. */
@Injectable()
export class SocialStoriesService {
  private readonly logger = new Logger(SocialStoriesService.name);

  constructor(
    @InjectRepository(SocialStory) private readonly stories: Repository<SocialStory>,
    @InjectRepository(SocialStoryViewer) private readonly viewers: Repository<SocialStoryViewer>,
    @InjectRepository(Lead) private readonly crmLeads: Repository<Lead>,
    private readonly settings: SettingsService,
    private readonly social: SocialSellingService,
    @InjectRepository(SocialStoryPerson) private readonly people: Repository<SocialStoryPerson>,
    @InjectRepository(SocialLead) private readonly socialLeads: Repository<SocialLead>,
    private readonly igToken: IgTokenService,
  ) {}

  /**
   * Botão "Postei story". A API oficial não diz quem viu, mas diz quais stories
   * estão no ar e desde quando: é o que agenda a captura.
   */
  async posted() {
    const token = this.igToken.current();
    if (!token) throw new BadRequestException('Instagram sem token configurado');
    let items: { timestamp: string }[] = [];
    try {
      const { data } = await axios.get('https://graph.instagram.com/v21.0/me/stories', {
        params: { fields: 'id,timestamp', access_token: token },
        timeout: 20_000,
      });
      items = data?.data || [];
    } catch (err: any) {
      const reason = err.response?.data?.error?.message || err.message;
      this.logger.warn(`[Stories] não consegui listar os stories na API: ${reason}`);
      throw new BadRequestException(`O Instagram não respondeu: ${reason}`);
    }
    let added = 0;
    for (const s of items) {
      const takenAt = new Date(s.timestamp);
      if (Number.isNaN(takenAt.getTime()) || (await this.stories.existsBy({ takenAt }))) continue;
      await this.stories.createQueryBuilder().insert().values({ takenAt, viewCount: 0, capturedAt: null }).orIgnore().execute();
      added++;
    }
    return { live: items.length, added };
  }

  /** Algum story no ar chegou na hora de capturar e ainda não tem a leitura final? */
  private async captureDue(): Promise<boolean> {
    const live = await this.stories.find({ where: { takenAt: MoreThan(new Date(Date.now() - STORY_LIFE_MS)) } });
    return live.some((s) => {
      const t = s.takenAt.getTime();
      return Date.now() - t >= CAPTURE_AGE_MS && (!s.capturedAt || s.capturedAt.getTime() - t < FINAL_FROM_MS);
    });
  }

  private async getRequest(): Promise<StoryRequest> {
    try {
      return JSON.parse((await this.settings.get(REQUEST_KEY)) || '{}');
    } catch {
      return {};
    }
  }

  private async setRequest(r: StoryRequest): Promise<StoryRequest> {
    await this.settings.set(REQUEST_KEY, JSON.stringify(r));
    return r;
  }

  requestCapture() {
    return this.setRequest({ requestedAt: new Date().toISOString() });
  }

  /** Chamado pela extensão a cada minuto. `force` = botão dentro da própria extensão. */
  async pending(force: boolean) {
    const { myProfile } = await this.social.getConfig();
    const r = await this.getRequest();
    const age = (iso?: string) => (iso ? Date.now() - new Date(iso).getTime() : Infinity);
    const busy = age(r.startedAt) <= RUN_TIMEOUT_MS && !r.finishedAt;
    const manual = !!r.requestedAt && !r.finishedAt && age(r.requestedAt) < REQUEST_TTL_MS && age(r.startedAt) > RUN_TIMEOUT_MS;
    const auto = !manual && !busy && age(r.autoAt) > AUTO_RETRY_MS && (await this.captureDue());
    if (!force && !manual && !auto) return { pending: false, myProfile };
    const now = new Date().toISOString();
    await this.setRequest({
      requestedAt: r.requestedAt && !r.finishedAt ? r.requestedAt : now,
      startedAt: now,
      autoAt: auto ? now : r.autoAt,
    });
    return { pending: true, myProfile };
  }

  async register(body: { stories?: IncomingStory[]; error?: string }) {
    let captured = 0;
    for (const s of (body.stories || []).slice(0, 100)) {
      const takenAt = new Date(s.takenAt || '');
      if (Number.isNaN(takenAt.getTime())) continue;
      const rows = (s.viewers || [])
        .map((v) => ({ username: normalizeUsername(v.username), fullName: String(v.fullName || '').slice(0, 200) || null, liked: !!v.liked }))
        .filter((v) => v.username);
      await this.stories.upsert({ takenAt, viewCount: Math.max(Number(s.viewCount) || 0, rows.length), capturedAt: new Date() }, ['takenAt']);
      const story = await this.stories.findOneByOrFail({ takenAt });
      for (let i = 0; i < rows.length; i += 500) {
        await this.viewers.upsert(rows.slice(i, i + 500).map((v) => ({ ...v, storyId: story.id })), ['storyId', 'username']);
      }
      captured++;
    }
    const r = await this.getRequest();
    await this.setRequest({ ...r, finishedAt: new Date().toISOString(), captured, error: body.error ? String(body.error).slice(0, 300) : null });
    this.logger.log(`[Stories] ${captured} story(ies) capturado(s)${body.error ? ` — ${body.error}` : ''}`);
    return { captured };
  }

  async list() {
    const stories = await this.stories.find({ order: { takenAt: 'DESC' }, take: STORIES_SHOWN });
    const viewers = stories.length
      ? await this.viewers.find({ where: { storyId: In(stories.map((s) => s.id)) }, order: { createdAt: 'ASC' } })
      : [];

    // Quantos stories cada @ viu e quem já é lead no CRM
    const seen = new Map<string, number>();
    for (const v of viewers) seen.set(v.username, (seen.get(v.username) || 0) + 1);
    const isLead = await this.crmUsernames([...seen.keys()]);

    return {
      request: await this.getRequest(),
      stories: stories.map((s) => ({
        id: s.id,
        scheduledFor: s.capturedAt && s.capturedAt.getTime() - s.takenAt.getTime() >= FINAL_FROM_MS ? null
          : Date.now() - s.takenAt.getTime() < STORY_LIFE_MS ? new Date(s.takenAt.getTime() + CAPTURE_AGE_MS) : null,
        takenAt: s.takenAt,
        viewCount: s.viewCount,
        capturedAt: s.capturedAt,
        viewers: viewers
          .filter((v) => v.storyId === s.id)
          .map((v) => ({ username: v.username, fullName: v.fullName, liked: v.liked, seen: seen.get(v.username)!, isLead: isLead.has(v.username) })),
      })),
    };
  }

  /** Uma linha por pessoa: o quanto acompanha e o que já foi feito com ela. */
  async peopleList() {
    const captured = await this.stories.find({ where: { capturedAt: Not(IsNull()) } });
    const takenAt = new Map(captured.map((s) => [s.id, s.takenAt]));
    const viewers = await this.viewers.find();
    const acc = new Map<string, { fullName: string | null; stories: number; days: Set<string>; likes: number; firstSeen: Date; lastSeen: Date }>();
    for (const v of viewers) {
      const at = takenAt.get(v.storyId);
      if (!at) continue;
      const p = acc.get(v.username) || { fullName: null, stories: 0, days: new Set<string>(), likes: 0, firstSeen: at, lastSeen: at };
      p.fullName = v.fullName || p.fullName;
      p.stories++;
      p.days.add(brt(at).ymd);
      if (v.liked) p.likes++;
      if (at < p.firstSeen) p.firstSeen = at;
      if (at > p.lastSeen) p.lastSeen = at;
      acc.set(v.username, p);
    }
    const names = [...acc.keys()];
    const marks = new Map((names.length ? await this.people.findBy({ username: In(names) }) : []).map((p) => [p.username, p]));
    const social = new Map((names.length ? await this.socialLeads.findBy({ username: In(names) }) : []).map((l) => [l.username, l]));
    const isLead = await this.crmUsernames(names);

    return {
      totalStories: captured.length,
      people: names.map((username) => {
        const p = acc.get(username)!;
        return {
          username,
          fullName: p.fullName,
          stories: p.stories,
          days: p.days.size,
          likes: p.likes,
          firstSeen: p.firstSeen,
          lastSeen: p.lastSeen,
          isLead: isLead.has(username),
          followed: !!social.get(username)?.followedAt,
          comments: social.get(username)?.commentCount || 0,
          ignored: !!marks.get(username)?.ignored,
          actions: marks.get(username)?.actions || [],
        };
      }),
    };
  }

  async mark(username: string, type: string) {
    const name = normalizeUsername(username);
    if (!name) throw new BadRequestException('@ inválido');
    const p = (await this.people.findOneBy({ username: name })) || this.people.create({ username: name, ignored: false, actions: [] });
    if ((ACTIONS as string[]).includes(type)) p.actions = [...p.actions, { type: type as StoryAction['type'], at: new Date().toISOString() }];
    else if (type === 'desfazer') p.actions = p.actions.slice(0, -1);
    else if (type === 'ignorar') p.ignored = true;
    else if (type === 'restaurar') p.ignored = false;
    else throw new BadRequestException('Ação inválida');
    await this.people.save(p);
    return { username: name, ignored: p.ignored, actions: p.actions };
  }

  private async crmUsernames(names: string[]): Promise<Set<string>> {
    if (!names.length) return new Set();
    const rows: { username: string }[] = await this.crmLeads
      .createQueryBuilder('l')
      .select(`LOWER(REPLACE(TRIM(l.instagram), '@', ''))`, 'username')
      .where(`LOWER(REPLACE(TRIM(l.instagram), '@', '')) IN (:...names)`, { names })
      .getRawMany();
    return new Set(rows.map((r) => r.username));
  }
}
