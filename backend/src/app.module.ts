import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ScheduleModule } from '@nestjs/schedule';
import { Lead } from './common/entities/lead.entity';
import { KanbanCustomStage } from './common/entities/kanban-custom-stage.entity';
import { AgendaAvailability } from './common/entities/agenda-availability.entity';
import { AgendaBlock } from './common/entities/agenda-block.entity';
import { Campaign } from './common/entities/campaign.entity';
import { Form } from './common/entities/form.entity';
import { InstagramAutomation } from './instagram-automation/instagram-automation.entity';
import { IgConversation } from './instagram-automation/ig-conversation.entity';
import { IgMessage } from './instagram-automation/ig-message.entity';
import { IgCommentEvent } from './instagram-automation/ig-comment-event.entity';
import { Setting } from './settings/setting.entity';
import { FollowupRule } from './common/entities/followup-rule.entity';
import { FollowupVideo } from './common/entities/followup-video.entity';
import { SmsContact } from './sms/entities/sms-contact.entity';
import { SmsMessage } from './sms/entities/sms-message.entity';
import { IgPost } from './ig-posts/ig-post.entity';
import { Quiz } from './common/entities/quiz.entity';
import { QuizSubmission } from './common/entities/quiz-submission.entity';
import { QuizProgress } from './common/entities/quiz-progress.entity';
import { OfferCheckoutClick } from './common/entities/offer-checkout-click.entity';
import { Carousel } from './carousel/carousel.entity';
import { Prospect } from './prospecting/prospect.entity';
import { AudioAsset } from './video-edit/audio-asset.entity';
import { VideoEditJob } from './video-edit/video-edit-job.entity';
import { ColdCallLead } from './common/entities/coldcall-lead.entity';
import { ColdCallStage } from './common/entities/coldcall-stage.entity';
import { IgAudit } from './common/entities/ig-audit.entity';
import { LeadsModule } from './leads/leads.module';
import { EnrichmentModule } from './enrichment/enrichment.module';
import { FormsModule } from './forms/forms.module';
import { FacebookModule } from './facebook/facebook.module';
import { InstagramAutomationModule } from './instagram-automation/instagram-automation.module';
import { SocialSellingModule } from './social-selling/social-selling.module';
import { SocialLead } from './social-selling/social-lead.entity';
import { SocialSignal } from './social-selling/social-signal.entity';
import { SocialStory, SocialStoryViewer, SocialStoryPerson } from './social-selling/social-story.entity';
import { AgendaModule } from './agenda/agenda.module';
import { BookingModule } from './booking/booking.module';
import { EfraimModule } from './efraim/efraim.module';
import { TrackingModule } from './tracking/tracking.module';
import { RealtimeModule } from './realtime/realtime.module';
import { SdrModule } from './sdr/sdr.module';
import { SettingsModule } from './settings/settings.module';
import { SmsModule } from './sms/sms.module';
import { IgPostsModule } from './ig-posts/ig-posts.module';
import { InstantFormsModule } from './instant-forms/instant-forms.module';
import { QueueModule } from './queue/queue.module';
import { QuizModule } from './quiz/quiz.module';
import { AuthModule } from './auth/auth.module';
import { User } from './auth/user.entity';
import { CarouselModule } from './carousel/carousel.module';
import { ProspectingModule } from './prospecting/prospecting.module';
import { VideoEditModule } from './video-edit/video-edit.module';
import { GreennModule } from './greenn/greenn.module';
import { ColdCallModule } from './coldcall/coldcall.module';
import { IgAuditModule } from './ig-audit/ig-audit.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),
    ScheduleModule.forRoot(),
    QueueModule,
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'postgres' as const,
        url: config.get('DATABASE_URL') || config.get('SUPABASE_DATABASE_URL'),
        // Supabase exige SSL; `DATABASE_SSL=false` permite apontar para um
        // Postgres local descartável ao testar sem tocar em produção.
        ssl: config.get('DATABASE_SSL') === 'false' ? false : { rejectUnauthorized: false },
        entities: [Lead, KanbanCustomStage, AgendaAvailability, AgendaBlock, Campaign, Form, InstagramAutomation, IgConversation, IgMessage, IgCommentEvent, Setting, FollowupRule, FollowupVideo, SmsContact, SmsMessage, IgPost, Quiz, QuizSubmission, QuizProgress, OfferCheckoutClick, Carousel, Prospect, AudioAsset, VideoEditJob, ColdCallLead, ColdCallStage, IgAudit, User, SocialLead, SocialSignal, SocialStory, SocialStoryViewer, SocialStoryPerson],
        synchronize: true,
        logging: false,
        timezone: 'Z',
      }),
    }),
    AuthModule,
    LeadsModule,
    AgendaModule,
    BookingModule,
    EnrichmentModule,
    FormsModule,
    FacebookModule,
    InstagramAutomationModule,
    SocialSellingModule,
    EfraimModule,
    TrackingModule,
    RealtimeModule,
    SdrModule,
    SettingsModule,
    SmsModule,
    IgPostsModule,
    InstantFormsModule,
    QuizModule,
    CarouselModule,
    ProspectingModule,
    VideoEditModule,
    GreennModule,
    ColdCallModule,
    IgAuditModule,
  ],
})
export class AppModule {}
