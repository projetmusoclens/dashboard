const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { createSettingsRoutes } = require('./settings');
const { DEFAULT_VOCABULARIES, cleanSettings } = require('../services/settings');

async function startApp() {
  const app = express();
  app.use(express.json());
  const routes = createSettingsRoutes({ getDb: () => null, safeHandler: (handler) => (req, res, next) => handler(req, res).catch(next) });
  routes.registerPublic(app);
  app.use((req, res, next) => { req.user = { username: req.headers['x-role'] || 'alice', role: req.headers['x-role'] === 'admin' ? 'admin' : 'annotateur' }; next(); });
  routes.register(app);
  const server = await new Promise((resolve) => { const s = app.listen(0, () => resolve(s)); });
  const call = async (method, path, body, role) => {
    const res = await fetch(`http://localhost:${server.address().port}${path}`, { method, headers: { 'content-type': 'application/json', ...(role ? { 'x-role': role } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: res.status, body: await res.json() };
  };
  return { server, call };
}

test('settings are cleaned: known sections and lists only, no duplicates, valid event types', () => {
  const settings = cleanSettings({
    app: { title: '  Manifs 2026 ' }, hack: 1,
    vocabularies: { emotion: ['Joie', 'Joie', '', { value: 'colere', label: 'Colère' }], inconnue: ['x'] },
    event_types: [{ id: 'Match Foot', label: 'Match', moment_kinds: ['goal', 'inconnu'] }, { id: '', label: 'sans id' }],
  });
  assert.deepEqual(settings.app, { title: 'Manifs 2026', subtitle: '' });
  assert.equal(settings.hack, undefined);
  assert.deepEqual(settings.vocabularies, { emotion: [{ value: 'Joie', label: 'Joie' }, { value: 'colere', label: 'Colère' }] });
  assert.deepEqual(settings.event_types.map((type) => [type.id, type.moment_kinds]), [['match_foot', ['goal']]]);
});

test('custom dimensions and moment kinds are cleaned and usable in event types', () => {
  const settings = cleanSettings({
    custom_dimensions: [
      { label: ' Rôle de l’État ', kind: 'multiple', tab: 'actors', options: ['Arbitre', 'Arbitre', 'Cible'] },
      { label: 'Ressenti', kind: 'scale', tab: 'inconnu', options: ['ignorée'] },
      { label: 'Rôle de l’État', kind: 'text' },
      { label: '' },
    ],
    custom_moment_kinds: [{ label: 'Chant', icon: '🎵🎵🎵' }, { label: 'But', id: 'goal' }],
    event_types: [{ id: 'concert', label: 'Concert', moment_kinds: ['chant', 'start', 'inconnu'] }],
  });
  assert.deepEqual(settings.custom_dimensions, [
    { id: 'role_de_l_etat', label: 'Rôle de l’État', kind: 'multiple', tab: 'actors', options: [{ value: 'Arbitre', label: 'Arbitre' }, { value: 'Cible', label: 'Cible' }] },
    { id: 'ressenti', label: 'Ressenti', kind: 'scale', tab: '', options: [] },
  ]);
  assert.deepEqual(settings.custom_moment_kinds, [{ id: 'chant', label: 'Chant', icon: '🎵🎵' }]);
  assert.deepEqual(settings.event_types[0].moment_kinds, ['chant', 'start']);
  // Type de moment déjà enregistré : accepté dans un type d'événement envoyé seul.
  assert.deepEqual(cleanSettings({ event_types: [{ id: 'c', label: 'C', moment_kinds: ['chant'] }] }, { custom_moment_kinds: [{ id: 'chant' }] }).event_types[0].moment_kinds, ['chant']);
});

test('everyone reads the settings, the title is public, only admins change them', async () => {
  const { server, call } = await startApp();
  try {
    assert.equal((await call('GET', '/api/settings/public')).body.app.title, 'Heimdall');
    const defaults = (await call('GET', '/api/settings')).body;
    assert.deepEqual(defaults.vocabularies.emotion, DEFAULT_VOCABULARIES.emotion);
    assert.ok(defaults.event_types.some((type) => type.id === 'demonstration'));

    assert.equal((await call('PUT', '/api/settings', { app: { title: 'X' } })).status, 403);
    const saved = await call('PUT', '/api/settings', { app: { title: 'Manifs 2026', subtitle: 'X et Bluesky' }, vocabularies: { emotion: ['Joie', 'Colère'] } }, 'admin');
    assert.deepEqual([saved.body.app.title, saved.body.vocabularies.emotion.length, saved.body.vocabularies.issue.length, saved.body.updated_by], ['Manifs 2026', 2, DEFAULT_VOCABULARIES.issue.length, 'admin']);
    // Une autre section ne fait pas perdre la précédente ; une liste vide revient à la liste par défaut.
    const again = await call('PUT', '/api/settings', { vocabularies: { emotion: [] } }, 'admin');
    assert.deepEqual([again.body.app.title, again.body.vocabularies.emotion.length], ['Manifs 2026', DEFAULT_VOCABULARIES.emotion.length]);
    assert.equal((await call('GET', '/api/settings/public')).body.app.title, 'Manifs 2026');
    // Dimensions et moments personnalisés : enregistrés, renvoyés, et le nouveau moment est proposé.
    const custom = await call('PUT', '/api/settings', { custom_dimensions: [{ label: 'Cible', kind: 'text' }], custom_moment_kinds: [{ label: 'Chant', icon: '♪' }] }, 'admin');
    assert.deepEqual([custom.body.custom_dimensions.map((d) => d.id), custom.body.custom_moment_kinds.map((k) => k.id), custom.body.moment_kinds.includes('chant'), custom.body.app.title], [['cible'], ['chant'], true, 'Manifs 2026']);
    const types = await call('PUT', '/api/settings', { event_types: [{ id: 'concert', label: 'Concert', moment_kinds: ['chant'] }] }, 'admin');
    assert.deepEqual(types.body.event_types[0].moment_kinds, ['chant']);
  } finally {
    server.close();
  }
});

test('APP_TITLE / APP_SUBTITLE give each instance its own default title', async () => {
  const previous = [process.env.APP_TITLE, process.env.APP_SUBTITLE];
  process.env.APP_TITLE = 'Manifestations étudiantes';
  process.env.APP_SUBTITLE = 'Tweets';
  const { server, call } = await startApp();
  try {
    assert.deepEqual((await call('GET', '/api/settings/public')).body.app, { title: 'Manifestations étudiantes', subtitle: 'Tweets' });
  } finally {
    server.close();
    ['APP_TITLE', 'APP_SUBTITLE'].forEach((key, index) => { if (previous[index] === undefined) delete process.env[key]; else process.env[key] = previous[index]; });
  }
});

