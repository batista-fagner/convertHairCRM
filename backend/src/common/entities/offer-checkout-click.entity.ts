import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, Index } from 'typeorm';

// Clique em "comprar" na página de oferta (/oferta/5-fornecedores). Existe pra
// ligar a venda da Greenn ao quiz/anúncio de origem: o webhook da Greenn só
// devolve o fbclid (e o telefone/e-mail de quem pagou, que o CRM ainda não
// tinha — quem cai na oferta sai do quiz antes da etapa de contato). Casando
// pelo fbclid dá pra saber de qual quiz, campanha e motivo a pessoa veio.
@Entity('offer_checkout_clicks')
export class OfferCheckoutClick {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @Column({ type: 'varchar', nullable: true })
  fbclid?: string | null;

  @Column({ name: 'click_id', type: 'varchar', nullable: true })
  clickId?: string | null;

  // Quiz de origem (ex.: trafego-pago), não o dono da oferta.
  @Column({ name: 'quiz_slug', type: 'varchar' })
  quizSlug: string;

  // sem-estoque | sem-orcamento | anuncio-direto | outro
  @Column({ name: 'content_name', type: 'varchar', nullable: true })
  contentName?: string | null;

  @Column({ name: 'utm_source', type: 'varchar', nullable: true })
  utmSource?: string | null;
  @Column({ name: 'utm_medium', type: 'varchar', nullable: true })
  utmMedium?: string | null;
  @Column({ name: 'utm_campaign', type: 'varchar', nullable: true })
  utmCampaign?: string | null;
  @Column({ name: 'utm_content', type: 'varchar', nullable: true })
  utmContent?: string | null;
  @Column({ name: 'utm_term', type: 'varchar', nullable: true })
  utmTerm?: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
