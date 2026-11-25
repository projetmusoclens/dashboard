import React, { useEffect, useMemo, useState } from 'react';
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Plus, Trash2, X } from 'lucide-react';
import api from '../services/api';
import { AppSettings, Collection, EventMoment, EventMomentKind, EventSheet, EventTypeDefinition, QueryParams, TimelineResponse } from '../types';
import { fmtNum } from '../utils/format';
import { eventTypeOf, useAppData } from './AppData';

// Fiches des événements de collecte (match, manifestation, élection…) : courbe resserrée sur l'événement
// avec son déroulé, détails de la fiche, formulaire de modification (administrateurs). Les libellés
// (participants, résultat, début) et les moments proposés dépendent du type d'événement (réglages).

interface MomentMeta { label: string; icon: string; color: string }

// Types de moments connus ; les administrateurs peuvent en ajouter dans les réglages (momentMeta).
export const MOMENT_KINDS: Record<EventMomentKind, MomentMeta> = {
  start: { label: 'Début', icon: '▶', color: '#1d9e75' },
  speech: { label: 'Prise de parole', icon: '❝', color: '#2a78d6' },
  highlight: { label: 'Temps fort', icon: '★', color: '#e5a00d' },
  incident: { label: 'Incident', icon: '⚠', color: '#e34948' },
  intervention: { label: 'Intervention', icon: '⛨', color: '#7a4fd0' },
  announcement: { label: 'Annonce', icon: '◆', color: '#2a78d6' },
  media: { label: 'Couverture médiatique', icon: '◫', color: '#73726c' },
  kickoff: { label: 'Coup d’envoi', icon: '▶', color: '#1d9e75' },
  goal: { label: 'But', icon: '⚽', color: '#e34948' },
  penalty: { label: 'Penalty', icon: '◎', color: '#e34948' },
  yellow_card: { label: 'Carton jaune', icon: '▮', color: '#e5a00d' },
  red_card: { label: 'Carton rouge', icon: '▮', color: '#c62828' },
  substitution: { label: 'Remplacement', icon: '⇄', color: '#2a78d6' },
  var: { label: 'VAR', icon: '▣', color: '#7a4fd0' },
  halftime: { label: 'Mi-temps', icon: '‖', color: '#73726c' },
  second_half: { label: 'Reprise', icon: '▶', color: '#73726c' },
  extra_time: { label: 'Prolongation', icon: '+', color: '#73726c' },
  shootout: { label: 'Tirs au but', icon: '◉', color: '#e34948' },
  end: { label: 'Fin', icon: '■', color: '#1d9e75' },
  other: { label: 'Autre', icon: '•', color: '#73726c' },
};

const dateTime = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const timeOnly = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' });
const dayTime = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });

// Champ datetime-local (heure locale) ⇄ ISO (UTC).
const toLocalInput = (iso: string | null) => {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};
const fromLocalInput = (value: string) => (value ? new Date(value).toISOString() : '');

// Libellé, icône et couleur d'un type de moment : connu, ajouté dans les réglages, ou inconnu (retiré depuis).
const CUSTOM_COLOR = '#0f7b8a';
export function momentMeta(settings: AppSettings, kind: string): MomentMeta {
  const known = (MOMENT_KINDS as Record<string, MomentMeta>)[kind];
  if (known) return known;
  const custom = settings.custom_moment_kinds.find((item) => item.id === kind);
  return custom ? { label: custom.label, icon: custom.icon, color: CUSTOM_COLOR } : { label: kind === 'other' ? 'Autre' : kind, icon: '•', color: MOMENT_KINDS.other.color };
}

// Types proposés pour le déroulé d'une fiche : ceux de son type d'événement, plus ceux déjà présents.
export const momentKindsFor = (type: EventTypeDefinition, moments: EventMoment[]) => Array.from(new Set([...type.moment_kinds, ...moments.map((moment) => moment.kind)]));
const defaultKind = (kinds: string[]) => kinds.find((kind) => kind !== 'start' && kind !== 'kickoff') || 'other';

