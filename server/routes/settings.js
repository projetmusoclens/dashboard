const { requireAdmin } = require('../middleware/auth');
const { cleanSettings, createSettingsStore, mergeSettings } = require('../services/settings');

// Réglages du dashboard : titre (public, pour l'écran de connexion), listes d'annotation et types
// d'événement (comptes connectés), modification par les administrateurs.
function createSettingsRoutes({ getDb, safeHandler }) {
  const store = createSettingsStore(getDb);
  const current = async () => mergeSettings(await store.load());

  function registerPublic(app) {
    app.get('/api/settings/public', safeHandler(async (req, res) => res.json({ app: (await current()).app })));
  }

  function register(app) {
    app.get('/api/settings', safeHandler(async (req, res) => res.json(await current())));

    // Enregistre les sections envoyées (app, vocabularies, event_types, custom_dimensions, custom_moment_kinds,
    // collection_labels, event_labels) ;
    // les autres sont conservées.
    // Une liste envoyée vide revient à la liste par défaut.
    app.put('/api/settings', requireAdmin, safeHandler(async (req, res) => {
      const saved = await store.load();
      const update = cleanSettings(req.body || {}, saved);
      const vocabularies = { ...(saved.vocabularies || {}), ...(update.vocabularies || {}) };
      Object.keys(vocabularies).forEach((key) => { if (!vocabularies[key].length) delete vocabularies[key]; });
      await store.save({
        ...saved,
        ...update,
        vocabularies,
        updated_at: new Date().toISOString(),
        updated_by: req.user.username,
      });
      return res.json(await current());
    }));
  }

  return { registerPublic, register };
}

module.exports = { createSettingsRoutes };
