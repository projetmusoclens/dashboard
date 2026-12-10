// Formats des requêtes et réponses de l'API (les modèles métier sont dans index.ts).
import { CollectionStats, Post, PostKind, PostSort, PostTypeCounts } from './index';

export type UserRole = 'admin' | 'annotateur';

export interface User {
  id: string;
  username: string;
  name: string;
  role: UserRole;
  active: boolean;
  created_at: string | null;
  last_login_at: string | null;
  annotations?: number;
}

// Une annotation : un même post peut en recevoir plusieurs, de la même personne ou d'autres.
// Acteur visé par un post : catégorie, nom libre et position du post envers lui.
export interface AnnotationActor {
  category: string;
  name: string;
  stance: string;
}

// Réglages du dashboard (titre, listes d'annotation, types d'événement), modifiables par les administrateurs.
export interface VocabularyItem {
  value: string;
  label: string;
}

export interface EventTypeDefinition {
  id: string;
  label: string;
  participants_label: string;
  result_label: string;
  start_label: string;
  moment_kinds: string[];
}

// Dimension d'annotation ajoutée dans les réglages : choix unique, choix multiples, texte libre ou échelle 1–5,
// dans un onglet existant (tab) ou dans son propre onglet (tab vide).
export interface CustomDimension {
  id: string;
  label: string;
  kind: 'single' | 'multiple' | 'text' | 'scale';
  tab: string;
  options: VocabularyItem[];
}

// Type de moment ajouté dans les réglages (en plus des types connus).
export interface CustomMomentKind {
  id: string;
  label: string;
  // Fait mineur : petit trait sur la courbe, masquable.
  minor: boolean;
}

export type CustomValue = string | number | string[];

export interface AppSettings {
  app: { title: string; subtitle: string };
  vocabularies: Record<string, VocabularyItem[]>;
  vocabulary_labels: Record<string, string>;
  event_types: EventTypeDefinition[];
  custom_dimensions: CustomDimension[];
  custom_moment_kinds: CustomMomentKind[];
  // Tous les types de moments : connus, puis ajoutés.
  moment_kinds: string[];
  // Types mineurs : faits de jeu, et types ajoutés marqués « mineur ».
  minor_moment_kinds: string[];
  // Noms d'affichage des collectes (clé de collecte → libellé), choisis par les administrateurs.
  collection_labels: Record<string, string>;
  // Noms d'affichage des événements (prioritaires sur le titre de la fiche).
  event_labels: Record<string, string>;
  updated_at: string | null;
  updated_by: string | null;
}

export interface StoredAnnotation {
  id: string;
  user_id: string;
  username: string;
  platform: 'twitter' | 'bluesky';
  post_id: string;
  status: 'a_analyser' | 'analyse' | 'a_discuter';
  relevance: '' | 'oui' | 'non' | 'incertain';
  theme: string;
  tone: string;
  interaction: string;
  keywords: string;
  note: string;
  // Dimensions supplémentaires (absentes des annotations antérieures à leur ajout).
  emotion?: string;
  intensity?: number;
  irony?: string;
  content_type?: string;
  actors?: AnnotationActor[];
  issues?: string[];
  toxicity?: string[];
  toxicity_level?: string;
  media_types?: string[];
  media_role?: string;
  lang_actual?: string;
  mixed_languages?: boolean;
  phase?: string;
  moment_time?: string;
  custom?: Record<string, CustomValue>;
  dialogue?: string;
  updated_at: string;
  created_at: string;
  post?: { text: string; author_handle: string; timestamp: string; collection_name: string; lang: string } | null;
  // Annotations d'une autre personne : son nom affiché.
  name?: string;
  // Personnes avec qui cette annotation précise est partagée, et si le commentaire libre l'est aussi
  // (visibles par son auteur seulement).
  shared_with?: string[];
  share_notes?: boolean;
  // Annotation reçue dont le commentaire libre n'est pas partagé.
  note_hidden?: boolean;
}

export interface UserProfile {
  id: string;
  username: string;
  name: string;
}

// Post dont une annotation d'une autre personne m'est visible.
export interface SharedPostRef {
  platform: 'twitter' | 'bluesky';
  post_id: string;
  owners: string[];
  updated_at: string;
}

export interface AnnotationShares {
  shared_with: UserProfile[];
  // « Tout partager » inclut-il les commentaires libres ?
  include_notes: boolean;
  shared_with_me: UserProfile[];
}

// Pour un post : mes annotations et celles des autres qui me sont visibles, des plus récentes aux plus anciennes.
export interface PostAnnotations {
  mine: StoredAnnotation[];
  shared: StoredAnnotation[];
}

export interface QueryParams {
  collectionId?: string;
  platform?: string;
  lang?: string;
  startDate?: string;
  endDate?: string;
  // Bornes horaires précises (ISO) : fenêtre de temps du graphe dynamique.
  startTime?: string;
  endTime?: string;
}

export interface Collection {
  id: string;
  name: string;
  count: number;
  // Événement de la collecte (collection_context.event), '' s'il n'est pas renseigné.
  event?: string;
  // Date du premier post, pour ordonner les événements.
  first_at?: string | null;
  // Date du dernier post et nombre de jours couverts : période réelle de la collecte.
  last_at?: string | null;
  days?: number;
}

export interface StatsResponse {
  total_posts: number;
  by_platform: Record<string, number>;
  by_lang: Record<string, number>;
  by_keyword: Record<string, number>;
  hashtags: Record<string, number>;
  top_authors: { author: string; count: number }[];
  collection_stats: CollectionStats[];
  posts_vs_replies: { posts: number; replies: number };
  by_type?: PostTypeCounts;
  engagement_avg: Record<string, number | null>;
  engagement_sum: Record<string, number | null>;
}

