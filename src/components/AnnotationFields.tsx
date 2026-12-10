import React from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { AnnotationActor, AppSettings, CustomDimension, CustomValue, EventMoment, StoredAnnotation, VocabularyItem } from '../types';
import { Annotation, AnnotationField, isFilled, STATUS_LABELS } from '../utils/annotations';
import { labelOf, vocabulary } from './AppData';
import { momentMeta } from './EventSheets';
import { dateFormat, t } from '../i18n';

// Dimensions d'annotation, une par onglet du panneau. Les valeurs proposées viennent des réglages
// (listes modifiables par les administrateurs) ; une valeur retirée d'une liste reste affichée.

export const ANNOTATION_TABS: { id: string; label: string; fields: AnnotationField[] }[] = [
  { id: 'general', label: 'Général', fields: ['relevance', 'theme', 'keywords', 'note'] },
  { id: 'emotions', label: 'Émotions', fields: ['tone', 'emotion', 'intensity', 'irony'] },
  { id: 'actors', label: 'Acteurs', fields: ['actors'] },
  { id: 'content', label: 'Contenu', fields: ['content_type', 'interaction'] },
  { id: 'issues', label: 'Enjeux', fields: ['issues'] },
  { id: 'toxicity', label: 'Toxicité', fields: ['toxicity', 'toxicity_level'] },
  { id: 'media', label: 'Médias', fields: ['media_types', 'media_role', 'lang_actual', 'mixed_languages'] },
  { id: 'timeline', label: 'Déroulé', fields: ['phase', 'moment_time'] },
  { id: 'dialogue', label: 'Dialogue', fields: ['dialogue'] },
];

// Onglets affichés : ceux ci-dessus, avec les dimensions ajoutées dans les réglages placées dans un onglet
// existant, puis un onglet par dimension ajoutée sans onglet choisi.
interface AnnotationTab { id: string; label: string; fields: AnnotationField[]; custom: CustomDimension[] }
export const annotationTabs = (settings: AppSettings): AnnotationTab[] => [
  ...ANNOTATION_TABS.map((tab) => ({ ...tab, custom: settings.custom_dimensions.filter((dimension) => dimension.tab === tab.id) })),
  ...settings.custom_dimensions.filter((dimension) => !ANNOTATION_TABS.some((tab) => tab.id === dimension.tab)).map((dimension) => ({ id: `custom:${dimension.id}`, label: dimension.label, fields: [], custom: [dimension] })),
];

const hasValue = (value: CustomValue | undefined) => (Array.isArray(value) ? value.length > 0 : Boolean(value));
// Valeur d'une dimension personnalisée en texte (libellés de la liste, niveau sur 5).
export const customValueText = (dimension: CustomDimension | undefined, value: CustomValue) => {
  if (typeof value === 'number') return `${value}/5`;
  const label = (entry: string) => dimension?.options.find((option) => option.value === entry)?.label || entry;
  return Array.isArray(value) ? value.map(label).join(', ') : label(value);
};

const timeFormat = { format: (date: Date) => dateFormat({ hour: '2-digit', minute: '2-digit' }).format(date) };
const momentText = (settings: AppSettings, moment: EventMoment) => {
  const meta = momentMeta(settings, moment.kind);
  return `${timeFormat.format(new Date(moment.time))} ${[meta.label, moment.minute && `${moment.minute}′`, moment.team, moment.label].filter(Boolean).join(' · ')}`;
};

// Liste déroulante d'une liste des réglages ; une valeur hors liste (retirée depuis) reste proposée.
const VocabularySelect: React.FC<{ settings: AppSettings; list: string; value: string; onChange: (value: string) => void; label: string }> = ({ settings, list, ...props }) => (
  <OptionsSelect options={vocabulary(settings, list)} {...props} />
);
const OptionsSelect: React.FC<{ options: VocabularyItem[]; value: string; onChange: (value: string) => void; label: string }> = ({ options, value, onChange, label }) => {
  return (
    <label className="explorer-field">{label}
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">{t('Non renseigné')}</option>
        {value && !options.some((option) => option.value === value) && <option value={value}>{value}{' '}{t('(hors liste)')}</option>}
        {options.map((option) => <option key={option.value} value={option.value}>{t(option.label)}</option>)}
      </select>
    </label>
  );
};