// Description sans répétition : « But (23′) · France · Mbappé · 18 juil., 21:23 ».
export const momentTitle = (settings: AppSettings, moment: EventMoment) => {
  const kind = momentMeta(settings, moment.kind).label;
  return [
    `${kind}${moment.minute ? ` (${moment.minute}′)` : ''}`,
    moment.team,
    moment.label !== kind ? moment.label : '',
    dayTime.format(new Date(moment.time)),
  ].filter(Boolean).join(' · ');
};
const momentShort = (settings: AppSettings, moment: EventMoment) => `${momentMeta(settings, moment.kind).icon}${moment.minute ? ` ${moment.minute}′` : ''}`;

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

// Courbe des posts de l'événement, resserrée sur sa fenêtre, avec ses moments et leur liste.
// onSaveMoments (administrateurs) : ajout d'un moment (bouton ou clic sur la courbe) et suppression ;
// renvoie un message d'erreur, ou null une fois la fiche enregistrée.
export const EventTimeline: React.FC<{ sheet: EventSheet; collections: Collection[]; filters: QueryParams; onSaveMoments?: (moments: EventMoment[]) => Promise<string | null> }> = ({ sheet, collections, filters, onSaveMoments }) => {
  const { settings } = useAppData();
  const [adding, setAdding] = useState<EventMoment | null>(null);
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const type = eventTypeOf(settings, sheet.type);
  const kinds = momentKindsFor(type, sheet.moments);
  const sport = type.moment_kinds.includes('kickoff');
  const [timeline, setTimeline] = useState<TimelineResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [hovered, setHovered] = useState<number | null>(null);
  const span = eventWindow(sheet);
  const filtersKey = JSON.stringify(filters);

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

  useEffect(() => { setAdding(null); setSaveError(null); }, [sheet.event]);

  const startAdding = (time = '') => { setSaveError(null); setAdding({ ...emptyMoment(defaultKind(kinds)), time }); };
  const persist = async (moments: EventMoment[]) => {
    if (!onSaveMoments) return false;
    setBusy(true);
    const failure = await onSaveMoments(moments);
    setBusy(false);
    setSaveError(failure);
    return !failure;
  };
  const addMoment = async () => {
    if (adding?.time && await persist([...sheet.moments, adding])) setAdding(null);
  };
  const removeMoment = async (index: number) => {
    const moment = sheet.moments[index];
    if (window.confirm(`Supprimer le moment « ${momentTitle(settings, moment)} » ?`)) await persist(sheet.moments.filter((_, position) => position !== index));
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
  const domain: [number, number] | ['dataMin', 'dataMax'] = span ? [span.start, span.end] : ['dataMin', 'dataMax'];
  const moments = sheet.moments.map((moment, index) => ({ ...moment, index, ts: Date.parse(moment.time) }));

  return (
    <div className="event-timeline">
      {!params && <div className="event-empty">Aucun post importé pour cet événement.</div>}
      {params && !span && <div className="event-hint">Pas encore de début ni de déroulé : la courbe couvre toute la collecte de cet événement.</div>}
      {params && (loading && !points.length ? (
        <div className="event-empty">Chargement de la courbe…</div>
      ) : points.length === 0 ? (
        <div className="event-empty">Aucun post daté pour cet événement avec ces filtres.</div>
      ) : (
        <ResponsiveContainer width="100%" height={260}>
          <LineChart
            data={points}
            margin={{ top: 22, right: 12, left: 0, bottom: 0 }}
            className={onSaveMoments ? 'event-chart-editable' : undefined}
            onClick={onSaveMoments ? (state: any) => {
              // Heure du point survolé (tranche de la courbe) : libellé actif, sinon index du point.
              const ts = Number(state?.activeLabel ?? points[Number(state?.activeTooltipIndex ?? state?.activeIndex)]?.ts);
              if (Number.isFinite(ts)) startAdding(new Date(ts).toISOString());
            } : undefined}
          >
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
            <XAxis dataKey="ts" type="number" scale="time" domain={domain} allowDataOverflow tickFormatter={(value) => (span ? timeOnly : dayTime).format(new Date(Number(value)))} tick={{ fontSize: 11, fill: 'var(--text-muted)' }} minTickGap={40} />
            <YAxis tick={{ fontSize: 11, fill: 'var(--text-muted)' }} tickFormatter={fmtNum} width={44} allowDecimals={false} />
            <Tooltip
              labelFormatter={(value) => dayTime.format(new Date(Number(value)))}
              formatter={(value) => [`${fmtNum(Number(value))} posts`, `par tranche de ${timeline?.bucket_minutes || 1} min`]}
              contentStyle={{ background: 'var(--card-bg)', border: '1px solid var(--border)', borderRadius: 8, fontSize: 12 }}
            />
            {moments.map((moment) => (
              <ReferenceLine
                key={moment.index}
                x={moment.ts}
                stroke={momentMeta(settings, moment.kind).color}
                strokeWidth={hovered === moment.index ? 2.5 : 1}
                strokeDasharray={hovered === moment.index ? undefined : '4 3'}
                ifOverflow="hidden"
                label={{ value: momentShort(settings, moment), position: 'top', fontSize: 11, fill: momentMeta(settings, moment.kind).color }}
              />
            ))}
            {Number.isFinite(addingTs) && <ReferenceLine x={addingTs} stroke="var(--accent)" strokeWidth={2} ifOverflow="hidden" label={{ value: 'nouveau', position: 'top', fontSize: 11, fill: 'var(--accent)' }} />}
            <Line type="monotone" dataKey="total" name="Posts" stroke="#1d9e75" strokeWidth={2} dot={false} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      ))}
      {onSaveMoments && (
        adding ? (
          <div className="event-moment-form" role="group" aria-label="Nouveau moment">
            <select aria-label="Type de moment" value={adding.kind} onChange={(event) => setAddingField({ kind: event.target.value })}>
              {kinds.map((kind) => { const meta = momentMeta(settings, kind); return <option key={kind} value={kind}>{meta.icon} {meta.label}</option>; })}
            </select>
            {sheet.kickoff_at && <input aria-label="Minute" className="minute" value={adding.minute} onChange={(event) => setAddingField({ minute: event.target.value })} placeholder="min." title={`Minutes écoulées depuis le ${type.start_label.toLowerCase()} : l’heure est calculée`} />}
            <input aria-label="Heure" type="datetime-local" value={toLocalInput(adding.time)} onChange={(event) => setAddingField({ time: fromLocalInput(event.target.value) })} />
            {sheet.teams.length > 0 && (
              <select aria-label={type.participants_label} value={adding.team} onChange={(event) => setAddingField({ team: event.target.value })}>
                <option value="">{type.participants_label} —</option>
                {sheet.teams.map((team) => <option key={team} value={team}>{team}</option>)}
              </select>
            )}
            <input aria-label="Description" className="label" value={adding.label} onChange={(event) => setAddingField({ label: event.target.value })} placeholder="Description" />
            <button type="button" className="explorer-btn primary" onClick={addMoment} disabled={!adding.time || busy}>{busy ? 'Enregistrement…' : 'Ajouter'}</button>
            <button type="button" className="explorer-btn" onClick={() => setAdding(null)}>Annuler</button>
          </div>
        ) : (
          <div className="event-moment-add">
            <button type="button" className="explorer-btn" onClick={() => startAdding()}><Plus size={12} /> Ajouter un moment</button>
            {points.length > 0 && <span className="event-hint">ou cliquez sur la courbe à l’heure du moment</span>}
          </div>
        )
      )}
      {saveError && <div className="explorer-error">{saveError}</div>}
      {sheet.moments.length > 0 && (
        <ol className="event-moments" aria-label="Déroulé de l’événement">
          {moments.map((moment) => {
            const meta = momentMeta(settings, moment.kind);
            return (
              <li key={moment.index} className={hovered === moment.index ? 'active' : ''} onMouseEnter={() => setHovered(moment.index)} onMouseLeave={() => setHovered(null)} onFocus={() => setHovered(moment.index)} onBlur={() => setHovered(null)} tabIndex={0}>
                <span className="event-moment-time">{timeOnly.format(new Date(moment.time))}</span>
                <span className="event-moment-icon" style={{ color: meta.color }}>{meta.icon}</span>
                <span>{momentTitle(settings, moment).split(' · ').slice(0, -1).join(' · ')}</span>
                {onSaveMoments && <button type="button" className="explorer-icon-btn event-moment-remove" onClick={() => removeMoment(moment.index)} disabled={busy} aria-label="Supprimer ce moment" title="Supprimer ce moment"><Trash2 size={12} /></button>}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
};

// Informations et méthodologie d'une fiche (onglet Événements).
export const EventDetails: React.FC<{ sheet: EventSheet; settings: AppSettings }> = ({ sheet, settings }) => {
  const type = eventTypeOf(settings, sheet.type);
  return (
    <div className="event-details">
      <section>
        <h4>Informations</h4>
        <dl className="event-sheet-facts">
          <dt>Type</dt><dd>{type.label}</dd>
          {sheet.stage && <><dt>Étape</dt><dd>{sheet.stage}</dd></>}
          {sheet.teams.length > 0 && <><dt>{type.participants_label}</dt><dd>{sheet.teams.join(' – ')}</dd></>}
          {sheet.venue && <><dt>Lieu</dt><dd>{sheet.venue}</dd></>}
          {sheet.kickoff_at && <><dt>{type.start_label}</dt><dd>{dateTime.format(new Date(sheet.kickoff_at))} (heure locale)</dd></>}
          {sheet.score && <><dt>{type.result_label}</dt><dd>{sheet.score}</dd></>}
        </dl>
        {sheet.summary && <p className="event-sheet-summary">{sheet.summary}</p>}
      </section>
      {(sheet.collections || sheet.keywords || sheet.notes) && (
        <section>
          <h4>Méthodologie de la collecte</h4>
          <dl className="event-sheet-facts">
            {sheet.collections && <><dt>Collectes</dt><dd>{sheet.collections}</dd></>}
            {sheet.keywords && <><dt>Mots-clés</dt><dd>{sheet.keywords}</dd></>}
            {sheet.notes && <><dt>Remarques</dt><dd>{sheet.notes}</dd></>}
          </dl>
        </section>
      )}
      <div className="event-sheet-source">
        {sheet.customized && sheet.updated_at ? `Modifiée le ${dateTime.format(new Date(sheet.updated_at))}${sheet.updated_by ? ` par ${sheet.updated_by}` : ''}` : sheet.source || 'Fiche pas encore renseignée.'}
      </div>
    </div>
  );
};

const emptyMoment = (kind: string): EventMoment => ({ time: '', kind, minute: '', team: '', label: '' });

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
          <h2 id="event-editor-title">Fiche : {sheet.title || sheet.event}</h2>
          <button type="button" className="explorer-btn" onClick={onClose} aria-label="Fermer"><X size={14} /></button>
        </div>
        <form className="explorer-modal-body event-editor-form" onSubmit={(event) => { event.preventDefault(); onSave({ ...draft, teams: draft.teams.filter(Boolean), moments: draft.moments.filter((moment) => moment.time) }); }}>
          <div className="event-editor-grid">
            <label>Type d’événement
              <select value={draft.type} onChange={(event) => set('type', event.target.value)}>
                {!settings.event_types.some((item) => item.id === draft.type) && <option value={draft.type}>{draft.type}</option>}
                {settings.event_types.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
              </select>
            </label>
            <label>Titre<input value={draft.title} onChange={(event) => set('title', event.target.value)} placeholder="Ex. France – Angleterre, Grève du 5 décembre" /></label>
            <label>Étape<input value={draft.stage} onChange={(event) => set('stage', event.target.value)} placeholder="Ex. demi-finale, premier tour, journée 2" /></label>
            <label>Lieu<input value={draft.venue} onChange={(event) => set('venue', event.target.value)} /></label>
            <label>{type.start_label} (heure locale)<input type="datetime-local" value={toLocalInput(draft.kickoff_at)} onChange={(event) => set('kickoff_at', fromLocalInput(event.target.value) || null)} /></label>
            <label>{type.result_label}<input value={draft.score} onChange={(event) => set('score', event.target.value)} /></label>
            <div className="wide event-editor-participants">
              <span>{type.participants_label}</span>
              {draft.teams.map((team, index) => (
                <span key={index} className="event-editor-participant">
                  <input value={team} onChange={(event) => setParticipant(index, event.target.value)} aria-label={`${type.participants_label} ${index + 1}`} />
                  <button type="button" className="explorer-icon-btn" onClick={() => set('teams', draft.teams.filter((_, position) => position !== index))} aria-label="Retirer"><Trash2 size={12} /></button>
                </span>
              ))}
              <button type="button" className="explorer-btn" onClick={() => set('teams', [...draft.teams, ''])}><Plus size={12} /> Ajouter</button>
            </div>
            <label className="wide">Résumé<textarea rows={3} value={draft.summary} onChange={(event) => set('summary', event.target.value)} /></label>
          </div>

          <h3>Déroulé</h3>
          <p className="event-editor-help">
            Une ligne par moment. En saisissant la minute écoulée depuis le {type.start_label.toLowerCase()} sur une ligne sans heure, l’heure est calculée
            {sport ? ' (avec 15 min de pause après la 45e)' : ''} : ajustez-la si besoin.
          </p>
          <div className="event-editor-moments">
            {draft.moments.map((moment, index) => (
              <div key={index} className="event-editor-moment">
                <select aria-label="Type de moment" value={moment.kind} onChange={(event) => setMoment(index, { kind: event.target.value })}>
                  {kinds.map((kind) => { const meta = momentMeta(settings, kind); return <option key={kind} value={kind}>{meta.icon} {meta.label}</option>; })}
                </select>
                <input aria-label="Minute" className="minute" value={moment.minute} onChange={(event) => setMoment(index, { minute: event.target.value })} placeholder="min." />
                <input aria-label="Heure" type="datetime-local" value={toLocalInput(moment.time)} onChange={(event) => setMoment(index, { time: fromLocalInput(event.target.value) })} />
                <select aria-label={type.participants_label} value={moment.team} onChange={(event) => setMoment(index, { team: event.target.value })}>
                  <option value="">—</option>
                  {moment.team && !participants.includes(moment.team) && <option value={moment.team}>{moment.team}</option>}
                  {participants.map((team) => <option key={team} value={team}>{team}</option>)}
                </select>
                <input aria-label="Description" className="label" value={moment.label} onChange={(event) => setMoment(index, { label: event.target.value })} placeholder="Description" />
                <button type="button" className="explorer-btn danger" onClick={() => set('moments', draft.moments.filter((_, position) => position !== index))} aria-label="Supprimer ce moment"><Trash2 size={12} /></button>
              </div>
            ))}
            <button type="button" className="explorer-btn" onClick={() => set('moments', [...draft.moments, emptyMoment(defaultKind(kinds))])}><Plus size={12} /> Ajouter un moment</button>
          </div>

          <h3>Méthodologie de la collecte</h3>
          <div className="event-editor-grid">
            <label className="wide">Collectes<textarea rows={2} value={draft.collections} onChange={(event) => set('collections', event.target.value)} /></label>
            <label className="wide">Mots-clés<textarea rows={3} value={draft.keywords} onChange={(event) => set('keywords', event.target.value)} /></label>
            <label className="wide">Remarques<textarea rows={3} value={draft.notes} onChange={(event) => set('notes', event.target.value)} /></label>
          </div>

          {error && <div className="explorer-error">{error}</div>}
          <div className="event-editor-footer">
            <button type="button" className="explorer-btn" onClick={onClose}>Annuler</button>
            <button type="submit" className="explorer-btn primary" disabled={saving}>{saving ? 'Enregistrement…' : 'Enregistrer la fiche'}</button>
          </div>
        </form>
      </div>
    </div>
  );
};
