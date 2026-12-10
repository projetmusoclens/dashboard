// Réglages du dashboard modifiables par les administrateurs : titre, listes de valeurs des dimensions
// d'annotation, types d'événement. Les valeurs par défaut ci-dessous servent tant que rien n'est
// enregistré ; une liste enregistrée remplace celle par défaut. Stockage : collection settings (document « app »).
//
// Les annotations enregistrent la valeur (value) des éléments : modifier ou retirer un élément d'une
// liste ne modifie pas les annotations existantes, qui gardent leur valeur et l'affichent telle quelle.

const item = (value, label = value) => ({ value, label });
const items = (...labels) => labels.map((label) => item(label));

// Listes des dimensions d'annotation (onglets du panneau d'annotation).
const DEFAULT_VOCABULARIES = {
  theme: items('Événement', 'Communication en ligne', 'Public et supporters', 'Médias', 'Politique', 'Économie', 'Sécurité', 'Organisation et logistique'),
  tone: [item('positive', 'Positive'), item('negative', 'Négative'), item('neutre', 'Neutre'), item('mixte', 'Mixte'), item('ironique', 'Ironique / humoristique'), item('incertaine', 'Incertaine')],
  emotion: items('Joie', 'Fierté', 'Enthousiasme', 'Colère', 'Tristesse', 'Peur', 'Surprise', 'Dégoût', 'Mépris', 'Déception'),
  irony: items('Ironie', 'Humour', 'Sarcasme'),
  content_type: items('Information', 'Commentaire en direct', 'Opinion', 'Humour ou mème', 'Appel à l’action', 'Question', 'Témoignage', 'Publicité ou promotion', 'Relais de média'),
  interaction: [item('publication', 'Publication initiale'), item('reponse', 'Réponse'), item('citation', 'Citation'), item('relais', 'Relais / republication'), item('autre', 'Autre')],
  actor_category: items('Personne publique', 'Sportif ou artiste', 'Équipe ou groupe', 'Organisateur', 'Institution', 'Responsable politique', 'Média ou journaliste', 'Marque', 'Public, supporters ou manifestants', 'Forces de l’ordre', 'Arbitre ou jury'),
  stance: items('Soutien', 'Critique', 'Neutre', 'Ambivalent'),
  issue: items('Identité et nationalisme', 'Racisme et discriminations', 'Genre et sexisme', 'Politique et gouvernement', 'Violence et sécurité', 'Économie et argent', 'Droits humains', 'Environnement', 'Santé', 'Religion', 'Migration'),
  toxicity: items('Insulte', 'Discours de haine', 'Harcèlement', 'Menace', 'Désinformation', 'Spam ou compte suspect'),
  toxicity_level: items('Faible', 'Moyen', 'Grave'),
  media_type: items('Photo', 'Vidéo', 'Mème', 'Capture d’écran', 'GIF', 'Lien externe', 'Aucun média'),
  media_role: items('Illustration', 'Preuve ou document', 'Humour', 'Détournement', 'Information'),
  phase: items('Avant l’événement', 'Pendant l’événement', 'Après l’événement', 'Sans lien temporel'),
  dialogue: items('Accord', 'Désaccord', 'Montée de la polémique', 'Détournement', 'Complément d’information', 'Question', 'Réponse à une question'),
};

// Libellés des listes, pour l'écran des réglages.
const VOCABULARY_LABELS = {
  theme: 'Thèmes proposés', tone: 'Tonalités', emotion: 'Émotions', irony: 'Ironie et humour', content_type: 'Types de contenu',
  interaction: 'Types d’interaction', actor_category: 'Catégories d’acteurs', stance: 'Positions envers un acteur', issue: 'Enjeux sociétaux',
  toxicity: 'Formes de toxicité', toxicity_level: 'Niveaux de gravité', media_type: 'Types de média', media_role: 'Rôles du média',
  phase: 'Phases de l’événement', dialogue: 'Dynamiques conversationnelles',
};

// Faits de jeu mineurs d'un match (petits traits sur la courbe, masquables) ; « but refusé » est majeur.
const SPORT_MINOR_KINDS = ['free_kick', 'offside', 'corner', 'shot_on_target', 'shot_off_target', 'save', 'woodwork', 'foul', 'injury', 'cooling_break', 'added_time'];
// Types ajoutés après la première version : ajoutés d'office au type « Match sportif » déjà enregistré
// dans les réglages, tant qu'aucun administrateur n'a réenregistré les types (moment_kinds_version).
const MOMENT_KINDS_VERSION = 2;
const NEW_SPORT_KINDS = ['disallowed_goal', ...SPORT_MINOR_KINDS];