// Choix multiple sous forme de pastilles.
const VocabularyChips: React.FC<{ settings: AppSettings; list: string; values: string[]; onChange: (values: string[]) => void; label: string }> = ({ settings, list, ...props }) => (
  <OptionsChips options={vocabulary(settings, list)} {...props} />
);
const OptionsChips: React.FC<{ options: VocabularyItem[]; values: string[]; onChange: (values: string[]) => void; label: string }> = ({ options, values, onChange, label }) => {
  const extra = values.filter((value) => !options.some((option) => option.value === value)).map((value) => ({ value, label: `${value} (hors liste)` }));
  const toggle = (value: string) => onChange(values.includes(value) ? values.filter((item) => item !== value) : [...values, value]);
  return (
    <div className="explorer-field">
      <span>{label}</span>
      <div className="annotation-chips" role="group" aria-label={label}>
        {[...options, ...extra].map((option) => (
          <button key={option.value} type="button" className={values.includes(option.value) ? 'active' : ''} aria-pressed={values.includes(option.value)} onClick={() => toggle(option.value)}>
            {t(option.label)}
          </button>
        ))}
        {!options.length && !extra.length && <span className="annotation-empty">{t('Liste vide (réglages).')}</span>}
      </div>
    </div>
  );
};

// Échelle 1–5 (« — » : non renseignée).
const Scale: React.FC<{ value: number; onChange: (value: number) => void; label: string }> = ({ value, onChange, label }) => (
  <div className="explorer-field">
    <span>{label}</span>
    <div className="annotation-scale" role="radiogroup" aria-label={label}>
      {[0, 1, 2, 3, 4, 5].map((level) => (
        <button key={level} type="button" role="radio" aria-checked={value === level} className={value === level ? 'active' : ''} onClick={() => onChange(level)}>
          {level === 0 ? '—' : level}
        </button>
      ))}
    </div>
  </div>
);

// Champ d'une dimension ajoutée dans les réglages.
const CustomField: React.FC<{ dimension: CustomDimension; value: CustomValue | undefined; onChange: (value: CustomValue) => void }> = ({ dimension, value, onChange }) => {
  if (dimension.kind === 'multiple') return <OptionsChips options={dimension.options} label={dimension.label} values={Array.isArray(value) ? value : value ? [String(value)] : []} onChange={onChange} />;
  if (dimension.kind === 'scale') return <Scale label={dimension.label} value={typeof value === 'number' ? value : 0} onChange={onChange} />;
  if (dimension.kind === 'text') {
    return (
      <label className="explorer-field">{dimension.label}
        <textarea rows={2} value={typeof value === 'string' ? value : ''} onChange={(event) => onChange(event.target.value)} />
      </label>
    );
  }
  return <OptionsSelect options={dimension.options} label={dimension.label} value={Array.isArray(value) ? value[0] || '' : value ? String(value) : ''} onChange={onChange} />;
};

