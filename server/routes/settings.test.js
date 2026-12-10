const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { createSettingsRoutes } = require('./settings');
const { DEFAULT_VOCABULARIES, cleanSettings, mergeSettings } = require('../services/settings');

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
    custom_moment_kinds: [{ label: 'Chant', icon: '🎵🎵🎵' }, { label: 'Relance', minor: true }, { label: 'But', id: 'goal' }],
    event_types: [{ id: 'concert', label: 'Concert', moment_kinds: ['chant', 'start', 'inconnu'] }],
  });
  assert.deepEqual(settings.custom_dimensions, [
    { id: 'role_de_l_etat', label: 'Rôle de l’État', kind: 'multiple', tab: 'actors', options: [{ value: 'Arbitre', label: 'Arbitre' }, { value: 'Cible', label: 'Cible' }] },
    { id: 'ressenti', label: 'Ressenti', kind: 'scale', tab: '', options: [] },
  ]);
  assert.deepEqual(settings.custom_moment_kinds, [{ id: 'chant', label: 'Chant', minor: false }, { id: 'relance', label: 'Relance', minor: true }]);
  assert.equal(settings.moment_kinds_version, 2);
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

test('minor moment kinds: match facts, custom kinds marked minor, added to a sport type saved before them', () => {
  const merged = mergeSettings({
    custom_moment_kinds: [{ id: 'chant', label: 'Chant', icon: '♪' }, { id: 'relance', label: 'Relance', minor: true }],
    event_types: [{ id: 'sport_match', label: 'Match', moment_kinds: ['kickoff', 'goal'] }, { id: 'concert', label: 'Concert', moment_kinds: ['chant'] }],
  });
  assert.ok(['offside', 'free_kick', 'corner', 'relance'].every((kind) => merged.minor_moment_kinds.includes(kind)));
  assert.ok(!merged.minor_moment_kinds.includes('disallowed_goal') && merged.moment_kinds.includes('disallowed_goal'));
  assert.deepEqual(merged.custom_moment_kinds, [{ id: 'chant', label: 'Chant', minor: false }, { id: 'relance', label: 'Relance', minor: true }]);
  const sport = merged.event_types.find((type) => type.id === 'sport_match');
  assert.deepEqual(sport.moment_kinds.slice(0, 3), ['kickoff', 'goal', 'disallowed_goal']);
  assert.ok(sport.moment_kinds.includes('offside'));
  assert.deepEqual(merged.event_types.find((type) => type.id === 'concert').moment_kinds, ['chant']);
  // Types réenregistrés depuis : le choix de l'administrateur est respecté.
  const chosen = mergeSettings({ moment_kinds_version: 2, event_types: [{ id: 'sport_match', label: 'Match', moment_kinds: ['kickoff', 'goal'] }] });
  assert.deepEqual(chosen.event_types[0].moment_kinds, ['kickoff', 'goal']);
});

test('event display names: kept as typed, empty names dropped, saved and read back by everyone', async () => {
  assert.deepEqual(cleanSettings({ event_labels: { manif_6_10: '  Manifestation du 6 octobre ', manif_10_10: '', '': 'x' } }).event_labels, { manif_6_10: 'Manifestation du 6 octobre' });
  assert.equal(cleanSettings({ event_labels: ['x'] }).event_labels, undefined);
  assert.deepEqual(mergeSettings({}).event_labels, {});
  const { server, call } = await startApp();
  try {
    assert.equal((await call('PUT', '/api/settings', { event_labels: { manif_6_10: 'Manif 6/10' } })).status, 403);
    assert.equal((await call('PUT', '/api/settings', { event_labels: { manif_6_10: 'Manif 6/10' } }, 'admin')).status, 200);
    assert.deepEqual((await call('GET', '/api/settings')).body.event_labels, { manif_6_10: 'Manif 6/10' });
    // Une autre section enregistrée ne touche pas aux noms des événements.
    await call('PUT', '/api/settings', { app: { title: 'Autre' } }, 'admin');
    assert.deepEqual((await call('GET', '/api/settings')).body.event_labels, { manif_6_10: 'Manif 6/10' });
  } finally {
    server.close();
  }
});
