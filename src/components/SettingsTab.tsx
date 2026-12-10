import React, { useEffect, useRef, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import api from '../services/api';
import { AppSettings, CustomDimension, CustomMomentKind, EventTypeDefinition, VocabularyItem } from '../types';
import { useAppData } from './AppData';
import { MOMENT_KINDS, momentMeta } from './EventSheets';
import { ANNOTATION_TABS } from './AnnotationFields';

// Onglet « Réglages » (administrateurs) : titre du dashboard, listes des dimensions d'annotation et
// types d'événement. Les annotations gardent leurs valeurs si une liste change.

const dateTime = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short' });

// Une ligne par élément : « Libellé », ou « valeur = Libellé » quand la valeur enregistrée diffère du libellé.
const toLines = (list: VocabularyItem[]) => list.map((entry) => (entry.value === entry.label ? entry.label : `${entry.value} = ${entry.label}`)).join('\n');
const fromLines = (text: string): VocabularyItem[] => text.split('\n').map((line) => line.trim()).filter(Boolean).map((line) => {
  const [value, ...label] = line.split(' = ');
  return label.length ? { value: value.trim(), label: label.join(' = ').trim() } : { value: line, label: line };
});

// Identifiant technique tiré d'un libellé (même règle que le serveur) : « Rôle de l'État » → role_de_l_etat.
const slugify = (value: string) => value.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40);

const DIMENSION_KINDS: { value: CustomDimension['kind']; label: string }[] = [
  { value: 'single', label: 'Choix unique (liste)' },
  { value: 'multiple', label: 'Choix multiples (pastilles)' },
  { value: 'text', label: 'Texte libre' },
  { value: 'scale', label: 'Échelle de 1 à 5' },
];
type DimensionDraft = CustomDimension & { optionsText: string };
// Formulaires en cours de saisie, section par section.
interface Drafts { app: AppSettings['app']; lists: Record<string, string>; types: EventTypeDefinition[]; dimensions: DimensionDraft[]; momentKinds: CustomMomentKind[] }
type SettingsUpdate = Partial<Pick<AppSettings, 'app' | 'vocabularies' | 'event_types' | 'custom_dimensions' | 'custom_moment_kinds'>>;
// Brouillons remplacés par les valeurs enregistrées après chaque enregistrement d'une section.
const SECTION_DRAFTS: Record<string, (keyof Drafts)[]> = { app: ['app'], vocabularies: ['lists'], dimensions: ['dimensions'], types: ['types', 'momentKinds'] };
const toDraft = (dimension: CustomDimension): DimensionDraft => ({ ...dimension, optionsText: toLines(dimension.options) });

