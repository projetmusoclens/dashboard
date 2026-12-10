const crypto = require('crypto');
const { SLUG } = require('./settings');

// Moments ajoutés par les utilisateurs au déroulé d'un événement (« contributions »), séparés des moments
// officiels de la fiche (administrateurs). Une contribution est privée tant que son auteur ne la partage pas :
// avec des personnes choisies pour ce moment (shared_with), ou avec celles à qui il partage tous ses moments
// (moment_shared_with de son compte). Les administrateurs voient toutes les contributions partagées, jamais
// les privées.

const MAX_PER_USER_AND_EVENT = 500;
const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

// Champs d'une contribution : mêmes champs qu'un moment de fiche ; null si l'heure est invalide.
function cleanUserMoment(input = {}) {
  const time = typeof input.time === 'string' && input.time ? Date.parse(input.time) : NaN;
  if (!Number.isFinite(time)) return null;
  return {
    time: new Date(time).toISOString(),
    kind: typeof input.kind === 'string' && SLUG.test(input.kind) ? input.kind : 'other',
    minute: text(input.minute, 12),
    team: text(input.team, 80),
    label: text(input.label, 300),
    // Source facultative : lien ou nom.
    source: text(input.source, 500),
  };
}

// Stockage : collection user_moments (MongoDB) ou mémoire (mode archive, tests).
function createUserMomentStore(getDb) {
  const memory = [];
  const collection = () => getDb()?.collection('user_moments') || null;
  let indexed = false;
  const ready = async () => {
    const moments = collection();
    if (moments && !indexed) {
      indexed = true;
      await moments.createIndex({ event: 1, time: 1 }, { name: 'event_time' }).catch(() => { indexed = false; });
    }
    return moments;
  };
  return {
    async listByEvent(event) {
      const moments = await ready();
      return moments ? moments.find({ event }).sort({ time: 1 }).toArray() : memory.filter((item) => item.event === event).map((item) => ({ ...item }));
    },
    async find(id) {
      const moments = await ready();
      return moments ? moments.findOne({ _id: String(id) }) : (memory.find((item) => item._id === String(id)) || null);
    },
    async count(event, userId) {
      const moments = await ready();
      return moments ? moments.countDocuments({ event, user_id: userId }) : memory.filter((item) => item.event === event && item.user_id === userId).length;
    },
    async insert(doc) {
      const moments = await ready();
      const stored = { ...doc, _id: crypto.randomUUID() };
      if (moments) await moments.insertOne(stored);
      else memory.push(stored);
      return stored;
    },
    async update(id, patch) {
      const moments = await ready();
      if (moments) {
        await moments.updateOne({ _id: String(id) }, { $set: patch });
        return moments.findOne({ _id: String(id) });
      }
      const item = memory.find((entry) => entry._id === String(id));
      if (item) Object.assign(item, patch);
      return item || null;
    },
    async remove(id) {
      const moments = await ready();
      if (moments) await moments.deleteOne({ _id: String(id) });
      else {
        const index = memory.findIndex((entry) => entry._id === String(id));
        if (index >= 0) memory.splice(index, 1);
      }
    },
  };
}

// Contributions d'un événement visibles par le lecteur : les siennes, et celles des autres qui lui sont
// partagées (toutes partagées pour un administrateur). users : comptes (pour les partages globaux et les noms).
function visibleUserMoments(items, viewer, users) {
  const viewerId = String(viewer.id);
  const byId = new Map(users.map((user) => [String(user.id), user]));
  const sharesAll = (ownerId) => (byId.get(ownerId)?.moment_shared_with || []).map(String);
  return items
    .filter((item) => {
      if (item.user_id === viewerId) return true;
      const recipients = [...(item.shared_with || []), ...sharesAll(item.user_id)];
      return viewer.role === 'admin' ? recipients.length > 0 : recipients.includes(viewerId);
    })
    .map((item) => {
      const owner = byId.get(item.user_id);
      const mine = item.user_id === viewerId;
      const { _id, shared_with: sharedWith, ...rest } = item;
      return {
        ...rest,
        id: String(_id),
        name: owner?.name || owner?.username || item.username || '',
        mine,
        // Destinataires : seulement pour l'auteur.
        ...(mine ? { shared_with: sharedWith || [], shared: (sharedWith || []).length > 0 || sharesAll(item.user_id).length > 0 } : {}),
      };
    });
}

module.exports = { MAX_PER_USER_AND_EVENT, cleanUserMoment, createUserMomentStore, visibleUserMoments };
