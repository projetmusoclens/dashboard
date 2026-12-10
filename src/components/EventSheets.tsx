import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CartesianGrid, Line, LineChart, ReferenceLine, Tooltip, XAxis, YAxis } from 'recharts';
import { ExternalLink, Plus, Share2, Trash2, X } from 'lucide-react';
import api from '../services/api';
import { AppSettings, Collection, EventMoment, EventMomentKind, EventSheet, EventTypeDefinition, QueryParams, TimelineResponse, UserMoment, UserProfile } from '../types';
import { fmtNum } from '../utils/format';
import { eventTypeOf, useAppData } from './AppData';
import { useAuth } from './AuthGate';
import { ChartBox } from './ChartFrame';
import { dateFormat, t } from '../i18n';
import { broadcast, useBroadcast, useSyncedSet, useSyncedState } from '../utils/sync';
import { useTimeZoom, ZoomControls, zoomArea } from './TimeZoom';

// Fiches des événements de collecte (match, manifestation, élection…) : courbe resserrée sur l'événement
// avec son déroulé, détails de la fiche, formulaire de modification (administrateurs). Les libellés
// (participants, résultat, début) et les moments proposés dépendent du type d'événement (réglages).
// Sur la courbe : moments officiels (fiche, administrateurs) en trait plein, contributions (moments ajoutés
// par chacun, privés ou partagés) en pointillés ; les faits mineurs sont de petits traits en bas de la courbe.

// short : libellé court affiché au-dessus du trait (majeurs) ; minor : fait mineur.
interface MomentMeta { label: string; short: string; color: string; minor: boolean }

const major = (label: string, short: string, color: string): MomentMeta => ({ label, short, color, minor: false });
const minor = (label: string, color = '#8c8a83'): MomentMeta => ({ label, short: '', color, minor: true });

// Types de moments connus ; les administrateurs peuvent en ajouter dans les réglages (momentMeta).
export const MOMENT_KINDS: Record<EventMomentKind, MomentMeta> = {
  start: major('Début', 'Début', '#1d9e75'),
  speech: major('Prise de parole', 'Parole', '#2a78d6'),
  highlight: major('Temps fort', 'Temps fort', '#e5a00d'),
  incident: major('Incident', 'Incident', '#e34948'),
  intervention: major('Intervention', 'Interv.', '#7a4fd0'),
  announcement: major('Annonce', 'Annonce', '#2a78d6'),
  media: major('Couverture médiatique', 'Média', '#73726c'),
  kickoff: major('Coup d’envoi', 'Début', '#1d9e75'),
  goal: major('But', 'But', '#e34948'),
  disallowed_goal: major('But refusé', 'But refusé', '#b0413e'),
  penalty: major('Penalty', 'Pén.', '#e34948'),
  yellow_card: major('Carton jaune', 'CJ', '#e5a00d'),
  red_card: major('Carton rouge', 'CR', '#c62828'),
  substitution: major('Remplacement', 'Rempl.', '#2a78d6'),
  var: major('VAR', 'VAR', '#7a4fd0'),
  halftime: major('Mi-temps', 'MT', '#73726c'),
  second_half: major('Reprise', 'Reprise', '#73726c'),
  extra_time: major('Prolongation', 'Prol.', '#73726c'),
  shootout: major('Tirs au but', 'TAB', '#e34948'),
  end: major('Fin', 'Fin', '#1d9e75'),
  other: major('Autre', '', '#73726c'),
  free_kick: minor('Coup franc', '#5b8fd6'),
  offside: minor('Hors-jeu', '#9a7bd8'),
  corner: minor('Corner', '#4fa58a'),
  shot_on_target: minor('Tir cadré', '#d9734e'),
  shot_off_target: minor('Tir non cadré / occasion manquée', '#c9a26b'),
  save: minor('Arrêt du gardien', '#3f9fb5'),
  woodwork: minor('Poteau / barre', '#b5833f'),
  foul: minor('Faute', '#d0605e'),
  injury: minor('Blessure / arrêt de jeu', '#8c8a83'),
  cooling_break: minor('Pause hydratation', '#6fa8c7'),
  added_time: minor('Temps additionnel annoncé', '#8c8a83'),
};