const SettingsTab: React.FC = () => {
  const { settings, setSettings } = useAppData();
  const [app, setApp] = useState(settings.app);
  const [lists, setLists] = useState<Record<string, string>>({});
  const [types, setTypes] = useState<EventTypeDefinition[]>(settings.event_types);
  const [dimensions, setDimensions] = useState<DimensionDraft[]>(settings.custom_dimensions.map(toDraft));
  const [momentKinds, setMomentKinds] = useState<CustomMomentKind[]>(settings.custom_moment_kinds);
  const [status, setStatus] = useState<{ section: string; message: string; error?: boolean } | null>(null);

  // Formulaires remplis à partir des réglages chargés, et après chaque enregistrement. Les saisies en cours des
  // autres sections (keep) sont conservées : enregistrer ou supprimer dans une section ne les efface pas.
  const keep = useRef<Partial<Drafts> | null>(null);
  useEffect(() => {
    const kept = keep.current || {};
    keep.current = null;
    setApp(kept.app ?? settings.app);
    setLists(kept.lists ?? Object.fromEntries(Object.entries(settings.vocabularies).map(([key, list]) => [key, toLines(list)])));
    setTypes(kept.types ?? settings.event_types);
    setDimensions(kept.dimensions ?? settings.custom_dimensions.map(toDraft));
    setMomentKinds(kept.momentKinds ?? settings.custom_moment_kinds);
  }, [settings]);

  // kept : brouillons à garder après l'enregistrement ; par défaut, tous sauf ceux de la section enregistrée.
  const save = async (section: string, update: SettingsUpdate, message: string, kept?: Partial<Drafts>) => {
    setStatus({ section, message: 'Enregistrement…' });
    const drafts: Partial<Drafts> = { app, lists, types, dimensions, momentKinds };
    (SECTION_DRAFTS[section] || []).forEach((key) => { delete drafts[key]; });
    try {
      const next = await api.saveSettings(update);
      keep.current = kept || drafts;
      setSettings(next);
      setStatus({ section, message });
      return true;
    } catch (error: any) {
      setStatus({ section, message: `Non enregistré : ${error.message || error}`, error: true });
      return false;
    }
  };
  // Suppressions : immédiates (après confirmation) pour un élément déjà enregistré ; un élément pas encore
  // enregistré est simplement retiré du formulaire. Les autres saisies en cours de la section sont gardées.
  const current = (): Drafts => ({ app, lists, types, dimensions, momentKinds });
  const removeDimension = async (index: number) => {
    const target = dimensions[index];
    const rest = dimensions.filter((_, position) => position !== index);
    if (!savedDimension(target.id)) { setDimensions(rest); return; }
    if (!window.confirm(`Supprimer la dimension « ${target.label} » ?\n\nElle disparaît tout de suite du formulaire d’annotation pour toute l’équipe. Les valeurs déjà saisies restent dans les annotations et les exports.`)) return;
    await save('dimensions', { custom_dimensions: settings.custom_dimensions.filter((dimension) => dimension.id !== target.id) }, `Dimension « ${target.label} » supprimée.`, { ...current(), dimensions: rest });
  };
  const removeType = async (index: number) => {
    const target = types[index];
    const rest = types.filter((_, position) => position !== index);
    if (!settings.event_types.some((type) => type.id === target.id)) { setTypes(rest); return; }
    if (!window.confirm(`Supprimer le type « ${target.label} » ?\n\nLes fiches de ce type s’afficheront comme « Autre » jusqu’à ce qu’on leur choisisse un autre type.`)) return;
    await save('types', { event_types: settings.event_types.filter((type) => type.id !== target.id) }, `Type « ${target.label} » supprimé.`, { ...current(), types: rest });
  };
  const removeMomentKind = async (index: number) => {
    const target = momentKinds[index];
    const rest = momentKinds.filter((_, position) => position !== index);
    const withoutKind = (list: EventTypeDefinition[]) => list.map((type) => ({ ...type, moment_kinds: type.moment_kinds.filter((kind) => kind !== target.id) }));
    if (!savedKind(target.id)) { setMomentKinds(rest); setTypes(withoutKind(types)); return; }
    if (!window.confirm(`Supprimer le type de moment « ${target.label || target.id} » ?\n\nIl ne sera plus proposé ; les moments déjà saisis gardent leur place dans les fiches.`)) return;
    await save(
      'types',
      { custom_moment_kinds: settings.custom_moment_kinds.filter((kind) => kind.id !== target.id), event_types: withoutKind(settings.event_types) },
      `Type de moment « ${target.label || target.id} » supprimé.`,
      { ...current(), momentKinds: rest, types: withoutKind(types) },
    );
  };
  const statusOf = (section: string) => (status?.section === section ? <span className={`settings-status ${status.error ? 'error' : ''}`}>{status.message}</span> : null);
  const setType = (index: number, patch: Partial<EventTypeDefinition>) => setTypes((current) => current.map((type, position) => (position === index ? { ...type, ...patch } : type)));
  // Identifiant : déduit du nom tant que la dimension (ou le type de moment) n'est pas enregistrée, figé ensuite.
  const savedDimension = (id: string) => settings.custom_dimensions.some((dimension) => dimension.id === id);
  const setDimension = (index: number, patch: Partial<DimensionDraft>) => setDimensions((current) => current.map((dimension, position) => {
    if (position !== index) return dimension;
    const next = { ...dimension, ...patch };
    if (patch.label !== undefined && !savedDimension(dimension.id)) next.id = slugify(patch.label);
    return next;
  }));
  const savedKind = (id: string) => settings.custom_moment_kinds.some((kind) => kind.id === id);
  const setMomentKind = (index: number, patch: Partial<CustomMomentKind>) => setMomentKinds((current) => current.map((kind, position) => {
    if (position !== index) return kind;
    const next = { ...kind, ...patch };
    if (patch.label !== undefined && !savedKind(kind.id)) next.id = slugify(patch.label);
    return next;
  }));
  // Types de moments proposés dans les types d'événement : connus, puis ajoutés (y compris non encore enregistrés).
  const kindMeta = (kind: string) => momentKinds.find((item) => item.id === kind) || momentMeta(settings, kind);
  const allKinds = [...Object.keys(MOMENT_KINDS), ...momentKinds.map((kind) => kind.id).filter((id) => id && !(id in MOMENT_KINDS))]
    .sort((left, right) => Number(kindMeta(left).minor) - Number(kindMeta(right).minor));

  return (
    <div className="settings">
      <p className="settings-intro">
        Ces réglages valent pour toute l’équipe.{settings.updated_at ? ` Dernière modification le ${dateTime.format(new Date(settings.updated_at))}${settings.updated_by ? ` par ${settings.updated_by}` : ''}.` : ''}
      </p>

      <section className="settings-card">
        <h3>Titre du dashboard</h3>
        <div className="settings-grid">
          <label>Titre<input value={app.title} onChange={(event) => setApp({ ...app, title: event.target.value })} maxLength={80} /></label>
          <label>Sous-titre<input value={app.subtitle} onChange={(event) => setApp({ ...app, subtitle: event.target.value })} maxLength={120} /></label>
        </div>
        <div className="settings-actions">
          {statusOf('app')}
          <button type="button" className="explorer-btn primary" onClick={() => save('app', { app }, 'Titre enregistré.')}>Enregistrer le titre</button>
        </div>
      </section>

      <section className="settings-card">
        <h3>Listes des dimensions d’annotation</h3>
        <p className="settings-help">
          Une valeur par ligne. Pour garder une valeur enregistrée différente du libellé affiché, écrivez « valeur = Libellé ».
          Une liste vidée revient à sa liste par défaut. Les annotations existantes gardent leurs valeurs, même retirées d’une liste.
        </p>
        <div className="settings-lists">
          {Object.keys(settings.vocabularies).map((key) => (
            <label key={key} className="settings-list">
              <span>{settings.vocabulary_labels[key] || key} <em>{fromLines(lists[key] || '').length}</em></span>
              <textarea rows={6} value={lists[key] || ''} onChange={(event) => setLists({ ...lists, [key]: event.target.value })} spellCheck={false} />
            </label>
          ))}
        </div>
        <div className="settings-actions">
          {statusOf('vocabularies')}
          <button type="button" className="explorer-btn primary" onClick={() => save('vocabularies', { vocabularies: Object.fromEntries(Object.entries(lists).map(([key, text]) => [key, fromLines(text)])) }, 'Listes enregistrées.')}>Enregistrer les listes</button>
        </div>
      </section>

      <section className="settings-card">
        <h3>Dimensions personnalisées</h3>
        <p className="settings-help">
          Ajoutez vos propres dimensions d’annotation. Chacune s’affiche dans l’onglet choisi du panneau d’annotation, ou dans son propre onglet,
          apparaît sur les cartes d’annotation et a sa colonne <code>perso_identifiant</code> dans les exports CSV. Supprimer une dimension la retire tout de suite
          du formulaire, mais les valeurs déjà saisies restent dans les annotations et les exports.
        </p>
        <div className="settings-types">
          {dimensions.map((dimension, index) => (
            <div key={index} className="settings-type">
              <div className="settings-grid">
                <label>Nom<input value={dimension.label} onChange={(event) => setDimension(index, { label: event.target.value })} maxLength={80} placeholder="Ex. Rôle de l’État, Registre de langue" /></label>
                <label>Identifiant<input value={dimension.id} disabled title="Déduit du nom ; non modifiable une fois enregistré (il sert de clé dans les annotations)" /></label>
                <label>Saisie
                  <select value={dimension.kind} onChange={(event) => setDimension(index, { kind: event.target.value as CustomDimension['kind'] })}>
                    {DIMENSION_KINDS.map((kind) => <option key={kind.value} value={kind.value}>{kind.label}</option>)}
                  </select>
                </label>
                <label>Onglet
                  <select value={dimension.tab} onChange={(event) => setDimension(index, { tab: event.target.value })}>
                    <option value="">Son propre onglet</option>
                    {ANNOTATION_TABS.map((tab) => <option key={tab.id} value={tab.id}>Onglet « {tab.label} »</option>)}
                  </select>
                </label>
              </div>
              {(dimension.kind === 'single' || dimension.kind === 'multiple') && (
                <label className="settings-list">
                  <span>Valeurs proposées <em>{fromLines(dimension.optionsText).length}</em></span>
                  <textarea rows={4} value={dimension.optionsText} onChange={(event) => setDimension(index, { optionsText: event.target.value })} spellCheck={false} placeholder={'Une valeur par ligne'} />
                </label>
              )}
              <button type="button" className="explorer-btn danger" onClick={() => removeDimension(index)}><Trash2 size={12} /> Supprimer cette dimension</button>
            </div>
          ))}
          <button type="button" className="explorer-btn" onClick={() => setDimensions([...dimensions, { id: '', label: '', kind: 'single', tab: '', options: [], optionsText: '' }])}>
            <Plus size={12} /> Ajouter une dimension
          </button>
        </div>
        <div className="settings-actions">
          {statusOf('dimensions')}
          <button
            type="button"
            className="explorer-btn primary"
            onClick={() => save('dimensions', { custom_dimensions: dimensions.map(({ optionsText, ...dimension }) => ({ ...dimension, options: fromLines(optionsText) })) }, 'Dimensions enregistrées.')}
          >
            Enregistrer les dimensions
          </button>
        </div>
      </section>

      <section className="settings-card">
        <h3>Types d’événement</h3>
        <p className="settings-help">Le type d’une fiche donne les libellés (participants, résultat, début) et les moments proposés pour son déroulé.</p>
        <div className="settings-types">
          {types.map((type, index) => (
            <div key={index} className="settings-type">
              <div className="settings-grid">
                <label>Nom<input value={type.label} onChange={(event) => setType(index, { label: event.target.value })} /></label>
                <label>Identifiant<input value={type.id} onChange={(event) => setType(index, { id: event.target.value })} disabled={settings.event_types.some((saved) => saved.id === type.id)} title="Enregistré dans les fiches : non modifiable une fois créé" /></label>
                <label>Participants<input value={type.participants_label} onChange={(event) => setType(index, { participants_label: event.target.value })} placeholder="Équipes, candidats…" /></label>
                <label>Résultat<input value={type.result_label} onChange={(event) => setType(index, { result_label: event.target.value })} placeholder="Score, bilan…" /></label>
                <label>Début<input value={type.start_label} onChange={(event) => setType(index, { start_label: event.target.value })} placeholder="Coup d’envoi, ouverture…" /></label>
              </div>
              <div className="settings-kinds" role="group" aria-label={`Moments proposés pour ${type.label}`}>
                {allKinds.map((kind) => (
                  <label key={kind}>
                    <input
                      type="checkbox"
                      checked={type.moment_kinds.includes(kind)}
                      onChange={() => setType(index, { moment_kinds: type.moment_kinds.includes(kind) ? type.moment_kinds.filter((item) => item !== kind) : [...type.moment_kinds, kind] })}
                    />
                    {kindMeta(kind).label || kind}{kindMeta(kind).minor ? <span className="settings-kind-minor">mineur</span> : null}
                  </label>
                ))}
              </div>
              <button type="button" className="explorer-btn danger" onClick={() => removeType(index)} disabled={types.length <= 1} title={types.length <= 1 ? 'Il faut garder au moins un type' : undefined}><Trash2 size={12} /> Supprimer ce type</button>
            </div>
          ))}
          <button type="button" className="explorer-btn" onClick={() => setTypes([...types, { id: '', label: '', participants_label: 'Participants', result_label: 'Résultat', start_label: 'Début', moment_kinds: ['start', 'highlight', 'end', 'other'] }])}>
            <Plus size={12} /> Ajouter un type
          </button>
        </div>
        <h4 className="settings-subtitle">Types de moments ajoutés</h4>
        <p className="settings-help">
          En plus des moments prévus (but, prise de parole, incident…), créez les vôtres : un nom, et « mineur » pour un fait secondaire
          (petit trait en bas de la courbe, masquable). Cochez-les ensuite dans les types d’événement où ils doivent être proposés.
        </p>
        <div className="settings-moment-kinds">
          {momentKinds.map((kind, index) => (
            <div key={index} className="settings-moment-kind">
              <input aria-label="Nom du moment" value={kind.label} onChange={(event) => setMomentKind(index, { label: event.target.value })} maxLength={60} placeholder="Ex. Chant, Charge policière, Résultats partiels" />
              <label className="settings-moment-minor"><input type="checkbox" checked={kind.minor} onChange={(event) => setMomentKind(index, { minor: event.target.checked })} /> Mineur</label>
              <code title="Identifiant">{kind.id || '—'}</code>
              <button type="button" className="explorer-icon-btn" onClick={() => removeMomentKind(index)} aria-label="Supprimer ce type de moment"><Trash2 size={13} /></button>
            </div>
          ))}
          <button type="button" className="explorer-btn" onClick={() => setMomentKinds([...momentKinds, { id: '', label: '', minor: false }])}><Plus size={12} /> Ajouter un type de moment</button>
        </div>
        <div className="settings-actions">
          {statusOf('types')}
          <button type="button" className="explorer-btn primary" onClick={() => save('types', { custom_moment_kinds: momentKinds, event_types: types }, 'Types enregistrés.')}>Enregistrer les types</button>
        </div>
      </section>
    </div>
  );
};

export default SettingsTab;