// Types d'événement : libellés propres au type et moments proposés dans le déroulé (codes de MOMENT_KINDS).
const DEFAULT_EVENT_TYPES = [
  { id: 'sport_match', label: 'Match sportif', participants_label: 'Équipes', result_label: 'Score', start_label: 'Coup d’envoi', moment_kinds: ['kickoff', 'goal', 'disallowed_goal', 'penalty', 'yellow_card', 'red_card', 'substitution', 'var', 'halftime', 'second_half', 'extra_time', 'shootout', 'end', 'highlight', 'other', ...SPORT_MINOR_KINDS] },
  { id: 'demonstration', label: 'Manifestation', participants_label: 'Organisateurs', result_label: 'Bilan', start_label: 'Début', moment_kinds: ['start', 'speech', 'highlight', 'incident', 'intervention', 'announcement', 'media', 'end', 'other'] },
  { id: 'election', label: 'Élection', participants_label: 'Candidats ou listes', result_label: 'Résultat', start_label: 'Ouverture', moment_kinds: ['start', 'announcement', 'speech', 'highlight', 'incident', 'media', 'end', 'other'] },
  { id: 'ceremony', label: 'Cérémonie ou spectacle', participants_label: 'Participants', result_label: 'Bilan', start_label: 'Début', moment_kinds: ['start', 'highlight', 'speech', 'announcement', 'incident', 'media', 'end', 'other'] },
  { id: 'conference', label: 'Conférence ou débat', participants_label: 'Intervenants', result_label: 'Conclusion', start_label: 'Début', moment_kinds: ['start', 'speech', 'announcement', 'highlight', 'incident', 'media', 'end', 'other'] },
  { id: 'stream', label: 'Flux continu', participants_label: 'Sources', result_label: 'Bilan', start_label: 'Début', moment_kinds: ['start', 'highlight', 'announcement', 'incident', 'media', 'end', 'other'] },
  { id: 'other', label: 'Autre', participants_label: 'Participants', result_label: 'Résultat', start_label: 'Début', moment_kinds: ['start', 'highlight', 'speech', 'announcement', 'incident', 'intervention', 'media', 'end', 'other'] },
];

// Tous les types de moments connus (libellés et couleurs dans src/components/EventSheets.tsx).
const MOMENT_KINDS = ['start', 'kickoff', 'goal', 'disallowed_goal', 'penalty', 'yellow_card', 'red_card', 'substitution', 'var', 'halftime', 'second_half', 'extra_time', 'shootout', 'speech', 'highlight', 'incident', 'intervention', 'announcement', 'media', 'end', 'other', ...SPORT_MINOR_KINDS];
// Types mineurs : les faits de jeu, et les types ajoutés dans les réglages marqués « mineur ».
const MINOR_MOMENT_KINDS = [...SPORT_MINOR_KINDS];

// Onglets du panneau d'annotation où placer une dimension personnalisée ('' : son propre onglet).
const ANNOTATION_TAB_IDS = ['general', 'emotions', 'actors', 'content', 'issues', 'toxicity', 'media', 'timeline', 'dialogue'];
// Saisie d'une dimension personnalisée : choix unique, choix multiples, texte libre, échelle 0–5.
const DIMENSION_KINDS = ['single', 'multiple', 'text', 'scale'];
const SLUG = /^[a-z0-9_-]{1,40}$/;

// Titre par défaut, propre à chaque instance (APP_TITLE / APP_SUBTITLE, par exemple pour une instance de TP),
// tant qu'aucun titre n'est enregistré dans les réglages.
const defaultApp = () => ({
  title: String(process.env.APP_TITLE || '').trim().slice(0, 80) || 'Heimdall',
  subtitle: process.env.APP_SUBTITLE !== undefined ? String(process.env.APP_SUBTITLE).trim().slice(0, 120) : 'Publications X et Bluesky',
});