export interface TimelinePoint {
  ts: number;
  date: string;
  total: number;
  [platform: string]: number | string;
}

// Fiche d'un événement de collecte (match, manifestation, élection…) et son déroulé.
export type EventMomentKind = 'start' | 'kickoff' | 'goal' | 'disallowed_goal' | 'penalty' | 'yellow_card' | 'red_card' | 'substitution' | 'var' | 'halftime' | 'second_half' | 'extra_time' | 'shootout'
  | 'speech' | 'highlight' | 'incident' | 'intervention' | 'announcement' | 'media' | 'end' | 'other'
  | 'free_kick' | 'offside' | 'corner' | 'shot_on_target' | 'shot_off_target' | 'save' | 'woodwork' | 'foul' | 'injury' | 'cooling_break' | 'added_time';

export interface EventMoment {
  time: string;
  // Type connu (EventMomentKind) ou ajouté dans les réglages.
  kind: string;
  minute: string;
  team: string;
  label: string;
  // Source facultative : lien (https://…) ou nom (« ESPN », « Le Monde »…). Absente des moments plus anciens.
  source?: string;
}

// Moment ajouté par un utilisateur (contribution), distinct des moments officiels de la fiche.
export interface UserMoment extends EventMoment {
  id: string;
  event: string;
  user_id: string;
  username: string;
  // Nom affiché de l'auteur.
  name: string;
  mine: boolean;
  // Pour l'auteur seulement : destinataires de ce moment, et partagé (à quelqu'un, ou via le partage global).
  shared_with?: string[];
  shared?: boolean;
  created_at: string;
  updated_at: string;
}

export interface MomentShares {
  shared_with: UserProfile[];
  shared_with_me: UserProfile[];
}

export interface EventSheet {
  event: string;
  // Type d'événement (réglages) : libellés et moments proposés.
  type: string;
  title: string;
  teams: string[];
  stage: string;
  venue: string;
  kickoff_at: string | null;
  score: string;
  summary: string;
  keywords: string;
  collections: string;
  notes: string;
  moments: EventMoment[];
  source: string;
  customized: boolean;
  updated_at?: string | null;
  updated_by?: string | null;
}

export interface TimelineResponse {
  bucket_minutes: number;
  excluded: number;
  platforms: string[];
  points: TimelinePoint[];
}

export interface PostsQuery extends QueryParams {
  // Identifiants de posts séparés par des virgules (500 au plus).
  ids?: string;
  limit?: number;
  skip?: number;
  sort?: PostSort;
  q?: string;
  kind?: PostKind;
}

export type GraphType = 'hashtags' | 'mentions';

export interface GraphQuery extends QueryParams {
  maxNodes?: number;
  minEdgeWeight?: number;
  // Graphe dynamique : séries par tranche de temps.
  temporal?: 1;
  bucketMinutes?: number;
  peaks?: number;
}

// Série creuse : [indice de tranche, nombre de posts], triée par tranche.
export type TimeSeries = [number, number][];

export interface GraphTime {
  start: string | null;
  bucket_minutes: number;
  buckets: number;
  // Nombre de posts (filtres actifs) par tranche.
  volume: number[];
  // Posts sans date ou aux dates aberrantes, écartés.
  excluded: number;
}

export interface GraphResponse {
  nodes: { id: string; label: string; value: number; series?: TimeSeries }[];
  links: { source: string; target: string; value: number; series?: TimeSeries }[];
  // Volume avant plafonnement : nombre total de nœuds et d'arêtes pour ces filtres.
  total_nodes?: number;
  // null : non calculé (gros corpus : seules les relations entre les nœuds affichés sont comptées).
  total_links?: number | null;
  time?: GraphTime;
}

export type SubgraphPost = Post & { subgraph_nodes: string[]; subgraph_edges: string[] };

export interface SubgraphPostsResponse {
  type: GraphType;
  posts: SubgraphPost[];
  matched: number;
  truncated: boolean;
}

export type ConversationSort = 'replies' | 'participants' | 'depth' | 'likes' | 'recent';

export interface ConversationQuery extends QueryParams {
  q?: string;
  sort?: ConversationSort;
  minReplies?: number;
  root?: '' | 'collected' | 'missing';
  limit?: number;
  skip?: number;
}

// Racine d'une conversation : post collecté, ou parent absent de la base (missing).
export type ConversationRoot = Post | { post_id: string; platform: string; author_handle: string | null; url: string; missing: true };

export interface ConversationSummary {
  root_id: string;
  root_missing: boolean;
  root: ConversationRoot;
  platform: string;
  reply_count: number;
  direct_replies: number;
  participants: number;
  depth: number;
  first_at: string | null;
  last_at: string | null;
  likes: number;
}

export interface ConversationList {
  total: number;
  stats: { conversations: number; replies: number; collected_roots: number };
  items: ConversationSummary[];
}

export interface ConversationDetail {
  root_id: string;
  root_missing: boolean;
  root: ConversationRoot;
  // Posts affichés : les premiers niveaux (5 000 au plus) et le chemin vers le post mis en évidence.
  posts: Post[];
  truncated: boolean;
  highlight: string | null;
  // Réponses directes non chargées, par post ; chargées ensuite branche par branche.
  pending?: Record<string, number>;
  // Nombre total de réponses de la conversation.
  total_posts?: number;
  // Résumé calculé sur toute la conversation, pas seulement sur les posts chargés.
  stats?: { replies: number; participants: number; depth: number; first_at: string | null; last_at: string | null };
}

export interface ConversationBranch {
  root_id: string;
  branch: string;
  posts: Post[];
  pending: Record<string, number>;
  truncated: boolean;
}
