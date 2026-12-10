import { Collection } from '../types';
import { dateFormat, getLang, t, tn } from '../i18n';

// Événements de collecte (collection_context.event) : regroupement des collectes et libellés lisibles.
// « fra_eng_pf » → « France – Angleterre · petite finale » ; un identifiant inconnu est affiché tel quel.

const COUNTRIES: Record<string, string> = {
  arg: 'Argentine', bel: 'Belgique', bra: 'Brésil', can: 'Canada', eng: 'Angleterre', esp: 'Espagne', fra: 'France',
  ger: 'Allemagne', mar: 'Maroc', mex: 'Mexique', ned: 'Pays-Bas', nor: 'Norvège', par: 'Paraguay', por: 'Portugal',
  sui: 'Suisse', usa: 'États-Unis',
  france: 'France', paraguay: 'Paraguay',
};

const STAGES: Record<string, string> = {
  hf: 'huitième de finale', qf: 'quart de finale', df: 'demi-finale', sf: 'demi-finale', pf: 'petite finale', finale: 'finale', final: 'finale',
};

const COUNTRIES_EN: Record<string, string> = {
  arg: 'Argentina', bel: 'Belgium', bra: 'Brazil', can: 'Canada', eng: 'England', esp: 'Spain', fra: 'France',
  ger: 'Germany', mar: 'Morocco', mex: 'Mexico', ned: 'Netherlands', nor: 'Norway', par: 'Paraguay', por: 'Portugal',
  sui: 'Switzerland', usa: 'United States',
  france: 'France', paraguay: 'Paraguay',
};

const STAGES_EN: Record<string, string> = {
  hf: 'round of 16', qf: 'quarter-final', df: 'semi-final', sf: 'semi-final', pf: 'third-place play-off', finale: 'final', final: 'final',
};

const SPECIAL: Record<string, string> = { firehose: 'Flux Bluesky (firehose)' };

export const NO_EVENT = '';

// titles : libellés tirés des fiches d'événement (prioritaires) ; sinon, déduits de l'identifiant.
export type EventTitles = Record<string, string>;

export function eventLabel(event: string | undefined, titles: EventTitles = {}): string {
  if (!event) return t('Sans événement');
  if (titles[event]) return titles[event];
  if (SPECIAL[event]) return t(SPECIAL[event]);
  const english = getLang() === 'en';
  const countries = english ? COUNTRIES_EN : COUNTRIES;
  const stages = english ? STAGES_EN : STAGES;
  const parts = event.toLowerCase().split('_').filter(Boolean);
  const stage = stages[parts[parts.length - 1]] ? parts.pop() : undefined;
  if (!parts.length || !parts.every((part) => countries[part])) return event;
  return `${parts.map((part) => countries[part]).join(' – ')}${stage ? ` · ${stages[stage]}` : ''}`;
}

export interface EventGroup {
  event: string;
  label: string;
  count: number;
  firstAt: string | null;
  // Dernier post de l'événement (toutes collectes confondues).
  lastAt: string | null;
  collections: Collection[];
}

// Collectes regroupées par événement : ordre chronologique (premier post), « Sans événement » en dernier.
// Dans un événement, la collecte la plus volumineuse d'abord.
export function groupByEvent(collections: Collection[], titles: EventTitles = {}): EventGroup[] {
  const groups = new Map<string, EventGroup>();
  collections.forEach((collection) => {
    const event = collection.event || NO_EVENT;
    const group = groups.get(event) || { event, label: eventLabel(event, titles), count: 0, firstAt: null, lastAt: null, collections: [] };
    group.count += collection.count;
    group.collections.push(collection);
    if (collection.first_at && (!group.firstAt || collection.first_at < group.firstAt)) group.firstAt = collection.first_at;
    if (collection.last_at && (!group.lastAt || collection.last_at > group.lastAt)) group.lastAt = collection.last_at;
    groups.set(event, group);
  });
  groups.forEach((group) => group.collections.sort((left, right) => right.count - left.count || left.name.localeCompare(right.name)));
  return Array.from(groups.values()).sort((left, right) => {
    if (!left.event !== !right.event) return left.event ? -1 : 1;
    return String(left.firstAt || '9999').localeCompare(String(right.firstAt || '9999')) || left.label.localeCompare(right.label);
  });
}