const dateTime = { format: (date: Date) => dateFormat({ day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(date) };
const timeOnly = { format: (date: Date) => dateFormat({ hour: '2-digit', minute: '2-digit' }).format(date) };
const dayTime = { format: (date: Date) => dateFormat({ day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }).format(date) };

// Champ datetime-local (heure locale) ⇄ ISO (UTC).
const toLocalInput = (iso: string | null) => {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};
const fromLocalInput = (value: string) => (value ? new Date(value).toISOString() : '');

// Libellé (dans la langue de l'interface), couleur et niveau d'un type de moment : connu, ajouté dans les
// réglages, ou inconnu (retiré depuis).
const CUSTOM_COLOR = '#0f7b8a';
export function momentMeta(settings: AppSettings, kind: string): MomentMeta {
  const known = (MOMENT_KINDS as Record<string, MomentMeta>)[kind];
  if (known) return { ...known, label: t(known.label), short: known.short ? t(known.short) : '' };
  const custom = settings.custom_moment_kinds.find((item) => item.id === kind);
  if (custom) return custom.minor ? minor(custom.label, CUSTOM_COLOR) : major(custom.label, custom.label.slice(0, 12), CUSTOM_COLOR);
  return major(kind === 'other' ? t('Autre') : kind, '', MOMENT_KINDS.other.color);
}

// Types proposés pour le déroulé d'une fiche : ceux de son type d'événement, plus ceux déjà présents.
export const momentKindsFor = (type: EventTypeDefinition, moments: EventMoment[]) => Array.from(new Set([...type.moment_kinds, ...moments.map((moment) => moment.kind)]));
const defaultKind = (kinds: string[]) => kinds.find((kind) => kind !== 'start' && kind !== 'kickoff') || 'other';

// Options d'une liste de types : majeurs, puis faits mineurs.
const KindOptions: React.FC<{ kinds: string[]; settings: AppSettings }> = ({ kinds, settings }) => {
  const majors = kinds.filter((kind) => !momentMeta(settings, kind).minor);
  const minors = kinds.filter((kind) => momentMeta(settings, kind).minor);
  const options = (list: string[]) => list.map((kind) => <option key={kind} value={kind}>{momentMeta(settings, kind).label}</option>);
  return minors.length ? <><optgroup label={t('Moments majeurs')}>{options(majors)}</optgroup><optgroup label={t('Faits mineurs')}>{options(minors)}</optgroup></> : <>{options(majors)}</>;
};

// Source d'un moment : lien cliquable si c'est une adresse web (http/https seulement), sinon le nom.
const MomentSource: React.FC<{ source: string }> = ({ source }) => {
  let url: URL | null = null;
  try { url = new URL(source); } catch { /* pas une adresse : nom de la source */ }
  if (url && (url.protocol === 'https:' || url.protocol === 'http:')) {
    return (
      <a className="event-moment-source" href={url.href} target="_blank" rel="noopener noreferrer" title={t('Source : {source}', { source: url.href })} onClick={(event) => event.stopPropagation()}>
        <ExternalLink size={11} /> {url.hostname.replace(/^www\./, '')}
      </a>
    );
  }
  return <span className="event-moment-source" title={t('Source : {source}', { source })}>{t('source : {source}', { source })}</span>;
};

// Description sans répétition : « But (23′) · France · Mbappé · 18 juil., 21:23 ».
export const momentTitle = (settings: AppSettings, moment: EventMoment) => {
  const kind = momentMeta(settings, moment.kind).label;
  // Description identique au type (dans l'une ou l'autre langue) : non répétée.
  const frenchKind = (MOMENT_KINDS as Record<string, MomentMeta>)[moment.kind]?.label;
  return [
    `${kind}${moment.minute ? ` (${moment.minute}′)` : ''}`,
    moment.team,
    moment.label !== kind && moment.label !== frenchKind ? moment.label : '',
    dayTime.format(new Date(moment.time)),
  ].filter(Boolean).join(' · ');
};
const momentShort = (settings: AppSettings, moment: EventMoment) => [momentMeta(settings, moment.kind).short, moment.minute ? `${moment.minute}′` : ''].filter(Boolean).join(' ');

// Fiche vide d'un événement qui n'en a pas encore (créée à son premier enregistrement).
export const emptySheet = (event: string): EventSheet => ({
  event, type: 'other', title: '', teams: [], stage: '', venue: '', kickoff_at: null, score: '', summary: '', keywords: '', collections: '', notes: '', moments: [], source: '', customized: false,
});

// Fenêtre de la courbe resserrée : 30 min avant le premier repère (début), jusqu'à 1 h après le dernier
// (ou 2 h après le début si le déroulé n'est pas saisi). null sans aucun repère daté.
const MINUTE = 60000;
export function eventWindow(sheet: EventSheet): { start: number; end: number } | null {
  const times = [sheet.kickoff_at, ...sheet.moments.map((moment) => moment.time)].map((value) => (value ? Date.parse(value) : NaN)).filter(Number.isFinite);
  if (!times.length) return null;
  const start = sheet.kickoff_at ? Date.parse(sheet.kickoff_at) : NaN;
  const last = Math.max(...times, Number.isFinite(start) ? start + 120 * MINUTE : -Infinity);
  return { start: Math.min(...times) - 30 * MINUTE, end: last + 60 * MINUTE };
}

// Moment affiché : officiel (index dans la fiche) ou contribution.
interface ShownMoment extends EventMoment { key: string; ts: number; official: boolean; index: number; contribution?: UserMoment }
type Layer = 'official' | 'mine' | 'shared';
// Libellés traduits à l'affichage.
const LAYERS: { id: Layer; label: string }[] = [{ id: 'official', label: 'Officiels' }, { id: 'mine', label: 'Mes moments' }, { id: 'shared', label: 'Partagés avec moi' }];

// Courbe des posts de l'événement, resserrée sur sa fenêtre, avec ses moments et leur liste.
// onSaveMoments (administrateurs) : ajout et suppression de moments officiels ; renvoie un message d'erreur,
// ou null une fois la fiche enregistrée. onSheetChange : fiche modifiée par la promotion d'une contribution.
// Tout compte connecté ajoute des contributions (privées tant qu'il ne les partage pas).
export const EventTimeline: React.FC<{
  sheet: EventSheet; collections: Collection[]; filters: QueryParams;
  onSaveMoments?: (moments: EventMoment[]) => Promise<string | null>; onSheetChange?: (sheet: EventSheet) => void;
}> = ({ sheet, collections, filters, onSaveMoments, onSheetChange }) => {
  const { settings } = useAppData();
  const { user } = useAuth();
  const isAdmin = user.role === 'admin';
  const [adding, setAdding] = useState<EventMoment | null>(null);
  // Destination du moment en cours d'ajout : fiche officielle (administrateurs) ou contribution.
  const [addOfficial, setAddOfficial] = useState(Boolean(onSaveMoments));
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const type = eventTypeOf(settings, sheet.type);
  const kinds = momentKindsFor(type, sheet.moments);
  const sport = type.moment_kinds.includes('kickoff');
  const [timeline, setTimeline] = useState<TimelineResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [hovered, setHovered] = useState<string | null>(null);
  const [contributions, setContributions] = useState<UserMoment[]>([]);
  // Calques et types affichés : les mêmes dans la page et ses copies en fenêtre séparée.
  const [layers, setLayers] = useSyncedState<Record<Layer, boolean>>('timeline.layers', { official: true, mine: true, shared: true });
  const [hiddenKinds, setHiddenKinds] = useSyncedSet('timeline.hiddenKinds');
  // Partage : d'une contribution (son identifiant) ou de tous mes moments ('all').
  const [shareOpen, setShareOpen] = useState<string | null>(null);
  const [shareDraft, setShareDraft] = useState<Set<string>>(() => new Set());
  const [directory, setDirectory] = useState<UserProfile[] | null>(null);
  const span = eventWindow(sheet);
  const filtersKey = JSON.stringify(filters);
  // Largeur de la zone (pour espacer les libellés au-dessus de la courbe).
  const boxRef = useRef<HTMLDivElement>(null);
  const [boxWidth, setBoxWidth] = useState(900);
  useEffect(() => {
    const box = boxRef.current;
    if (!box || typeof ResizeObserver === 'undefined') return undefined;
    // Mesure à l'image suivante : pas de boucle de redimensionnement.
    let frame = 0;
    const observer = new ResizeObserver(() => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => setBoxWidth(box.clientWidth || 900));
    });
    observer.observe(box);
    return () => { observer.disconnect(); window.cancelAnimationFrame(frame); };
  }, []);

  // Collectes de l'événement (parmi celles cochées dans le filtre, s'il y en a) et fenêtre de l'événement.
  const params = useMemo<QueryParams | null>(() => {
    const base = JSON.parse(filtersKey) as QueryParams;
    const chosen = new Set((base.collectionId || '').split(',').filter(Boolean));
    const ids = collections.filter((collection) => collection.event === sheet.event && (!chosen.size || chosen.has(collection.id))).map((collection) => collection.id);
    if (!ids.length) return null;
    return { ...base, collectionId: ids.join(','), ...(span ? { startTime: new Date(span.start).toISOString(), endTime: new Date(span.end).toISOString() } : {}) };
  }, [sheet.event, collections, filtersKey, span?.start, span?.end]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setHovered(null);
    if (!params) { setTimeline(null); return undefined; }
    let cancelled = false;
    setLoading(true);
    api.getTimeline(params)
      .then((result) => { if (!cancelled) setTimeline(result); })
      .catch(() => { if (!cancelled) setTimeline(null); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [params]);

  useEffect(() => {
    setAdding(null);
    setSaveError(null);
    setShareOpen(null);
    let cancelled = false;
    api.getUserMoments(sheet.event)
      .then((result) => { if (!cancelled) setContributions(result.moments); })
      .catch(() => { if (!cancelled) setContributions([]); });
    return () => { cancelled = true; };
  }, [sheet.event]);
  // Moments ajoutés, retirés ou partagés dans une fenêtre reliée : liste rechargée ici.
  useBroadcast('moments', (event) => {
    if (event !== sheet.event) return;
    api.getUserMoments(sheet.event).then((result) => setContributions(result.moments)).catch(() => {});
  });

  const nameOf = (id: string) => directory?.find((person) => person.id === id)?.name || t('une personne');
  const loadDirectory = () => { if (!directory) api.getDirectory().then((result) => setDirectory(result.users.filter((person) => person.id !== String(user.id)))).catch(() => setDirectory([])); };

  const startAdding = (time = '') => { setSaveError(null); setAdding({ ...emptyMoment(defaultKind(kinds)), time }); };
  const persist = async (moments: EventMoment[]) => {
    if (!onSaveMoments) return false;
    setBusy(true);
    const failure = await onSaveMoments(moments);
    setBusy(false);
    setSaveError(failure);
    return !failure;
  };
  // Lance une action sur les contributions ; le message d'erreur s'affiche sous la courbe.
  const run = async (action: () => Promise<void>, failure: string) => {
    setBusy(true);
    setSaveError(null);
    try {
      await action();
      broadcast('moments', sheet.event);
      return true;
    } catch (error: any) {
      setSaveError(`${failure} : ${t(error?.message || String(error))}`);
      return false;
    } finally {
      setBusy(false);
    }
  };
  const addMoment = async () => {
    if (!adding?.time) return;
    if (onSaveMoments && addOfficial) {
      if (await persist([...sheet.moments, adding])) setAdding(null);
      return;
    }
    const ok = await run(async () => {
      const { moment } = await api.addUserMoment(sheet.event, adding);
      setContributions((current) => [...current, moment].sort((left, right) => left.time.localeCompare(right.time)));
    }, t('Moment non enregistré'));
    if (ok) setAdding(null);
  };
  const removeMoment = async (moment: ShownMoment) => {
    if (!window.confirm(t('Supprimer le moment « {title} » ?', { title: momentTitle(settings, moment) }))) return;
    if (moment.official) { await persist(sheet.moments.filter((_, position) => position !== moment.index)); return; }
    const id = moment.contribution!.id;
    await run(async () => {
      await api.deleteUserMoment(id);
      setContributions((current) => current.filter((item) => item.id !== id));
    }, t('Moment non supprimé'));
  };
  const promote = async (item: UserMoment) => {
    if (!window.confirm(t('Ajouter « {title} » aux moments officiels ? La contribution de {name} sera retirée de la liste des contributions.', { title: momentTitle(settings, item), name: item.name }))) return;
    await run(async () => {
      const { sheet: next } = await api.promoteUserMoment(item.id);
      setContributions((current) => current.filter((entry) => entry.id !== item.id));
      onSheetChange?.(next);
    }, t('Moment non ajouté à la fiche'));
  };
  const openShare = async (target: string) => {
    if (shareOpen === target) { setShareOpen(null); return; }
    loadDirectory();
    if (target === 'all') {
      const ok = await run(async () => {
        const shares = await api.getMomentShares();
        setShareDraft(new Set(shares.shared_with.map((person) => person.id)));
      }, t('Partage illisible'));
      if (!ok) return;
    } else {
      setShareDraft(new Set(contributions.find((item) => item.id === target)?.shared_with || []));
    }
    setShareOpen(target);
  };
  const saveShare = async () => {
    const target = shareOpen;
    const ids = Array.from(shareDraft);
    const ok = await run(async () => {
      if (target === 'all') {
        await api.setMomentShares(ids);
        // L'indicateur « partagé » de mes contributions dépend aussi du partage global.
        setContributions((await api.getUserMoments(sheet.event)).moments);
      } else if (target) {
        const { moment } = await api.shareUserMoment(target, ids);
        setContributions((current) => current.map((item) => (item.id === moment.id ? moment : item)));
      }
    }, t('Partage non enregistré'));
    if (ok) setShareOpen(null);
  };
  // Minute saisie : l'heure est déduite du début tant qu'elle n'a pas été choisie à la main.
  const setAddingField = (patch: Partial<EventMoment>) => setAdding((current) => {
    if (!current) return current;
    const next = { ...current, ...patch };
    const automatic = !current.time || current.time === timeFromMinute(sheet.kickoff_at, current.minute, sport);
    if (patch.minute !== undefined && automatic) next.time = timeFromMinute(sheet.kickoff_at, patch.minute, sport) || current.time;
    return next;
  });
  const addingTs = adding?.time ? Date.parse(adding.time) : NaN;

  const points = timeline?.points || [];
  // Zoom (glisser sur la courbe) dans la fenêtre de l'événement.
  const zoom = useTimeZoom(`event.${sheet.event}`, points, span ? [span.start, span.end] : null);
  const domain = zoom.domain;
  const peak = Math.max(1, ...points.map((point) => Number(point.total) || 0));

  // Moments des calques cochés ; le filtre par type s'applique ensuite.
  const layered = useMemo<ShownMoment[]>(() => [
    ...(layers.official ? sheet.moments.map((moment, index) => ({ ...moment, key: `o${index}`, ts: Date.parse(moment.time), official: true, index })) : []),
    ...contributions
      .filter((item) => (item.mine ? layers.mine : layers.shared))
      .map((item) => ({ time: item.time, kind: item.kind, minute: item.minute, team: item.team, label: item.label, source: item.source, key: `u${item.id}`, ts: Date.parse(item.time), official: false, index: -1, contribution: item })),
  ].sort((left, right) => left.ts - right.ts), [sheet.moments, contributions, layers]);
  const presentKinds = Array.from(new Set(layered.map((moment) => moment.kind)));
  const shown = layered.filter((moment) => !hiddenKinds.has(moment.kind));
  const isMinor = (kind: string) => momentMeta(settings, kind).minor;
  const toggleKind = (kind: string) => setHiddenKinds((current) => { const next = new Set(current); if (next.has(kind)) next.delete(kind); else next.add(kind); return next; });
  // Majeurs / Mineurs : tout masquer si tout est affiché, sinon tout afficher.
  const toggleGroup = (minorGroup: boolean) => setHiddenKinds((current) => {
    const group = presentKinds.filter((kind) => isMinor(kind) === minorGroup);
    const next = new Set(current);
    const allShown = group.every((kind) => !current.has(kind));
    group.forEach((kind) => { if (allShown) next.add(kind); else next.delete(kind); });
    return next;
  });
  const hasMinor = presentKinds.some(isMinor);
  const hasMajor = presentKinds.some((kind) => !isMinor(kind));
  const groupShown = (minorGroup: boolean) => presentKinds.filter((kind) => isMinor(kind) === minorGroup).every((kind) => !hiddenKinds.has(kind));
  // Libellés des moments majeurs : un libellé trop proche du précédent (moins de ~58 px) passe sur la ligne
  // du dessus, jusqu'à 4 lignes ; au-delà, le moment n'a pas de libellé.
  const range = zoom.range ? zoom.range[1] - zoom.range[0] : span ? span.end - span.start : Math.max(1, Number(points[points.length - 1]?.ts ?? 0) - Number(points[0]?.ts ?? 0));
  const gap = range * (58 / Math.max(200, boxWidth - 60));
  const labelRow = new Map<string, number>();
  const rowEnds: number[] = [];
  shown.filter((moment) => !momentMeta(settings, moment.kind).minor).forEach((moment) => {
    let row = rowEnds.findIndex((end) => moment.ts - end > gap);
    if (row < 0 && rowEnds.length < 4) row = rowEnds.length;
    // Plus de place : pas de libellé (il s'affiche au survol du moment dans la liste).
    if (row < 0) return;
    rowEnds[row] = moment.ts;
    labelRow.set(moment.key, row);
  });
  const labelRows = Math.max(1, rowEnds.length);
  const shareSummary = (item: UserMoment) => {
    if (item.shared_with?.length) return t('partagé avec {names}', { names: item.shared_with.map(nameOf).join(', ') });
    return item.shared ? t('partagé (tous mes moments)') : t('privé');
  };

  return (
    <div className="event-timeline" ref={boxRef}>
      {!params && <div className="event-empty">{t('Aucun post importé pour cet événement.')}</div>}
      {params && !span && <div className="event-hint">{t('Pas encore de début ni de déroulé : la courbe couvre toute la collecte de cet événement.')}</div>}
      <div className="event-filters" aria-label={t('Moments affichés sur la courbe')}>
        <div className="event-filter-group" role="group" aria-label={t('Origine des moments')}>
          {LAYERS.map((layer) => (
            <label key={layer.id} className="event-layer">
              <input type="checkbox" checked={layers[layer.id]} onChange={(event) => setLayers((current) => ({ ...current, [layer.id]: event.target.checked }))} />
              <span className={`event-layer-sample ${layer.id === 'official' ? 'solid' : 'dashed'}`} aria-hidden="true" />
              {t(layer.label)}
            </label>
          ))}
        </div>
        {presentKinds.length > 0 && (
          <div className="event-filter-group" role="group" aria-label={t('Types de moments')}>
            {hasMajor && <button type="button" className={`event-kind-chip group ${groupShown(false) ? 'on' : ''}`} aria-pressed={groupShown(false)} onClick={() => toggleGroup(false)}>{t('Majeurs')}</button>}
            {hasMinor && <button type="button" className={`event-kind-chip group ${groupShown(true) ? 'on' : ''}`} aria-pressed={groupShown(true)} onClick={() => toggleGroup(true)}>{t('Mineurs')}</button>}
            {presentKinds.sort((left, right) => Number(isMinor(left)) - Number(isMinor(right))).map((kind) => {
              const meta = momentMeta(settings, kind);
              const on = !hiddenKinds.has(kind);
              return (
                <button key={kind} type="button" className={`event-kind-chip ${on ? 'on' : ''} ${meta.minor ? 'minor' : ''}`} aria-pressed={on} onClick={() => toggleKind(kind)} style={on ? { borderColor: meta.color, color: meta.color } : undefined}>
                  {meta.label}
                </button>
              );
            })}
          </div>
        )}
      </div>
      {params && (loading && !points.length ? (
        <div className="event-empty">{t('Chargement de la courbe…')}</div>
      ) : points.length === 0 ? (
        <div className="event-empty">{t('Aucun post daté pour cet événement avec ces filtres.')}</div>
      ) : (
        <>
        <ZoomControls zoom={zoom} hint={t('Glissez sur la courbe pour zoomer · cliquez pour ajouter un moment')} />
        <ChartBox height={260}>
          <LineChart
            data={zoom.visible(points)}
            margin={{ top: 9 + labelRows * 13, right: 12, left: 0, bottom: 0 }}
            className="event-chart-editable"
            {...zoom.chartProps}
            onClick={(state: any) => {
              // Fin d'un glissement (zoom) : pas d'ajout de moment.
              if (zoom.consumeDrag()) return;
              // Heure du point survolé (tranche de la courbe) : libellé actif, sinon index du point.
              const ts = Number(state?.activeLabel ?? points[Number(state?.activeTooltipIndex ?? state?.activeIndex)]?.ts);
              if (Number.isFinite(ts)) startAdding(new Date(ts).toISOString());
            }}
          >
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
            <XAxis dataKey="ts" type="number" scale="time" domain={domain} allowDataOverflow tickFormatter={(value) => (span ? timeOnly : dayTime).format(new Date(Number(value)))} tick={{ fontSize: 11, fill: 'var(--text-muted)' }} minTickGap={40} />
            <YAxis tick={{ fontSize: 11, fill: 'var(--text-muted)' }} tickFormatter={fmtNum} width={44} allowDecimals={false} />
            <Tooltip
              labelFormatter={(value) => dayTime.format(new Date(Number(value)))}
              formatter={(value) => [t('{n} posts', { n: fmtNum(Number(value)) }), t('par tranche de {n} min', { n: timeline?.bucket_minutes || 1 })]}
              contentStyle={{ background: 'var(--card-bg)', border: '1px solid var(--border)', borderRadius: 8, fontSize: 12 }}
            />
            {shown.map((moment) => {
              const meta = momentMeta(settings, moment.kind);
              const active = hovered === moment.key;
              const dash = moment.official ? undefined : '5 4';
              const width = active ? 2.5 : moment.official ? 1.5 : 1.2;
              // Fait mineur : petit trait en bas de la courbe, libellé seulement au survol de la liste.
              if (meta.minor) {
                return (
                  <ReferenceLine
                    key={moment.key}
                    segment={[{ x: moment.ts, y: 0 }, { x: moment.ts, y: peak * (active ? 0.35 : 0.14) }]}
                    stroke={meta.color}
                    strokeWidth={width}
                    strokeDasharray={dash}
                    ifOverflow="hidden"
                    label={active ? { value: meta.label, position: 'top', fontSize: 11, fill: meta.color } : undefined}
                  />
                );
              }
              return (
                <ReferenceLine
                  key={moment.key}
                  x={moment.ts}
                  stroke={meta.color}
                  strokeWidth={width}
                  strokeDasharray={dash}
                  strokeOpacity={moment.official ? 1 : 0.85}
                  ifOverflow="hidden"
                  label={active || labelRow.has(moment.key) ? { value: active ? meta.label : momentShort(settings, moment), position: 'top', offset: 5 + (labelRow.get(moment.key) || 0) * 13, fontSize: 11, fill: meta.color } : undefined}
                />
              );
            })}
            {Number.isFinite(addingTs) && <ReferenceLine x={addingTs} stroke="var(--accent)" strokeWidth={2} ifOverflow="hidden" label={{ value: t('nouveau'), position: 'top', fontSize: 11, fill: 'var(--accent)' }} />}
            <Line type="monotone" dataKey="total" name={t('Posts')} stroke="#1d9e75" strokeWidth={2} dot={false} isAnimationActive={false} />
            {zoomArea(zoom)}
          </LineChart>
        </ChartBox>
        </>
      ))}
      {adding ? (
        <div className="event-moment-form" role="group" aria-label={t('Nouveau moment')}>
          {onSaveMoments && (
            <select aria-label={t('Ajouter comme')} value={addOfficial ? 'official' : 'mine'} onChange={(event) => setAddOfficial(event.target.value === 'official')}>
              <option value="official">{t('Moment officiel')}</option>
              <option value="mine">{t('Ma contribution')}</option>
            </select>
          )}
          <select aria-label={t('Type de moment')} value={adding.kind} onChange={(event) => setAddingField({ kind: event.target.value })}>
            <KindOptions kinds={kinds} settings={settings} />
          </select>
          {sheet.kickoff_at && <input aria-label={t('Minute')} className="minute" value={adding.minute} onChange={(event) => setAddingField({ minute: event.target.value })} placeholder={t('min.')} title={t('Minutes écoulées depuis le {start} : l’heure est calculée', { start: t(type.start_label).toLowerCase() })} />}
          <input aria-label={t('Heure')} type="datetime-local" value={toLocalInput(adding.time)} onChange={(event) => setAddingField({ time: fromLocalInput(event.target.value) })} />
          {sheet.teams.length > 0 && (
            <select aria-label={t(type.participants_label)} value={adding.team} onChange={(event) => setAddingField({ team: event.target.value })}>
              <option value="">{t(type.participants_label)} —</option>
              {sheet.teams.map((team) => <option key={team} value={team}>{team}</option>)}
            </select>
          )}
          <input aria-label={t('Description')} className="label" value={adding.label} onChange={(event) => setAddingField({ label: event.target.value })} placeholder={t('Description')} />
          <input aria-label={t('Source (facultatif)')} className="source" value={adding.source || ''} onChange={(event) => setAddingField({ source: event.target.value })} placeholder={t('Source (facultatif)')} title={t('Lien ou nom de la source (ex. ESPN, Le Monde)')} maxLength={500} />
          <button type="button" className="explorer-btn primary" onClick={addMoment} disabled={!adding.time || busy}>{busy ? t('Enregistrement…') : t('Ajouter')}</button>
          <button type="button" className="explorer-btn" onClick={() => setAdding(null)}>{t('Annuler')}</button>
          {!(onSaveMoments && addOfficial) && <span className="event-moment-form-note">{t('Visible par vous seul, sauf si vous le partagez.')}</span>}
        </div>
      ) : (
        <div className="event-moment-add">
          <button type="button" className="explorer-btn" onClick={() => startAdding()}><Plus size={12} /> {t('Ajouter un moment')}</button>
          {points.length > 0 && <span className="event-hint">{t('ou cliquez sur la courbe à l’heure du moment')}</span>}
          <button type="button" className={`explorer-btn ${shareOpen === 'all' ? 'primary' : ''}`} onClick={() => openShare('all')} title={t('Choisir qui voit tous vos moments, sur tous les événements')}><Share2 size={12} /> {t('Partager tous mes moments')}</button>
        </div>
      )}
      {shareOpen && (
        <div className="event-share" role="group" aria-label={t('Partage')}>
          <div className="event-share-title">
            {shareOpen === 'all' ? t('Personnes qui voient tous vos moments (tous les événements)') : t('Personnes qui voient ce moment')}
            {isAdmin ? '' : ` — ${t('les administrateurs voient aussi les moments partagés')}`}
          </div>
          <div className="explorer-share-list compact">
            {directory === null && <div className="event-hint">{t('Chargement…')}</div>}
            {directory?.length === 0 && <div className="event-hint">{t('Aucun autre compte.')}</div>}
            {directory?.map((person) => (
              <label key={person.id} className="explorer-share-row">
                <input type="checkbox" checked={shareDraft.has(person.id)} onChange={() => setShareDraft((draft) => { const next = new Set(draft); if (next.has(person.id)) next.delete(person.id); else next.add(person.id); return next; })} />
                <span><strong>{person.name}</strong> <span className="explorer-share-username">{person.username}</span></span>
              </label>
            ))}
          </div>
          <div className="event-share-actions">
            <button type="button" className="explorer-btn" onClick={() => setShareOpen(null)}>{t('Annuler')}</button>
            <button type="button" className="explorer-btn primary" disabled={busy} onClick={saveShare}>{busy ? t('Enregistrement…') : t('Enregistrer le partage')}</button>
          </div>
        </div>
      )}
      {saveError && <div className="explorer-error">{saveError}</div>}
      {shown.length > 0 && (
        <ol className="event-moments" aria-label={t('Déroulé de l’événement')}>
          {shown.map((moment) => {
            const meta = momentMeta(settings, moment.kind);
            const item = moment.contribution;
            const canRemove = moment.official ? Boolean(onSaveMoments) : Boolean(item && (item.mine || isAdmin));
            return (
              <li
                key={moment.key}
                className={`${hovered === moment.key ? 'active' : ''} ${moment.official ? '' : 'contribution'} ${meta.minor ? 'minor' : ''}`}
                style={{ borderLeftColor: meta.color }}
                onMouseEnter={() => setHovered(moment.key)} onMouseLeave={() => setHovered(null)} onFocus={() => setHovered(moment.key)} onBlur={() => setHovered(null)} tabIndex={0}
              >
                <span className="event-moment-time">{timeOnly.format(new Date(moment.time))}</span>
                <span className="event-moment-kind" style={{ color: meta.color }}>{momentTitle(settings, moment).split(' · ').slice(0, -1).join(' · ')}</span>
                {moment.source && <MomentSource source={moment.source} />}
                {item && <span className="event-moment-author">{item.mine ? `${t('moi')} · ${shareSummary(item)}` : item.name}</span>}
                {item?.mine && <button type="button" className="explorer-icon-btn event-moment-action" onClick={() => openShare(item.id)} disabled={busy} aria-label={t('Partager ce moment')} title={t('Partager ce moment')}><Share2 size={12} /></button>}
                {item && isAdmin && <button type="button" className="event-moment-promote" onClick={() => promote(item)} disabled={busy} title={t('Ajouter aux moments officiels de la fiche')}>{t('Officialiser')}</button>}
                {canRemove && <button type="button" className="explorer-icon-btn event-moment-remove" onClick={() => removeMoment(moment)} disabled={busy} aria-label={t('Supprimer ce moment')} title={t('Supprimer ce moment')}><Trash2 size={12} /></button>}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
};

// Informations d'une fiche (onglet Événements). La méthodologie de la collecte (collectes, mots-clés,
// remarques) n'est pas affichée : elle reste dans la fiche, modifiable dans le formulaire.
export const EventDetails: React.FC<{ sheet: EventSheet; settings: AppSettings }> = ({ sheet, settings }) => {
  const type = eventTypeOf(settings, sheet.type);
  return (
    <div className="event-details">
      <section>
        <h4>{t('Informations')}</h4>
        <dl className="event-sheet-facts">
          <dt>{t('Type')}</dt><dd>{t(type.label)}</dd>
          {sheet.stage && <><dt>{t('Étape')}</dt><dd>{sheet.stage}</dd></>}
          {sheet.teams.length > 0 && <><dt>{t(type.participants_label)}</dt><dd>{sheet.teams.join(' – ')}</dd></>}
          {sheet.venue && <><dt>{t('Lieu')}</dt><dd>{sheet.venue}</dd></>}
          {sheet.kickoff_at && <><dt>{t(type.start_label)}</dt><dd>{dateTime.format(new Date(sheet.kickoff_at))} {t('(heure locale)')}</dd></>}
          {sheet.score && <><dt>{t(type.result_label)}</dt><dd>{sheet.score}</dd></>}
        </dl>
        {sheet.summary && <p className="event-sheet-summary">{sheet.summary}</p>}
      </section>
      <div className="event-sheet-source">
        {sheet.customized && sheet.updated_at ? (sheet.updated_by ? t('Modifiée le {date} par {user}', { date: dateTime.format(new Date(sheet.updated_at)), user: sheet.updated_by }) : t('Modifiée le {date}', { date: dateTime.format(new Date(sheet.updated_at)) })) : sheet.source ? t(sheet.source) : t('Fiche pas encore renseignée.')}
      </div>
    </div>
  );
};

const emptyMoment = (kind: string): EventMoment => ({ time: '', kind, minute: '', team: '', label: '', source: '' });

// Heure approchée d'après la minute écoulée depuis le début (+ 15 min de pause après la 45e pour un match).
function timeFromMinute(start: string | null, minute: string, withHalftime: boolean) {
  const match = /^(\d+)(?:\s*\+\s*(\d+))?/.exec(minute.trim());
  if (!start || !match) return '';
  const played = Number(match[1]) + Number(match[2] || 0);
  const pause = withHalftime && Number(match[1]) > 45 ? 15 : 0;
  return new Date(Date.parse(start) + (played + pause) * 60000).toISOString();
}

// Formulaire de modification d'une fiche (administrateurs).
export const EventSheetEditor: React.FC<{ sheet: EventSheet; settings: AppSettings; saving: boolean; error: string | null; onSave: (sheet: EventSheet) => void; onClose: () => void }> = ({ sheet, settings, saving, error, onSave, onClose }) => {
  const [draft, setDraft] = useState<EventSheet>(() => ({ ...sheet, teams: [...sheet.teams], moments: sheet.moments.map((moment) => ({ ...moment })) }));
  const type = eventTypeOf(settings, draft.type);
  const sport = type.moment_kinds.includes('kickoff');
  // Moments proposés : ceux du type, plus ceux déjà présents dans la fiche.
  const kinds = momentKindsFor(type, draft.moments);
  const set = <K extends keyof EventSheet>(key: K, value: EventSheet[K]) => setDraft((current) => ({ ...current, [key]: value }));
  const setMoment = (index: number, patch: Partial<EventMoment>) => setDraft((current) => ({
    ...current,
    moments: current.moments.map((moment, position) => {
      if (position !== index) return moment;
      const next = { ...moment, ...patch };
      // Minute saisie : l'heure est déduite du début tant qu'elle n'a pas été choisie à la main.
      const automatic = !moment.time || moment.time === timeFromMinute(current.kickoff_at, moment.minute, sport);
      if (patch.minute !== undefined && automatic) next.time = timeFromMinute(current.kickoff_at, patch.minute, sport);
      return next;
    }),
  }));
  const setParticipant = (index: number, value: string) => set('teams', draft.teams.map((team, position) => (position === index ? value : team)));
  const participants = draft.teams.filter(Boolean);

  return (
    <div className="explorer-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="explorer-modal event-editor" role="dialog" aria-modal="true" aria-labelledby="event-editor-title">
        <div className="explorer-modal-head">
          <h2 id="event-editor-title">{t('Fiche : {title}', { title: sheet.title || sheet.event })}</h2>
          <button type="button" className="explorer-btn" onClick={onClose} aria-label={t('Fermer')}><X size={14} /></button>
        </div>
        <form className="explorer-modal-body event-editor-form" onSubmit={(event) => { event.preventDefault(); onSave({ ...draft, teams: draft.teams.filter(Boolean), moments: draft.moments.filter((moment) => moment.time) }); }}>
          <div className="event-editor-grid">
            <label>{t('Type d’événement')}
              <select value={draft.type} onChange={(event) => set('type', event.target.value)}>
                {!settings.event_types.some((item) => item.id === draft.type) && <option value={draft.type}>{draft.type}</option>}
                {settings.event_types.map((item) => <option key={item.id} value={item.id}>{t(item.label)}</option>)}
              </select>
            </label>
            <label>{t('Titre')}<input value={draft.title} onChange={(event) => set('title', event.target.value)} placeholder={t('Ex. France – Angleterre, Grève du 5 décembre')} /></label>
            <label>{t('Étape')}<input value={draft.stage} onChange={(event) => set('stage', event.target.value)} placeholder={t('Ex. demi-finale, premier tour, journée 2')} /></label>
            <label>{t('Lieu')}<input value={draft.venue} onChange={(event) => set('venue', event.target.value)} /></label>
            <label>{t(type.start_label)} {t('(heure locale)')}<input type="datetime-local" value={toLocalInput(draft.kickoff_at)} onChange={(event) => set('kickoff_at', fromLocalInput(event.target.value) || null)} /></label>
            <label>{t(type.result_label)}<input value={draft.score} onChange={(event) => set('score', event.target.value)} /></label>
            <div className="wide event-editor-participants">
              <span>{t(type.participants_label)}</span>
              {draft.teams.map((team, index) => (
                <span key={index} className="event-editor-participant">
                  <input value={team} onChange={(event) => setParticipant(index, event.target.value)} aria-label={`${t(type.participants_label)} ${index + 1}`} />
                  <button type="button" className="explorer-icon-btn" onClick={() => set('teams', draft.teams.filter((_, position) => position !== index))} aria-label={t('Retirer')}><Trash2 size={12} /></button>
                </span>
              ))}
              <button type="button" className="explorer-btn" onClick={() => set('teams', [...draft.teams, ''])}><Plus size={12} /> {t('Ajouter')}</button>
            </div>
            <label className="wide">{t('Résumé')}<textarea rows={3} value={draft.summary} onChange={(event) => set('summary', event.target.value)} /></label>
          </div>

          <h3>{t('Déroulé')}</h3>
          <p className="event-editor-help">
            {t('Une ligne par moment. En saisissant la minute écoulée depuis le {start} sur une ligne sans heure, l’heure est calculée', { start: t(type.start_label).toLowerCase() })}
            {sport ? ` ${t('(avec 15 min de pause après la 45e)')}` : ''} {t(': ajustez-la si besoin.')}
          </p>
          <div className="event-editor-moments">
            {draft.moments.map((moment, index) => (
              <div key={index} className="event-editor-moment">
                <select aria-label={t('Type de moment')} value={moment.kind} onChange={(event) => setMoment(index, { kind: event.target.value })}>
                  <KindOptions kinds={kinds} settings={settings} />
                </select>
                <input aria-label={t('Minute')} className="minute" value={moment.minute} onChange={(event) => setMoment(index, { minute: event.target.value })} placeholder={t('min.')} />
                <input aria-label={t('Heure')} type="datetime-local" value={toLocalInput(moment.time)} onChange={(event) => setMoment(index, { time: fromLocalInput(event.target.value) })} />
                <select aria-label={t(type.participants_label)} value={moment.team} onChange={(event) => setMoment(index, { team: event.target.value })}>
                  <option value="">—</option>
                  {moment.team && !participants.includes(moment.team) && <option value={moment.team}>{moment.team}</option>}
                  {participants.map((team) => <option key={team} value={team}>{team}</option>)}
                </select>
                <input aria-label={t('Description')} className="label" value={moment.label} onChange={(event) => setMoment(index, { label: event.target.value })} placeholder={t('Description')} />
                <input aria-label={t('Source (facultatif)')} className="source" value={moment.source || ''} onChange={(event) => setMoment(index, { source: event.target.value })} placeholder={t('Source (facultatif)')} title={t('Lien ou nom de la source (ex. ESPN, Le Monde)')} maxLength={500} />
                <button type="button" className="explorer-btn danger" onClick={() => set('moments', draft.moments.filter((_, position) => position !== index))} aria-label={t('Supprimer ce moment')}><Trash2 size={12} /></button>
              </div>
            ))}
            <button type="button" className="explorer-btn" onClick={() => set('moments', [...draft.moments, emptyMoment(defaultKind(kinds))])}><Plus size={12} /> {t('Ajouter un moment')}</button>
          </div>

          <h3>{t('Méthodologie de la collecte')}</h3>
          <div className="event-editor-grid">
            <label className="wide">{t('Collectes')}<textarea rows={2} value={draft.collections} onChange={(event) => set('collections', event.target.value)} /></label>
            <label className="wide">{t('Mots-clés')}<textarea rows={3} value={draft.keywords} onChange={(event) => set('keywords', event.target.value)} /></label>
            <label className="wide">{t('Remarques')}<textarea rows={3} value={draft.notes} onChange={(event) => set('notes', event.target.value)} /></label>
          </div>

          {error && <div className="explorer-error">{error}</div>}
          <div className="event-editor-footer">
            <button type="button" className="explorer-btn" onClick={onClose}>{t('Annuler')}</button>
            <button type="submit" className="explorer-btn primary" disabled={saving}>{saving ? t('Enregistrement…') : t('Enregistrer la fiche')}</button>
          </div>
        </form>
      </div>
    </div>
  );
};