const ActorsEditor: React.FC<{ settings: AppSettings; actors: AnnotationActor[]; onChange: (actors: AnnotationActor[]) => void }> = ({ settings, actors, onChange }) => {
  const set = (index: number, patch: Partial<AnnotationActor>) => onChange(actors.map((actor, position) => (position === index ? { ...actor, ...patch } : actor)));
  const categories = vocabulary(settings, 'actor_category');
  const stances = vocabulary(settings, 'stance');
  return (
    <div className="explorer-field">
      <span>{t('Acteurs visés par le post')}</span>
      <div className="annotation-actors">
        {actors.map((actor, index) => (
          <div key={index} className="annotation-actor">
            <select aria-label={t('Catégorie')} value={actor.category} onChange={(event) => set(index, { category: event.target.value })}>
              <option value="">{t('Catégorie…')}</option>
              {actor.category && !categories.some((option) => option.value === actor.category) && <option value={actor.category}>{actor.category}</option>}
              {categories.map((option) => <option key={option.value} value={option.value}>{t(option.label)}</option>)}
            </select>
            <input aria-label={t('Nom')} value={actor.name} onChange={(event) => set(index, { name: event.target.value })} placeholder={t('Nom (facultatif)')} />
            <select aria-label={t('Position du post')} value={actor.stance} onChange={(event) => set(index, { stance: event.target.value })}>
              <option value="">{t('Position…')}</option>
              {actor.stance && !stances.some((option) => option.value === actor.stance) && <option value={actor.stance}>{actor.stance}</option>}
              {stances.map((option) => <option key={option.value} value={option.value}>{t(option.label)}</option>)}
            </select>
            <button type="button" className="explorer-icon-btn" aria-label={t('Retirer cet acteur')} onClick={() => onChange(actors.filter((_, position) => position !== index))}><Trash2 size={13} /></button>
          </div>
        ))}
        <button type="button" className="explorer-btn" onClick={() => onChange([...actors, { category: '', name: '', stance: '' }])}><Plus size={12} />{' '}{t('Ajouter un acteur')}</button>
      </div>
    </div>
  );
};

