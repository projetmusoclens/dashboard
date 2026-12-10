import React, { useMemo, useState } from 'react';
import { PanelLeftClose, PanelLeftOpen, PencilLine, RotateCcw } from 'lucide-react';
import api from '../services/api';
import { Collection, EventMoment, EventSheet, QueryParams } from '../types';
import { fmtNum } from '../utils/format';
import { eventDate, eventLabel, groupByEvent } from '../utils/events';
import { usePersistentFlag } from '../utils/layout';
import { useAuth } from './AuthGate';
import { eventTypeOf, useAppData, useEventTitles } from './AppData';
import { emptySheet, EventDetails, EventSheetEditor, EventTimeline } from './EventSheets';

// Onglet « Événements » : la liste des événements de la collecte et, pour l'événement choisi, sa courbe
// resserrée avec son déroulé, ses informations et la méthodologie de la collecte. Lecture pour tous,
// modification de la fiche par les administrateurs ; chacun peut ajouter ses propres moments (contributions).

const dateTime = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });

interface EventEntry { event: string; label: string; count: number; firstAt: string | null; sheet: EventSheet | null }

const EventsTab: React.FC<{ collections: Collection[]; filters: QueryParams }> = ({ collections, filters }) => {
  const { user } = useAuth();
  const { settings, sheets, replaceSheet } = useAppData();
  const titles = useEventTitles();
  const [selected, setSelected] = useState<string | null>(null);
  const [editing, setEditing] = useState<EventSheet | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isAdmin = user.role === 'admin';
  // Liste des événements repliable (préférence gardée) ; repliée d'office sur les écrans étroits.
  const [listOpen, , toggleList] = usePersistentFlag('heimdall-list-events', () => typeof window === 'undefined' || window.innerWidth > 1000);

  // Événements de la sélection (collectes cochées dans le filtre, sinon toutes), puis les fiches sans posts importés.
  const entries = useMemo<EventEntry[]>(() => {
    const chosen = new Set((filters.collectionId || '').split(',').filter(Boolean));
    const withData = groupByEvent(collections, titles)
      .filter((group) => group.event && (!chosen.size || group.collections.some((collection) => chosen.has(collection.id))))
      .map((group) => ({ event: group.event, label: group.label, count: group.count, firstAt: group.firstAt, sheet: sheets.find((sheet) => sheet.event === group.event) || null }));
    const withoutData = chosen.size ? [] : sheets
      .filter((sheet) => !withData.some((entry) => entry.event === sheet.event))
      .map((sheet) => ({ event: sheet.event, label: eventLabel(sheet.event, titles), count: 0, firstAt: sheet.kickoff_at, sheet }));
    return [...withData, ...withoutData];
  }, [collections, filters.collectionId, sheets, titles]);

  const entry = entries.find((item) => item.event === selected) || entries[0];
  const sheet = entry ? entry.sheet || emptySheet(entry.event) : null;
  const type = eventTypeOf(settings, sheet?.type);

  const save = async (next: EventSheet) => {
    setSaving(true);
    setError(null);
    try {
      const result = await api.saveEventSheet(next.event, next);
      replaceSheet(next.event, result.sheet);
      setEditing(null);
    } catch (failure: any) {
      setError(failure.message || String(failure));
    } finally {
      setSaving(false);
    }
  };
  // Ajout ou suppression d'un moment depuis la courbe : la fiche est enregistrée aussitôt.
  const saveMoments = async (moments: EventMoment[]) => {
    if (!sheet) return 'Aucune fiche.';
    try {
      const result = await api.saveEventSheet(sheet.event, { ...sheet, moments });
      replaceSheet(sheet.event, result.sheet);
      return null;
    } catch (failure: any) {
      return `Moment non enregistré : ${failure.message || failure}`;
    }
  };
  const reset = async () => {
    if (!sheet || !window.confirm(`Revenir à la fiche pré-remplie de « ${sheet.title || sheet.event} » ? Les modifications enregistrées seront perdues.`)) return;
    const result = await api.resetEventSheet(sheet.event).catch(() => null);
    if (result) replaceSheet(sheet.event, result.sheet);
  };

  if (!entries.length) return <div className="events-empty">Aucun événement dans la sélection : les événements viennent du champ <code>collection_context.event</code> des posts importés.</div>;

  return (
    <div className={`events-layout ${listOpen ? 'list-open' : 'list-closed'}`}>
      {listOpen && <aside className="events-list" aria-label="Événements">
        {entries.map((item) => {
          const itemType = eventTypeOf(settings, item.sheet?.type);
          return (
            <button key={item.event} type="button" className={`events-item ${entry && item.event === entry.event ? 'active' : ''} ${item.count ? '' : 'no-data'}`} onClick={() => setSelected(item.event)}>
              <span className="events-item-title">{item.label}</span>
              <span className="events-item-meta">
                {[itemType.label, eventDate(item.firstAt), item.count ? `${fmtNum(item.count)} posts` : 'aucun post importé'].filter(Boolean).join(' · ')}
              </span>
              {item.sheet?.score && <span className="events-item-result">{item.sheet.score}</span>}
            </button>
          );
        })}
      </aside>}

      {entry && sheet && (
        <section className="events-main">
          <div className="events-head">
            <button type="button" className="explorer-btn events-list-toggle" aria-expanded={listOpen} onClick={toggleList} title={listOpen ? 'Replier la liste des événements' : 'Afficher la liste des événements'}>
              {listOpen ? <PanelLeftClose size={13} /> : <PanelLeftOpen size={13} />} Liste
            </button>
            <div className="events-head-main">
              {!listOpen && (
                <select className="events-picker" aria-label="Événement" value={entry.event} onChange={(event) => setSelected(event.target.value)}>
                  {entries.map((item) => <option key={item.event} value={item.event}>{item.label}{item.count ? '' : ' (aucun post)'}</option>)}
                </select>
              )}
              <h2 className="events-title">{sheet.title || entry.label}{sheet.score && <span className="event-score">{sheet.score}</span>}</h2>
              <div className="event-meta">{[type.label, sheet.stage, sheet.kickoff_at ? dateTime.format(new Date(sheet.kickoff_at)) : '', sheet.venue].filter(Boolean).join(' · ')}</div>
            </div>
            {isAdmin && (
              <div className="event-actions">
                {sheet.customized && <button type="button" className="explorer-btn" onClick={reset} title="Revenir à la fiche pré-remplie"><RotateCcw size={12} /> Fiche pré-remplie</button>}
                <button type="button" className="explorer-btn primary" onClick={() => { setError(null); setEditing(sheet); }}>
                  <PencilLine size={12} /> {entry.sheet ? 'Modifier la fiche' : 'Créer la fiche'}
                </button>
              </div>
            )}
          </div>
          <div className="events-card">
            <h3 className="events-section-title">Déroulé <span>volume de posts et moments clés</span></h3>
            <EventTimeline sheet={sheet} collections={collections} filters={filters} onSaveMoments={isAdmin ? saveMoments : undefined} onSheetChange={(next) => replaceSheet(next.event, next)} />
          </div>
          <div className="events-card">
            <EventDetails sheet={sheet} settings={settings} />
          </div>
        </section>
      )}

      {editing && <EventSheetEditor sheet={editing} settings={settings} saving={saving} error={error} onSave={save} onClose={() => setEditing(null)} />}
    </div>
  );
};

export default EventsTab;