// Libellé d'une sélection : les événements entièrement cochés sont nommés, le reste compté en collectes.
export function describeSelection(collections: Collection[], selected: string[], titles: EventTitles = {}, labels: Record<string, string> = {}): string {
  if (!selected.length) return collections.some((collection) => collection.event) ? t('tous les événements') : t('toutes les collectes');
  const chosen = new Set(selected);
  const parts: string[] = [];
  let loose = 0;
  groupByEvent(collections, titles).forEach((group) => {
    const picked = group.collections.filter((collection) => chosen.has(collection.id));
    if (!picked.length) return;
    if (group.event && picked.length === group.collections.length) parts.push(group.label);
    else if (picked.length === 1) parts.push(collectionLabel(picked[0], labels));
    else loose += picked.length;
  });
  if (loose) parts.push(tn(loose, '{n} collecte', '{n} collectes'));
  return parts.length <= 2 ? parts.join(' + ') : `${parts.slice(0, 2).join(' + ')} + ${tn(parts.length - 2, '{n} autre', '{n} autres')}`;
}

const DAY = { day: 'numeric', month: 'short' } as const;
const DAY_TIME = { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' } as const;
const TIME = { hour: '2-digit', minute: '2-digit' } as const;
const parse = (value: string | null | undefined) => (value ? Date.parse(value) : NaN);
const sameDay = (left: number, right: number) => dateFormat(DAY).format(left) === dateFormat(DAY).format(right);

export const eventDate = (firstAt: string | null) => {
  const time = parse(firstAt);
  return Number.isFinite(time) ? dateFormat(DAY).format(time) : '';
};

// Jours couverts par un événement : « 4 juil. », ou « 4 juil. → 5 juil. » s'il déborde sur plusieurs jours.
export const eventDays = (firstAt: string | null, lastAt: string | null) => {
  const start = parse(firstAt);
  const end = parse(lastAt);
  if (!Number.isFinite(start)) return '';
  if (!Number.isFinite(end) || end <= start || sameDay(start, end)) return dateFormat(DAY).format(start);
  return `${dateFormat(DAY).format(start)} → ${dateFormat(DAY).format(end)}`;
};

// Clé d'une collecte d'après son nom (même règle que le serveur : espaces réduits, minuscules).
export const collectionKeyOf = (name: string | null | undefined) => String(name || '').trim().replace(/\s+/g, ' ').toLowerCase();

// Nom affiché d'une collecte : nom choisi par les administrateurs, sinon nom technique.
export const collectionLabel = (collection: Pick<Collection, 'id' | 'name'>, labels: Record<string, string> = {}) => labels[collection.id] || labels[collectionKeyOf(collection.name)] || collection.name;

// Période réelle d'une collecte (premier → dernier post) : « 4 juil. 19:02 → 22:40 »,
// « 4 juil. 19:02 → 6 juil. 01:10 · 3 jours ».
export function collectionPeriod(collection: Pick<Collection, 'first_at' | 'last_at' | 'days'>): string {
  const start = parse(collection.first_at);
  const end = parse(collection.last_at);
  if (!Number.isFinite(start)) return '';
  if (!Number.isFinite(end) || end <= start) return dateFormat(DAY_TIME).format(start);
  const range = sameDay(start, end)
    ? `${dateFormat(DAY_TIME).format(start)} → ${dateFormat(TIME).format(end)}`
    : `${dateFormat(DAY_TIME).format(start)} → ${dateFormat(DAY_TIME).format(end)}`;
  const days = collection.days || 0;
  return days > 1 ? `${range} · ${tn(days, '{n} jour', '{n} jours')}` : range;
}
