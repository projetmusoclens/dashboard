const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { registerEventSheetRoutes } = require('./eventSheets');
const { cleanSheet } = require('../services/eventSheets');

// Application minimale : l'utilisateur est choisi par l'en-tête x-role (l'authentification a ses propres tests).
async function startApp() {
  const app = express();
  app.use(express.json());
  app.use((req, res, next) => { req.user = { username: req.headers['x-role'] || 'alice', role: req.headers['x-role'] === 'admin' ? 'admin' : 'annotateur' }; next(); });
  registerEventSheetRoutes(app, { getDb: () => null, safeHandler: (handler) => (req, res, next) => handler(req, res).catch(next) });
  const server = await new Promise((resolve) => { const s = app.listen(0, () => resolve(s)); });
  const call = async (method, path, body, role) => {
    const res = await fetch(`http://localhost:${server.address().port}${path}`, { method, headers: { 'content-type': 'application/json', ...(role ? { 'x-role': role } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: res.status, body: await res.json() };
  };
  return { server, call };
}

test('sheets are cleaned: known fields only, valid moments sorted by time', () => {
  const sheet = cleanSheet({
    title: '  France – Angleterre ', teams: ['France', 'Angleterre', 'Extra'], kickoff_at: '2026-07-18T21:00:00Z', hack: 'x',
    moments: [
      { time: '2026-07-18T21:40:00Z', kind: 'goal', minute: '40', team: 'France', label: 'But', source: '  https://www.lequipe.fr/match  ' },
      { time: 'pas une date', kind: 'goal' },
      { time: '2026-07-18T21:00:00Z', kind: 'Pas valide !', label: 'Coup d’envoi' },
      { time: '2026-07-18T21:50:00Z', kind: 'chant', label: 'Type ajouté dans les réglages' },
    ],
  });
  assert.equal(sheet.title, 'France – Angleterre');
  assert.deepEqual([sheet.teams, sheet.type], [['France', 'Angleterre', 'Extra'], 'other']);
  assert.equal(sheet.hack, undefined);
  assert.deepEqual(sheet.moments.map((moment) => [moment.time, moment.kind]), [['2026-07-18T21:00:00.000Z', 'other'], ['2026-07-18T21:40:00.000Z', 'goal'], ['2026-07-18T21:50:00.000Z', 'chant']]);
  // Source facultative : gardée sans espaces autour, vide si absente.
  assert.deepEqual(sheet.moments.map((moment) => moment.source), ['', 'https://www.lequipe.fr/match', '']);
});

test('everyone reads the prefilled sheets; only admins change or reset them', async () => {
  const { server, call } = await startApp();
  try {
    const list = await call('GET', '/api/event-sheets');
    const finale = list.body.sheets.find((sheet) => sheet.event === 'esp_arg_finale');
    assert.deepEqual([finale.customized, finale.kickoff_at, finale.moments[0].kind], [false, '2026-07-19T19:00:00.000Z', 'kickoff']);
    assert.ok(finale.moments.some((moment) => moment.kind === 'goal' && moment.minute === '106'));

    const edit = { ...finale, score: '2-1', moments: [...finale.moments, { time: '2026-07-19T19:30:00Z', kind: 'goal', minute: '30', team: 'Espagne', label: 'But' }] };
    const expected = finale.moments.length + 1;
    assert.equal((await call('PUT', '/api/event-sheets/esp_arg_finale', edit)).status, 403);
    const saved = await call('PUT', '/api/event-sheets/esp_arg_finale', edit, 'admin');
    assert.deepEqual([saved.status, saved.body.sheet.customized, saved.body.sheet.score, saved.body.sheet.moments.length, saved.body.sheet.updated_by], [200, true, '2-1', expected, 'admin']);
    assert.equal((await call('GET', '/api/event-sheets')).body.sheets.find((sheet) => sheet.event === 'esp_arg_finale').score, '2-1');

    const created = await call('PUT', '/api/event-sheets/nouveau_match', { title: 'Nouveau' }, 'admin');
    assert.equal(created.body.sheet.title, 'Nouveau');
    assert.equal((await call('PUT', '/api/event-sheets/mauvais id!', {}, 'admin')).status, 400);

    assert.equal((await call('DELETE', '/api/event-sheets/esp_arg_finale')).status, 403);
    const reset = await call('DELETE', '/api/event-sheets/esp_arg_finale', null, 'admin');
    assert.deepEqual([reset.body.sheet.customized, reset.body.sheet.score], [false, finale.score]);
    assert.equal((await call('DELETE', '/api/event-sheets/nouveau_match', null, 'admin')).body.sheet, null);
  } finally {
    server.close();
  }
});

test('EVENT_SHEET_SEEDS=none hides the prefilled sheets (other corpus)', async () => {
  const previous = process.env.EVENT_SHEET_SEEDS;
  process.env.EVENT_SHEET_SEEDS = 'none';
  const { server, call } = await startApp();
  try {
    assert.deepEqual((await call('GET', '/api/event-sheets')).body.sheets, []);
    await call('PUT', '/api/event-sheets/manif_6_10', { title: 'Manifestation du 6 octobre', type: 'demonstration' }, 'admin');
    assert.deepEqual((await call('GET', '/api/event-sheets')).body.sheets.map((sheet) => [sheet.event, sheet.type]), [['manif_6_10', 'demonstration']]);
  } finally {
    server.close();
    if (previous === undefined) delete process.env.EVENT_SHEET_SEEDS; else process.env.EVENT_SHEET_SEEDS = previous;
  }
});

// Application avec de vrais comptes (stockage mémoire) : l'utilisateur est choisi par l'en-tête x-user.
async function startAppWithUsers() {
  const { createMemoryStore } = require('../services/accounts');
  const accounts = createMemoryStore();
  const users = {};
  for (const [username, role] of [['admin', 'admin'], ['alice', 'annotateur'], ['bob', 'annotateur'], ['carole', 'annotateur']]) {
    users[username] = await accounts.insertUser({ username, name: username.toUpperCase(), role, active: true });
  }
  const app = express();
  app.use(express.json());
  app.use(async (req, res, next) => { req.user = await accounts.findUserById(users[req.headers['x-user']].id); next(); });
  registerEventSheetRoutes(app, { getDb: () => null, getStore: () => accounts, userAuth: { forget: () => {} }, safeHandler: (handler) => (req, res, next) => handler(req, res).catch(next) });
  const server = await new Promise((resolve) => { const s = app.listen(0, () => resolve(s)); });
  const call = async (method, path, body, user) => {
    const res = await fetch(`http://localhost:${server.address().port}${path}`, { method, headers: { 'content-type': 'application/json', 'x-user': user }, body: body ? JSON.stringify(body) : undefined });
    return { status: res.status, body: await res.json() };
  };
  return { server, call, users };
}

test('contributions: private by default, shared per moment or globally, admins see only shared ones', async () => {
  const { server, call, users } = await startAppWithUsers();
  const list = async (user) => (await call('GET', '/api/user-moments?event=match_1', null, user)).body.moments.map((item) => item.label);
  try {
    const priv = await call('POST', '/api/user-moments', { event: 'match_1', time: '2026-07-18T21:10:00Z', kind: 'offside', label: 'privé', source: 'Le Monde' }, 'alice');
    assert.equal(priv.body.moment.source, 'Le Monde');
    assert.deepEqual([priv.status, priv.body.moment.mine, priv.body.moment.shared, priv.body.moment.name], [201, true, false, 'ALICE']);
    assert.equal((await call('POST', '/api/user-moments', { event: 'match_1', time: 'nope' }, 'alice')).status, 400);
    assert.equal((await call('POST', '/api/user-moments', { event: 'mauvais id!', time: '2026-07-18T21:10:00Z' }, 'alice')).status, 400);
    const toBob = await call('POST', '/api/user-moments', { event: 'match_1', time: '2026-07-18T21:20:00Z', kind: 'free_kick', label: 'pour bob', shared_with: [users.bob.id, users.alice.id, 'inconnu'] }, 'alice');
    assert.deepEqual(toBob.body.moment.shared_with, [users.bob.id]);

    assert.deepEqual(await list('alice'), ['privé', 'pour bob']);
    assert.deepEqual(await list('bob'), ['pour bob']);
    assert.deepEqual(await list('carole'), []);
    assert.deepEqual(await list('admin'), ['pour bob']);
    const seen = (await call('GET', '/api/user-moments?event=match_1', null, 'bob')).body.moments[0];
    assert.deepEqual([seen.mine, seen.shared_with, seen.name], [false, undefined, 'ALICE']);

    // Partage de tous ses moments avec carole : elle voit aussi le moment privé.
    assert.deepEqual((await call('PUT', '/api/user-moments/shares', { user_ids: [users.carole.id] }, 'alice')).body.shared_with, [users.carole.id]);
    assert.deepEqual(await list('carole'), ['privé', 'pour bob']);
    assert.deepEqual(await list('admin'), ['privé', 'pour bob']);
    assert.deepEqual((await call('GET', '/api/user-moments/shares', null, 'carole')).body.shared_with_me.map((user) => user.username), ['alice']);
    await call('PUT', '/api/user-moments/shares', { user_ids: [] }, 'alice');

    // Seule l'autrice modifie ; l'administrateur supprime un moment partagé, pas un privé.
    assert.equal((await call('PUT', `/api/user-moments/${toBob.body.moment.id}`, { label: 'x' }, 'bob')).status, 403);
    const edited = await call('PUT', `/api/user-moments/${priv.body.moment.id}`, { time: '2026-07-18T21:11:00Z', kind: 'corner', label: 'corner', shared_with: [users.bob.id] }, 'alice');
    assert.deepEqual([edited.body.moment.kind, edited.body.moment.shared], ['corner', true]);
    await call('PUT', `/api/user-moments/${priv.body.moment.id}`, { shared_with: [] }, 'alice');
    assert.equal((await call('DELETE', `/api/user-moments/${priv.body.moment.id}`, null, 'admin')).status, 403);
    assert.equal((await call('DELETE', `/api/user-moments/${priv.body.moment.id}`, null, 'bob')).status, 403);

    // Promotion : le moment partagé devient officiel et quitte les contributions.
    assert.equal((await call('POST', `/api/user-moments/${toBob.body.moment.id}/promote`, null, 'bob')).status, 403);
    const promoted = await call('POST', `/api/user-moments/${toBob.body.moment.id}/promote`, null, 'admin');
    assert.deepEqual(promoted.body.sheet.moments.map((moment) => [moment.kind, moment.label]), [['free_kick', 'pour bob']]);
    assert.deepEqual(await list('alice'), ['corner']);
    assert.equal((await call('DELETE', `/api/user-moments/${priv.body.moment.id}`, null, 'alice')).status, 200);
    assert.deepEqual(await list('alice'), []);
  } finally {
    server.close();
  }
});
