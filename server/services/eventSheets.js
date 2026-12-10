const { EVENT_SHEET_SEEDS } = require('../data/eventSheets');
const { MOMENT_KINDS, SLUG } = require('./settings');

// Fiches des événements de collecte (match, manifestation, élection…) : informations, méthodologie et
// déroulé (moments datés). Le type d'événement (réglages) donne les libellés et les moments proposés.
// Les fiches pré-remplies (data/eventSheets.js) servent de valeurs par défaut ; une fiche enregistrée
// depuis le dashboard les remplace entièrement.

const TEXT_LIMITS = { title: 200, stage: 120, venue: 200, score: 60, summary: 5000, keywords: 3000, collections: 3000, notes: 5000 };
const MAX_MOMENTS = 300;
const EVENT_ID = /^[a-z0-9_.-]{1,80}$/i;

const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
const isoOrNull = (value) => {
  const time = typeof value === 'string' && value ? Date.parse(value) : NaN;
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
};

// Ne garde que les champs connus, avec des valeurs valides ; les moments sont triés par heure.
function cleanSheet(input = {}) {
  const sheet = {};
  Object.entries(TEXT_LIMITS).forEach(([field, max]) => { sheet[field] = text(input[field], max); });
  sheet.type = text(input.type, 40) || 'other';
  // Participants (équipes, candidats, organisateurs… selon le type).
  sheet.teams = (Array.isArray(input.teams) ? input.teams : []).map((team) => text(team, 80)).filter(Boolean).slice(0, 20);
  sheet.kickoff_at = isoOrNull(input.kickoff_at);
  sheet.moments = (Array.isArray(input.moments) ? input.moments : [])
    .map((moment) => ({
      time: isoOrNull(moment?.time),
      // Type connu ou ajouté dans les réglages (identifiant court) ; « other » sinon.
      kind: typeof moment?.kind === 'string' && SLUG.test(moment.kind) ? moment.kind : 'other',
      minute: text(moment?.minute, 12),
      team: text(moment?.team, 80),
      label: text(moment?.label, 300),
      // Source du moment (facultative) : lien ou nom (« ESPN », « Le Monde »…).
      source: text(moment?.source, 500),
    }))
    .filter((moment) => moment.time)
    .sort((left, right) => left.time.localeCompare(right.time))
    .slice(0, MAX_MOMENTS);
  return sheet;
}

const withDefaults = (event, sheet) => ({ ...cleanSheet(sheet), event, source: sheet.source || '' });

// Stockage : collection event_sheets (MongoDB) ou mémoire (mode archive, tests).
function createSheetStore(getDb) {
  const memory = new Map();
  const collection = () => getDb()?.collection('event_sheets') || null;
  return {
    async list() {
      const sheets = collection();
      return sheets ? sheets.find({}).toArray() : Array.from(memory.values());
    },
    async save(event, sheet) {
      const sheets = collection();
      const doc = { _id: event, ...sheet };
      if (sheets) await sheets.replaceOne({ _id: event }, doc, { upsert: true });
      else memory.set(event, doc);
      return doc;
    },
    async remove(event) {
      const sheets = collection();
      if (sheets) await sheets.deleteOne({ _id: event });
      else memory.delete(event);
    },
  };
}

// Toutes les fiches : celles enregistrées, et les fiches pré-remplies pour les autres événements.
// Fiches pré-remplies de la Coupe du monde 2026 ; EVENT_SHEET_SEEDS=none les désactive (autre corpus, par
// exemple une instance de TP sur une autre base : ses fiches se créent depuis l'onglet Événements).
const seeds = () => (String(process.env.EVENT_SHEET_SEEDS || '').trim().toLowerCase() === 'none' ? {} : EVENT_SHEET_SEEDS);

async function listSheets(store) {
  const saved = new Map((await store.list()).map((doc) => [String(doc._id), doc]));
  const prefilled = seeds();
  const events = new Set([...Object.keys(prefilled), ...saved.keys()]);
  return Array.from(events).sort().map((event) => {
    const doc = saved.get(event);
    if (doc) return { ...withDefaults(event, doc), source: 'Modifiée dans le dashboard', updated_at: doc.updated_at || null, updated_by: doc.updated_by || null, customized: true };
    return { ...withDefaults(event, prefilled[event]), customized: false };
  });
}

module.exports = { EVENT_ID, MOMENT_KINDS, cleanSheet, createSheetStore, listSheets };