const DEFAULT_SETTINGS = {
  get app() { return defaultApp(); },
  vocabularies: DEFAULT_VOCABULARIES,
  event_types: DEFAULT_EVENT_TYPES,
};

const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
const MAX_ITEMS = 100;
// Identifiant technique tiré d'un libellé : « Rôle de l'État » → role_de_l_etat.
const slugify = (value) => text(value, 80).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40);

function cleanVocabulary(list) {
  if (!Array.isArray(list)) return null;
  const seen = new Set();
  return list
    .map((entry) => (typeof entry === 'string' ? item(text(entry, 120)) : { value: text(entry?.value, 120), label: text(entry?.label, 120) || text(entry?.value, 120) }))
    .filter((entry) => entry.value && !seen.has(entry.value) && seen.add(entry.value))
    .slice(0, MAX_ITEMS);
}

// Dimensions d'annotation ajoutées par les administrateurs (valeurs enregistrées dans annotation.custom).
function cleanCustomDimensions(list) {
  if (!Array.isArray(list)) return null;
  const seen = new Set();
  return list
    .map((dimension) => {
      const label = text(dimension?.label, 80);
      const kind = DIMENSION_KINDS.includes(dimension?.kind) ? dimension.kind : 'single';
      return {
        id: slugify(dimension?.id || label),
        label,
        kind,
        tab: ANNOTATION_TAB_IDS.includes(dimension?.tab) ? dimension.tab : '',
        options: kind === 'single' || kind === 'multiple' ? cleanVocabulary(dimension?.options) || [] : [],
      };
    })
    .filter((dimension) => dimension.id && dimension.label && !seen.has(dimension.id) && seen.add(dimension.id))
    .slice(0, 30);
}

// Types de moments ajoutés aux types connus (MOMENT_KINDS) : libellé, et niveau (majeur ou mineur).
function cleanCustomMomentKinds(list) {
  if (!Array.isArray(list)) return null;
  const seen = new Set(MOMENT_KINDS);
  return list
    .map((kind) => ({ id: slugify(kind?.id || kind?.label), label: text(kind?.label, 60), minor: kind?.minor === true }))
    .filter((kind) => kind.id && kind.label && !seen.has(kind.id) && seen.add(kind.id))
    .slice(0, 30);
}

function cleanEventTypes(list, allowedKinds = MOMENT_KINDS) {
  if (!Array.isArray(list)) return null;
  const seen = new Set();
  return list
    .map((type) => ({
      id: text(type?.id, 40).toLowerCase().replace(/[^a-z0-9_-]/g, '_'),
      label: text(type?.label, 80),
      participants_label: text(type?.participants_label, 60) || 'Participants',
      result_label: text(type?.result_label, 60) || 'Résultat',
      start_label: text(type?.start_label, 60) || 'Début',
      moment_kinds: (Array.isArray(type?.moment_kinds) ? type.moment_kinds : []).filter((kind) => allowedKinds.includes(kind)),
    }))
    .filter((type) => type.id && type.label && !seen.has(type.id) && seen.add(type.id))
    .map((type) => ({ ...type, moment_kinds: type.moment_kinds.length ? Array.from(new Set(type.moment_kinds)) : ['start', 'highlight', 'end', 'other'] }))
    .slice(0, 40);
}

// Noms d'affichage des collectes, choisis par les administrateurs : { clé de collecte: libellé }.
// Un libellé vide retire le nom d'affichage (la collecte reprend son nom technique).
function cleanCollectionLabels(map) {
  if (!map || typeof map !== 'object' || Array.isArray(map)) return null;
  return Object.fromEntries(Object.entries(map)
    .map(([key, label]) => [text(key, 200).toLowerCase(), text(label, 80)])
    .filter(([key, label]) => key && label)
    .slice(0, 1000));
}

// Noms d'affichage des événements (manif_6_10 → « Manifestation du 6 octobre ») : { clé d'événement: libellé }.
// Prioritaires sur le titre de la fiche. Un libellé vide retire le nom (l'événement reprend son nom habituel).
function cleanEventLabels(map) {
  if (!map || typeof map !== 'object' || Array.isArray(map)) return null;
  return Object.fromEntries(Object.entries(map)
    .map(([key, label]) => [text(key, 200), text(label, 120)])
    .filter(([key, label]) => key && label)
    .slice(0, 1000));
}