// Onglets et champs du formulaire. moments : déroulé de l'événement du post (fiche), pour l'onglet Déroulé.
export const AnnotationTabs: React.FC<{
  settings: AppSettings;
  form: Annotation;
  onChange: (patch: Partial<Annotation>) => void;
  activeTab: string;
  onTab: (tab: string) => void;
  moments: EventMoment[];
}> = ({ settings, form, onChange, activeTab, onTab, moments }) => {
  const tabs = annotationTabs(settings);
  const tab = tabs.find((item) => item.id === activeTab) || tabs[0];
  const custom = form.custom || {};
  // Valeur vide : la dimension est retirée de l'annotation.
  const setCustom = (id: string, value: CustomValue) => {
    const next = { ...custom };
    if (hasValue(value)) next[id] = value; else delete next[id];
    onChange({ custom: next });
  };
  return (
    <>
      <div className="annotation-tabs" role="tablist" aria-label={t('Dimensions d’annotation')}>
        {tabs.map((item) => (
          <button key={item.id} type="button" role="tab" aria-selected={item.id === tab.id} className={item.id === tab.id ? 'active' : ''} onClick={() => onTab(item.id)}>
            {t(item.label)}{(item.fields.some((field) => isFilled(form, field)) || item.custom.some((dimension) => hasValue(custom[dimension.id]))) && <span className="annotation-tab-dot" aria-label={t('renseigné')} />}
          </button>
        ))}
      </div>
      <div className="annotation-tab-body" role="tabpanel">
        {tab.id === 'general' && (
          <>
            <div className="explorer-form-row">
              <label className="explorer-field">{t('Statut')}
                <select value={form.status} onChange={(event) => onChange({ status: event.target.value as Annotation['status'] })}>
                  {Object.entries(STATUS_LABELS).map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}
                </select>
              </label>
              <label className="explorer-field">{t('Pertinence')}
                <select value={form.relevance} onChange={(event) => onChange({ relevance: event.target.value as Annotation['relevance'] })}>
                  <option value="">{t('Non renseignée')}</option>
                  <option value="oui">{t('Oui')}</option>
                  <option value="non">{t('Non')}</option>
                  <option value="incertain">{t('Incertaine')}</option>
                </select>
              </label>
            </div>
            <label className="explorer-field">{t('Thème principal')}
              <input list="annotation-theme-suggestions" value={form.theme} onChange={(event) => onChange({ theme: event.target.value })} placeholder={t('Choisir dans la liste ou saisir')} />
              <datalist id="annotation-theme-suggestions">{vocabulary(settings, 'theme').map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</datalist>
            </label>
            <label className="explorer-field">{t('Mots-clés')}
              <input value={form.keywords} onChange={(event) => onChange({ keywords: event.target.value })} placeholder={t('Séparés par des virgules')} />
            </label>
            <label className="explorer-field">{t('Commentaire libre')}
              <textarea value={form.note} onChange={(event) => onChange({ note: event.target.value })} placeholder={t('Observation, interprétation ou point à discuter…')} />
            </label>
          </>
        )}
        {tab.id === 'emotions' && (
          <>
            <div className="explorer-form-row">
              <VocabularySelect settings={settings} list="tone" label={t('Tonalité')} value={form.tone} onChange={(tone) => onChange({ tone })} />
              <VocabularySelect settings={settings} list="emotion" label={t('Émotion dominante')} value={form.emotion} onChange={(emotion) => onChange({ emotion })} />
            </div>
            <Scale label={t('Intensité')} value={form.intensity} onChange={(intensity) => onChange({ intensity })} />
            <VocabularySelect settings={settings} list="irony" label={t('Ironie ou humour')} value={form.irony} onChange={(irony) => onChange({ irony })} />
          </>
        )}
        {tab.id === 'actors' && <ActorsEditor settings={settings} actors={form.actors} onChange={(actors) => onChange({ actors })} />}
        {tab.id === 'content' && (
          <>
            <VocabularySelect settings={settings} list="content_type" label={t('Type de contenu')} value={form.content_type} onChange={(content_type) => onChange({ content_type })} />
            <VocabularySelect settings={settings} list="interaction" label={t('Type d’interaction')} value={form.interaction} onChange={(interaction) => onChange({ interaction })} />
          </>
        )}
        {tab.id === 'issues' && <VocabularyChips settings={settings} list="issue" label={t('Enjeux sociétaux abordés')} values={form.issues} onChange={(issues) => onChange({ issues })} />}
        {tab.id === 'toxicity' && (
          <>
            <VocabularyChips settings={settings} list="toxicity" label={t('Formes de toxicité')} values={form.toxicity} onChange={(toxicity) => onChange({ toxicity })} />
            <VocabularySelect settings={settings} list="toxicity_level" label={t('Gravité')} value={form.toxicity_level} onChange={(toxicity_level) => onChange({ toxicity_level })} />
          </>
        )}
        {tab.id === 'media' && (
          <>
            <VocabularyChips settings={settings} list="media_type" label={t('Types de média')} values={form.media_types} onChange={(media_types) => onChange({ media_types })} />
            <VocabularySelect settings={settings} list="media_role" label={t('Rôle du média')} value={form.media_role} onChange={(media_role) => onChange({ media_role })} />
            <div className="explorer-form-row">
              <label className="explorer-field">{t('Langue réelle')}
                <input value={form.lang_actual} onChange={(event) => onChange({ lang_actual: event.target.value })} placeholder={t('Si mal détectée (fr, es…)')} maxLength={20} />
              </label>
              <label className="explorer-field annotation-check">
                <input type="checkbox" checked={form.mixed_languages} onChange={(event) => onChange({ mixed_languages: event.target.checked })} />{' '}{t('Mélange de langues')}
              </label>
            </div>
          </>
        )}
        {tab.id === 'timeline' && (
          <>
            <VocabularySelect settings={settings} list="phase" label={t('Phase de l’événement')} value={form.phase} onChange={(phase) => onChange({ phase })} />
            <label className="explorer-field">{t('Moment du déroulé')}
              <select value={form.moment_time} onChange={(event) => onChange({ moment_time: event.target.value })} disabled={!moments.length && !form.moment_time}>
                <option value="">{moments.length ? t('Aucun moment précis') : t('Pas de déroulé pour cet événement')}</option>
                {form.moment_time && !moments.some((moment) => moment.time === form.moment_time) && <option value={form.moment_time}>{timeFormat.format(new Date(form.moment_time))}{' '}{t('(moment retiré de la fiche)')}</option>}
                {moments.map((moment) => <option key={moment.time + moment.kind} value={moment.time}>{momentText(settings, moment)}</option>)}
              </select>
            </label>
          </>
        )}
        {tab.id === 'dialogue' && <VocabularySelect settings={settings} list="dialogue" label={t('Dynamique conversationnelle')} value={form.dialogue} onChange={(dialogue) => onChange({ dialogue })} />}
        {tab.custom.map((dimension) => <CustomField key={dimension.id} dimension={dimension} value={custom[dimension.id]} onChange={(value) => setCustom(dimension.id, value)} />)}
      </div>
    </>
  );
};

// Résumé des dimensions renseignées d'une annotation (cartes « Mes annotations », annotations partagées).
export function annotationDetails(settings: AppSettings, item: StoredAnnotation): string[] {
  const label = (list: string, value?: string) => (value ? labelOf(settings, list, value) : '');
  const many = (list: string, values?: string[]) => (values || []).map((value) => labelOf(settings, list, value)).join(', ');
  return [
    item.theme && t('Thème : {label}', { label: label('theme', item.theme) }),
    item.tone && t('Tonalité : {label}', { label: label('tone', item.tone) }),
    item.emotion && t('Émotion : {label}{v}', { label: label('emotion', item.emotion), v: item.intensity ? ` (${item.intensity}/5)` : '' }),
    !item.emotion && item.intensity ? t('Intensité : {intensity}/5', { intensity: item.intensity }) : '',
    item.irony && label('irony', item.irony),
    item.content_type && `Contenu : ${label('content_type', item.content_type)}`,
    item.interaction && `Interaction : ${label('interaction', item.interaction)}`,
    item.actors?.length ? `Acteurs : ${item.actors.map((actor) => [actor.name || label('actor_category', actor.category), actor.name && actor.category ? `(${label('actor_category', actor.category)})` : '', actor.stance && `– ${label('stance', actor.stance)}`].filter(Boolean).join(' ')).join(' ; ')}` : '',
    item.issues?.length ? `Enjeux : ${many('issue', item.issues)}` : '',
    item.toxicity?.length || item.toxicity_level ? t('Toxicité : {v}', { v: [many('toxicity', item.toxicity), item.toxicity_level && t('gravité {v}', { v: label('toxicity_level', item.toxicity_level).toLowerCase() })].filter(Boolean).join(', ') }) : '',
    item.media_types?.length || item.media_role ? t('Médias : {v}', { v: [many('media_type', item.media_types), item.media_role && label('media_role', item.media_role)].filter(Boolean).join(', ') }) : '',
    item.lang_actual || item.mixed_languages ? t('Langue : {v}', { v: [item.lang_actual, item.mixed_languages && t('mélange de langues')].filter(Boolean).join(', ') }) : '',
    item.phase || item.moment_time ? t('Déroulé : {v}', { v: [label('phase', item.phase), item.moment_time && t('moment de {v}', { v: timeFormat.format(new Date(item.moment_time)) })].filter(Boolean).join(', ') }) : '',
    item.dialogue && `Dialogue : ${label('dialogue', item.dialogue)}`,
    ...Object.entries(item.custom || {}).filter(([, value]) => hasValue(value)).map(([id, value]) => {
      const dimension = settings.custom_dimensions.find((entry) => entry.id === id);
      return `${dimension?.label || id} : ${customValueText(dimension, value)}`;
    }),
    item.keywords && t('Mots-clés : {keywords}', { keywords: item.keywords }),
  ].filter((line): line is string => Boolean(line));
}

