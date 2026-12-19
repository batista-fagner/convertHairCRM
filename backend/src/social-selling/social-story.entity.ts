import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, Index, Unique } from 'typeorm';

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

  @Column({ name: 'captured_at', type: 'timestamptz' })
  capturedAt: Date;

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
