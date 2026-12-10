const { requireAdmin } = require('../middleware/auth');
const { EVENT_ID, cleanSheet, createSheetStore, listSheets } = require('../services/eventSheets');
const { MAX_PER_USER_AND_EVENT, cleanUserMoment, createUserMomentStore, visibleUserMoments } = require('../services/userMoments');

const publicProfile = (user) => ({ id: String(user.id), username: user.username, name: user.name || user.username });

// Fiches des événements de collecte : lecture pour tous, modification par les administrateurs.
// Contributions : moments ajoutés par chacun au déroulé, privés ou partagés (voir services/userMoments.js).
function registerEventSheetRoutes(app, { getDb, getStore, userAuth, safeHandler }) {
  const store = createSheetStore(getDb);
  const moments = createUserMomentStore(getDb);
  const listUsers = async () => (getStore ? getStore().listUsers() : []);
  // Destinataires valides : comptes actifs, sans l'auteur lui-même.
  const recipients = async (input, authorId) => {
    if (!Array.isArray(input)) return null;
    const known = new Set((await listUsers()).filter((user) => user.active !== false).map((user) => String(user.id)));
    return [...new Set(input.map(String))].filter((id) => id !== String(authorId) && known.has(id));
  };
  const visible = async (event, viewer) => visibleUserMoments(await moments.listByEvent(event), viewer, await listUsers());
  const visibleOne = async (event, viewer, id) => (await visible(event, viewer)).find((item) => item.id === String(id)) || null;

  app.get('/api/event-sheets', safeHandler(async (req, res) => res.json({ sheets: await listSheets(store) })));

  app.put('/api/event-sheets/:event', requireAdmin, safeHandler(async (req, res) => {
    const event = String(req.params.event);
    if (!EVENT_ID.test(event)) return res.status(400).json({ error: 'Identifiant d’événement invalide.' });
    await store.save(event, { ...cleanSheet(req.body), updated_at: new Date().toISOString(), updated_by: req.user.username });
    const sheet = (await listSheets(store)).find((item) => item.event === event);
    return res.json({ sheet });
  }));

  // Revenir à la fiche pré-remplie (ou supprimer une fiche sans valeurs par défaut).
  app.delete('/api/event-sheets/:event', requireAdmin, safeHandler(async (req, res) => {
    const event = String(req.params.event);
    if (!EVENT_ID.test(event)) return res.status(400).json({ error: 'Identifiant d’événement invalide.' });
    await store.remove(event);
    return res.json({ sheet: (await listSheets(store)).find((item) => item.event === event) || null });
  }));

  // Partage global : chacun choisit qui voit tous ses moments (indépendant du partage des annotations).
  app.get('/api/user-moments/shares', safeHandler(async (req, res) => {
    const users = await listUsers();
    const byId = new Map(users.map((user) => [String(user.id), user]));
    const sharedWith = (req.user.moment_shared_with || []).map((id) => byId.get(String(id))).filter(Boolean).map(publicProfile);
    const sharedWithMe = users.filter((user) => (user.moment_shared_with || []).map(String).includes(String(req.user.id))).map(publicProfile);
    return res.json({ shared_with: sharedWith, shared_with_me: sharedWithMe });
  }));

  app.put('/api/user-moments/shares', safeHandler(async (req, res) => {
    const ids = await recipients(req.body?.user_ids, req.user.id);
    if (!ids) return res.status(400).json({ error: 'user_ids requis.' });
    await getStore().updateUser(req.user.id, { moment_shared_with: ids });
    userAuth?.forget(req.user.id);
    return res.json({ shared_with: ids });
  }));

  // Contributions d'un événement visibles par le lecteur.
  app.get('/api/user-moments', safeHandler(async (req, res) => {
    const event = String(req.query.event || '');
    if (!EVENT_ID.test(event)) return res.status(400).json({ error: 'Identifiant d’événement invalide.' });
    return res.json({ moments: await visible(event, req.user) });
  }));

  app.post('/api/user-moments', safeHandler(async (req, res) => {
    const event = String(req.body?.event || '');
    if (!EVENT_ID.test(event)) return res.status(400).json({ error: 'Identifiant d’événement invalide.' });
    const fields = cleanUserMoment(req.body);
    if (!fields) return res.status(400).json({ error: 'Heure du moment invalide.' });
    const userId = String(req.user.id);
    if (await moments.count(event, userId) >= MAX_PER_USER_AND_EVENT) return res.status(400).json({ error: `${MAX_PER_USER_AND_EVENT} moments au plus par personne et par événement.` });
    const now = new Date().toISOString();
    const doc = await moments.insert({ event, ...fields, user_id: userId, username: req.user.username, shared_with: (await recipients(req.body?.shared_with, userId)) || [], created_at: now, updated_at: now });
    return res.status(201).json({ moment: await visibleOne(event, req.user, doc._id) });
  }));

  // Modification (champs et/ou destinataires) : seulement par l'auteur.
  app.put('/api/user-moments/:id', safeHandler(async (req, res) => {
    const item = await moments.find(req.params.id);
    if (!item) return res.status(404).json({ error: 'Moment introuvable.' });
    if (item.user_id !== String(req.user.id)) return res.status(403).json({ error: 'Seul l’auteur peut modifier ce moment.' });
    const patch = { updated_at: new Date().toISOString() };
    if (req.body?.time !== undefined) {
      const fields = cleanUserMoment(req.body);
      if (!fields) return res.status(400).json({ error: 'Heure du moment invalide.' });
      Object.assign(patch, fields);
    }
    const sharedWith = await recipients(req.body?.shared_with, item.user_id);
    if (sharedWith) patch.shared_with = sharedWith;
    await moments.update(item._id, patch);
    return res.json({ moment: await visibleOne(item.event, req.user, item._id) });
  }));

  // Suppression : par l'auteur, ou par un administrateur (modération) si le moment lui est visible.
  app.delete('/api/user-moments/:id', safeHandler(async (req, res) => {
    const item = await moments.find(req.params.id);
    const allowed = item && (item.user_id === String(req.user.id) || (req.user.role === 'admin' && await visibleOne(item.event, req.user, item._id)));
    if (!allowed) return res.status(item ? 403 : 404).json({ error: item ? 'Suppression non autorisée.' : 'Moment introuvable.' });
    await moments.remove(item._id);
    return res.json({ ok: true });
  }));

  // Promotion (administrateurs) : la contribution devient un moment officiel de la fiche, puis est retirée
  // des contributions (pour ne pas l'afficher deux fois).
  app.post('/api/user-moments/:id/promote', requireAdmin, safeHandler(async (req, res) => {
    const item = await moments.find(req.params.id);
    if (!item || !await visibleOne(item.event, req.user, item._id)) return res.status(404).json({ error: 'Moment introuvable.' });
    const current = (await listSheets(store)).find((sheet) => sheet.event === item.event) || { event: item.event, moments: [] };
    const official = { time: item.time, kind: item.kind, minute: item.minute, team: item.team, label: item.label, source: item.source || '' };
    await store.save(item.event, { ...cleanSheet({ ...current, moments: [...current.moments, official] }), updated_at: new Date().toISOString(), updated_by: req.user.username });
    await moments.remove(item._id);
    return res.json({ sheet: (await listSheets(store)).find((sheet) => sheet.event === item.event) });
  }));
}

module.exports = { registerEventSheetRoutes };