// Ne garde que les réglages connus et valides ; les clés absentes ne sont pas enregistrées.
// saved : réglages déjà enregistrés (types de moments personnalisés acceptés dans les types d'événement).
function cleanSettings(input = {}, saved = {}) {
  const settings = {};
  if (input.app && typeof input.app === 'object') settings.app = { title: text(input.app.title, 80) || DEFAULT_SETTINGS.app.title, subtitle: text(input.app.subtitle, 120) };
  if (input.vocabularies && typeof input.vocabularies === 'object') {
    settings.vocabularies = {};
    Object.keys(DEFAULT_VOCABULARIES).forEach((key) => {
      const list = cleanVocabulary(input.vocabularies[key]);
      if (list) settings.vocabularies[key] = list;
    });
  }
  const dimensions = cleanCustomDimensions(input.custom_dimensions);
  if (dimensions) settings.custom_dimensions = dimensions;
  const momentKinds = cleanCustomMomentKinds(input.custom_moment_kinds);
  if (momentKinds) settings.custom_moment_kinds = momentKinds;
  const collectionLabels = cleanCollectionLabels(input.collection_labels);
  if (collectionLabels) settings.collection_labels = collectionLabels;
  const eventLabels = cleanEventLabels(input.event_labels);
  if (eventLabels) settings.event_labels = eventLabels;
  const allowedKinds = [...MOMENT_KINDS, ...(momentKinds || saved.custom_moment_kinds || []).map((kind) => kind.id)];
  const types = cleanEventTypes(input.event_types, allowedKinds);
  if (types && types.length) {
    settings.event_types = types;
    settings.moment_kinds_version = MOMENT_KINDS_VERSION;
  }
  return settings;
}

// Types d'événement enregistrés avant l'ajout des faits de jeu : ils sont proposés au type « Match sportif ».
function upgradeEventTypes(types, version) {
  if ((version || 1) >= MOMENT_KINDS_VERSION) return types;
  return types.map((type) => (type.id === 'sport_match' ? { ...type, moment_kinds: Array.from(new Set([...type.moment_kinds, ...NEW_SPORT_KINDS])) } : type));
}

// Réglages effectifs : valeurs enregistrées, et valeurs par défaut pour le reste.
function mergeSettings(saved = {}) {
  return {
    app: { ...DEFAULT_SETTINGS.app, ...(saved.app || {}) },
    vocabularies: { ...DEFAULT_VOCABULARIES, ...(saved.vocabularies || {}) },
    vocabulary_labels: VOCABULARY_LABELS,
    event_types: saved.event_types?.length ? upgradeEventTypes(saved.event_types, saved.moment_kinds_version) : DEFAULT_EVENT_TYPES,
    custom_dimensions: saved.custom_dimensions || [],
    custom_moment_kinds: (saved.custom_moment_kinds || []).map(({ icon: _icon, ...kind }) => ({ ...kind, minor: kind.minor === true })),
    moment_kinds: [...MOMENT_KINDS, ...(saved.custom_moment_kinds || []).map((kind) => kind.id)],
    minor_moment_kinds: [...MINOR_MOMENT_KINDS, ...(saved.custom_moment_kinds || []).filter((kind) => kind.minor === true).map((kind) => kind.id)],
    collection_labels: saved.collection_labels || {},
    event_labels: saved.event_labels || {},
    updated_at: saved.updated_at || null,
    updated_by: saved.updated_by || null,
  };
}

function createSettingsStore(getDb) {
  let memory = {};
  const collection = () => getDb()?.collection('settings') || null;
  return {
    async load() {
      const settings = collection();
      if (!settings) return memory;
      const doc = await settings.findOne({ _id: 'app' });
      if (!doc) return {};
      const { _id, ...rest } = doc;
      return rest;
    },
    async save(values) {
      const settings = collection();
      if (settings) await settings.replaceOne({ _id: 'app' }, { _id: 'app', ...values }, { upsert: true });
      else memory = values;
    },
  };
}

module.exports = { ANNOTATION_TAB_IDS, DIMENSION_KINDS, SLUG, DEFAULT_EVENT_TYPES, DEFAULT_SETTINGS, DEFAULT_VOCABULARIES, MINOR_MOMENT_KINDS, MOMENT_KINDS, VOCABULARY_LABELS, cleanSettings, createSettingsStore, mergeSettings };
