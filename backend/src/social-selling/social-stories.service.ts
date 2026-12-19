import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { SocialStory, SocialStoryViewer } from './social-story.entity';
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

export interface StoryRequest {
  requestedAt?: string;
  startedAt?: string;
  finishedAt?: string;
  error?: string | null;
  captured?: number;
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
  ) {}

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
    const waiting = !!r.requestedAt && !r.finishedAt && age(r.requestedAt) < REQUEST_TTL_MS && age(r.startedAt) > RUN_TIMEOUT_MS;
    if (!force && !waiting) return { pending: false, myProfile };
    await this.setRequest({ requestedAt: r.requestedAt && !r.finishedAt ? r.requestedAt : new Date().toISOString(), startedAt: new Date().toISOString() });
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
    const leadRows: { username: string }[] = seen.size
      ? await this.crmLeads
          .createQueryBuilder('l')
          .select(`LOWER(REPLACE(TRIM(l.instagram), '@', ''))`, 'username')
          .where(`LOWER(REPLACE(TRIM(l.instagram), '@', '')) IN (:...names)`, { names: [...seen.keys()] })
          .getRawMany()
      : [];
    const isLead = new Set(leadRows.map((r) => r.username));

    return {
      request: await this.getRequest(),
      stories: stories.map((s) => ({
        id: s.id,
        takenAt: s.takenAt,
        viewCount: s.viewCount,
        capturedAt: s.capturedAt,
        viewers: viewers
          .filter((v) => v.storyId === s.id)
          .map((v) => ({ username: v.username, fullName: v.fullName, liked: v.liked, seen: seen.get(v.username)!, isLead: isLead.has(v.username) })),
      })),
    };
  }
}
