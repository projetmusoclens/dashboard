const test = require('node:test');
const assert = require('node:assert/strict');
const { matchMoments, mergeSheet } = require('./match-moments');

const play = (id, type, wallclock, extra = {}) => ({ id, type: { type }, wallclock, clock: { displayValue: extra.minute || '' }, ...extra });
const summary = {
  header: { competitions: [{ competitors: [{ team: { displayName: 'Spain' } }, { team: { displayName: 'Belgium' } }] }] },
  commentary: [
    { play: play('2', 'foul', '2026-07-10T19:02:00Z', { minute: "2'", text: 'Lamine Yamal (Spain) wins a free kick in the defensive half.', team: { displayName: 'Belgium' }, participants: [{ athlete: { displayName: 'Nicolas Raskin' } }, { athlete: { displayName: 'Lamine Yamal' } }] }) },
    { play: play('3', 'foul', '2026-07-10T19:05:00Z', { minute: "5'", text: 'Kevin De Bruyne (Belgium) wins a free kick in the attacking half.', team: { displayName: 'Spain' }, participants: [{ athlete: { displayName: 'Rodri' } }, { athlete: { displayName: 'Kevin De Bruyne' } }] }) },
    { play: play('4', 'corner-awarded', '2026-07-10T19:07:00Z', { minute: "7'", text: 'Corner, Spain. Conceded by Arthur Theate.', team: { displayName: 'Spain' } }) },
    { play: play('5', 'goal', '2026-07-10T19:30:10Z', { minute: "30'", text: 'Goal! Spain 1, Belgium 0.', team: { displayName: 'Spain' }, participants: [{ athlete: { displayName: 'Fabián Ruiz' } }] }) },
    { play: play('6', 'start-delay', '2026-07-10T20:07:00Z', { minute: "67'", text: 'Delay in match for a drinks break.' }) },
    { play: play('7', 'start-delay', '2026-07-10T20:07:12Z', { minute: "67'", text: 'Delay in match for a drinks break.' }) },
    { play: play('8', 'end-delay', '2026-07-10T20:10:00Z', { minute: "70'" }) },
    { play: play('9', 'substitution', '2026-07-10T20:19:00Z', { minute: "79'", text: 'Substitution, Spain. Nico Williams replaces Mikel Oyarzabal.', team: { displayName: 'Spain' } }) },
    { text: 'Lineups are announced.' },
  ],
  keyEvents: [play('1', 'kickoff', '2026-07-10T19:00:36Z'), play('5', 'goal', '2026-07-10T19:30:10Z', { minute: "30'", team: { displayName: 'Spain' }, participants: [{ athlete: { displayName: 'Fabián Ruiz' } }] })],
};

test('ESPN plays become dashboard moments: French labels and teams, minor facts, no duplicates', () => {
  const moments = matchMoments(summary);
  assert.deepEqual(moments.map((moment) => [moment.kind, moment.minute, moment.team, moment.label]), [
    ['kickoff', '', '', 'Coup d’envoi'],
    ['foul', '2', 'Belgique', 'Nicolas Raskin sur Lamine Yamal'],
    ['free_kick', '5', 'Belgique', 'faute de Rodri sur Kevin De Bruyne'],
    ['corner', '7', 'Espagne', 'concédé par Arthur Theate'],
    ['goal', '30', 'Espagne', 'Fabián Ruiz'],
    ['cooling_break', '67', '', ''],
    ['substitution', '79', 'Espagne', 'Nico Williams remplace Mikel Oyarzabal'],
  ]);
  assert.equal(moments[0].time, '2026-07-10T19:00:36Z');
});

test('merging replaces the match kinds of a sheet and keeps the others', () => {
  const sheet = { event: 'esp_bel_qf', kickoff_at: null, notes: 'Remarque.', moments: [
    { time: '2026-07-10T19:31:00Z', kind: 'goal', minute: '31', team: 'Espagne', label: 'ancien' },
    { time: '2026-07-10T19:40:00Z', kind: 'highlight', minute: '', team: '', label: 'Tifo' },
  ] };
  const data = { espn_id: '760511', kickoff: '2026-07-10T19:00:36Z', moments: matchMoments(summary) };
  const merged = mergeSheet(sheet, data);
  assert.equal(merged.kickoff_at, '2026-07-10T19:00:36Z');
  assert.deepEqual(merged.moments.filter((moment) => moment.kind === 'goal').map((moment) => moment.label), ['Fabián Ruiz']);
  assert.ok(merged.moments.some((moment) => moment.label === 'Tifo'));
  assert.equal(merged.moments.length, 8);
  assert.match(merged.notes, /^Remarque\.\nFaits de jeu : fil commenté ESPN \(match 760511\)/);
  assert.equal(mergeSheet(merged, data).notes, merged.notes);
});
