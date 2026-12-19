import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, Index, Unique, PrimaryColumn, UpdateDateColumn } from 'typeorm';

/** Um story da converthair, identificado pela hora da postagem. */
@Entity('social_stories')
export class SocialStory {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'taken_at', type: 'timestamptz', unique: true })
  takenAt: Date;

  /** Número que o Instagram mostra em "Visto por N". */
  @Column({ name: 'view_count', type: 'int', default: 0 })
  viewCount: number;

  /** Nulo = story visto pela API mas ainda sem a lista de quem viu. */
  @Column({ name: 'captured_at', type: 'timestamptz', nullable: true })
  capturedAt?: Date | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}

/** Quem viu cada story. Capturar de novo só acrescenta. */
@Entity('social_story_viewers')
@Unique(['storyId', 'username'])
export class SocialStoryViewer {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @Column({ name: 'story_id', type: 'uuid' })
  storyId: string;

  @Column({ name: 'username', type: 'varchar' })
  username: string;

  @Column({ name: 'full_name', type: 'varchar', nullable: true })
  fullName?: string | null;

  @Column({ name: 'liked', type: 'boolean', default: false })
  liked: boolean;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}

export interface StoryAction { type: 'curti' | 'comentei' | 'abordei'; at: string }

/** O que o sócio já fez com quem vê os stories (marcado à mão). */
@Entity('social_story_people')
export class SocialStoryPerson {
  @PrimaryColumn('varchar')
  username: string;

  @Column({ name: 'ignored', type: 'boolean', default: false })
  ignored: boolean;

  @Column({ name: 'actions', type: 'jsonb', default: () => "'[]'" })
  actions: StoryAction[];

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
