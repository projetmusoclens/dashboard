#!/usr/bin/env node
// Faits de jeu des matchs (majeurs et mineurs) depuis le fil commenté public d'ESPN, ajoutés comme moments
// officiels aux fiches d'événement.
//
//   node scripts/match-moments.js build
//       Récupère les données ESPN des matchs de MATCHES et écrit scripts/data/match-moments.json (à relire).
//   node scripts/match-moments.js apply --api https://145-239-80-211.sslip.io [--dry-run]
//       Se connecte avec un compte administrateur (identifiant et mot de passe demandés) et enregistre les
//       moments dans les fiches, par l'API (mêmes contrôles que depuis le dashboard). --dry-run montre ce qui
//       changerait sans rien enregistrer.
//
// Dans chaque fiche, les moments des types produits ici (coup d'envoi, buts, cartons… et faits mineurs) sont
// remplacés par ceux d'ESPN ; les autres (temps fort, types ajoutés dans les réglages…) sont gardés.
// L'heure de chaque moment est l'heure réelle (UTC) donnée par ESPN, la minute celle du match.

const fs = require('fs');
const path = require('path');
const readline = require('readline');

const OUTPUT = path.join(__dirname, 'data', 'match-moments.json');
const ESPN = 'https://site.api.espn.com/apis/site/v2/sports/soccer/fifa.world/summary?event=';

// Événement de la collecte (collection_context.event) → identifiant du match chez ESPN.
const MATCHES = {
  mexico_opening: '760415',
  france_paraguay: '760503',
  fra_mar_qf: '760510',
  esp_bel_qf: '760511',
  nor_eng_qf: '760512',
  arg_sui_qf: '760513',
  fra_esp_df: '760514',
  eng_arg_df: '760515',
  fra_eng_pf: '760516',
  esp_arg_finale: '760517',
};

// Noms des équipes comme dans les fiches.
const TEAMS = {
  Mexico: 'Mexique', 'South Africa': 'Afrique du Sud', Paraguay: 'Paraguay', France: 'France', Morocco: 'Maroc', Spain: 'Espagne',
  Belgium: 'Belgique', Norway: 'Norvège', England: 'Angleterre', Argentina: 'Argentine', Switzerland: 'Suisse',
};

// Types remplacés dans les fiches (ceux que ce script produit).
const REPLACED_KINDS = new Set([
  'kickoff', 'goal', 'disallowed_goal', 'penalty', 'yellow_card', 'red_card', 'substitution', 'var', 'halftime', 'second_half', 'extra_time', 'end',
  'free_kick', 'offside', 'corner', 'shot_on_target', 'shot_off_target', 'save', 'woodwork', 'foul', 'injury', 'cooling_break', 'added_time',
]);

const team = (name) => TEAMS[name] || name || '';
const minuteOf = (play) => String(play.clock?.displayValue || '').replace(/'/g, '').trim();
const names = (play) => (play.participants || []).map((item) => item.athlete?.displayName).filter(Boolean);
const match = (text, pattern) => (pattern.exec(text || '') || [])[1] || '';

// Un événement ESPN → un moment du dashboard (ou null pour ce qui n'est pas retenu : fin d'arrêt de jeu, passe…).
function toMoment(play, { teams, extraTime }) {
  const type = play.type?.type || '';
  const text = play.text || '';
  const [first, second] = names(play);
  const own = team(play.team?.displayName);
  const other = teams.find((item) => item !== own) || '';
  const base = { time: play.wallclock, minute: minuteOf(play), team: '', label: '' };
  const moment = (kind, label, side = own) => ({ ...base, kind, team: side, label });

  if (type === 'kickoff') return moment('kickoff', 'Coup d’envoi', '');
  if (type === 'halftime') return moment('halftime', 'Mi-temps', '');
  if (type === 'start-2nd-half') return moment('second_half', 'Reprise', '');
  if (type === 'end-regular-time') return moment('end', extraTime ? 'Fin du temps réglementaire' : '', '');
  if (type === 'start-extra-time') return moment('extra_time', '', '');
  if (type === 'halftime-extra-time') return moment('halftime', 'Mi-temps de la prolongation', '');
  if (type === 'start-2nd-half-extra-time') return moment('second_half', 'Reprise de la prolongation', '');
  if (type === 'end-extra-time') return moment('end', 'après prolongation', '');
  if (type === 'penalty---scored') return moment('goal', `${first} (penalty)`);
  if (type === 'own-goal' || /own goal/i.test(text)) return moment('goal', `${first} (contre son camp)`);
  if (type.startsWith('goal')) return moment('goal', type.includes('header') ? `${first} (tête)` : first);
  if (type.startsWith('penalty---')) return moment('penalty', `${type.includes('saved') ? 'arrêté' : 'manqué'} : ${first}`);
  if (type === 'deleted-after-review') return moment('disallowed_goal', `But de ${first} annulé après VAR`);
  if (type.startsWith('var')) return moment(/goal/i.test(text) ? 'disallowed_goal' : 'var', `VAR : ${text.replace(/^VAR Decision:\s*/i, '').replace(/\s*\(.*?\)\.?$/, '')}`);
  if (type === 'yellow-card') return moment('yellow_card', first);
  if (type === 'red-card') return moment('red_card', first);
  if (type === 'substitution') {
    const [, incoming, outgoing] = /\.\s*(.+?) replaces (.+?)\.?$/.exec(text) || [];
    return moment('substitution', incoming ? `${incoming} remplace ${outgoing}` : names(play).join(' / '));
  }
  // Faute : coup franc pour l'autre équipe ; dans la moitié offensive, il est classé « coup franc ».
  if (type === 'foul') {
    const victim = second ? ` sur ${second}` : '';
    if (/free kick in the attacking half/i.test(text)) return moment('free_kick', `faute de ${first}${victim}`, other);
    return moment('foul', `${first}${victim}`);
  }
  if (type === 'handball') return moment('foul', `main de ${first}`);
  if (type === 'corner-awarded') return moment('corner', `concédé par ${match(text, /Conceded by (.+?)\.?$/) || '?'}`, team(match(text, /^Corner,\s*(.+?)\./)) || own);
  if (type === 'offside') return moment('offside', match(text, /\.\s*([^.]+?) is caught offside/) || first, team(match(text, /^Offside,\s*(.+?)\./)) || own);
  if (type === 'shot-on-target') return moment('shot_on_target', `${first}, arrêté`);
  if (type === 'shot-off-target') return moment('shot_off_target', first);
  if (type === 'shot-blocked') return moment('shot_off_target', `${first}, contré`);
  if (type === 'shot-hit-woodwork') return moment('woodwork', `${first} (${/crossbar/i.test(text) ? 'barre' : 'poteau'})`);
  if (type === 'start-delay') {
    if (/drinks break|cooling/i.test(text)) return moment('cooling_break', '', '');
    const injured = match(text, /injury\s+(.+?)\s*\(/);
    if (/VAR/i.test(text)) return moment('var', 'arrêt de jeu', '');
    return moment('injury', injured ? `blessure de ${injured}` : '', injured ? own : '');
  }
  return null;
}

// Moments d'un match : fil commenté et événements clés (coup d'envoi, mi-temps… absents du fil pour certains
// matchs), sans doublon, triés par heure.
function matchMoments(summary) {
  const teams = (summary.header?.competitions?.[0]?.competitors || []).map((item) => team(item.team?.displayName));
  const plays = new Map();
  [...(summary.commentary || []).map((entry) => entry.play), ...(summary.keyEvents || [])]
    .filter((play) => play && play.wallclock)
    .forEach((play) => plays.set(String(play.id || `${play.type?.type}-${play.wallclock}`), play));
  const extraTime = Array.from(plays.values()).some((play) => play.type?.type === 'start-extra-time');
  const moments = Array.from(plays.values())
    .map((play) => toMoment(play, { teams, extraTime }))
    .filter(Boolean)
    .sort((left, right) => left.time.localeCompare(right.time));
  // Un même fait est parfois présent deux fois (fil et événements clés, identifiants différents) : même type et
  // même libellé à moins de 30 secondes d'écart.
  return moments.filter((moment, index) => !moments.slice(0, index).some((earlier) => earlier.kind === moment.kind && earlier.label === moment.label
    && Date.parse(moment.time) - Date.parse(earlier.time) < 30000));
}

async function build() {
  const result = { source: 'ESPN, fil commenté public (site.api.espn.com), heures réelles UTC', built_at: new Date().toISOString(), matches: {} };
  for (const [event, id] of Object.entries(MATCHES)) {
    const response = await fetch(ESPN + id);
    if (!response.ok) throw new Error(`${event} (${id}) : HTTP ${response.status}`);
    const summary = await response.json();
    const moments = matchMoments(summary);
    const kickoff = moments.find((moment) => moment.kind === 'kickoff')?.time || null;
    result.matches[event] = { espn_id: id, kickoff, moments };
    const counts = moments.reduce((all, moment) => ({ ...all, [moment.kind]: (all[moment.kind] || 0) + 1 }), {});
    console.log(`${event.padEnd(16)} ${String(moments.length).padStart(4)} moments  ${JSON.stringify(counts)}`);
  }
  fs.mkdirSync(path.dirname(OUTPUT), { recursive: true });
  fs.writeFileSync(OUTPUT, `${JSON.stringify(result, null, 1)}\n`);
  console.log(`\nÉcrit : ${path.relative(process.cwd(), OUTPUT)}`);
}

// Saisie au terminal ; le mot de passe n'est pas affiché.
function ask(question, hidden = false) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) rl._writeToOutput = (text) => { if (text.includes(question)) process.stdout.write(text); };
    rl.question(question, (answer) => { rl.close(); if (hidden) process.stdout.write('\n'); resolve(answer.trim()); });
  });
}

// Fiche avec les moments d'ESPN : types produits ici remplacés, autres gardés ; début renseigné s'il manque ;
// source ajoutée aux remarques.
function mergeSheet(sheet, data) {
  const kept = sheet.moments.filter((moment) => !REPLACED_KINDS.has(moment.kind));
  const note = `Faits de jeu : fil commenté ESPN (match ${data.espn_id}), heures réelles UTC.`;
  return {
    ...sheet,
    kickoff_at: sheet.kickoff_at || data.kickoff,
    moments: [...kept, ...data.moments].sort((left, right) => left.time.localeCompare(right.time)),
    notes: sheet.notes.includes(note) ? sheet.notes : [sheet.notes, note].filter(Boolean).join('\n'),
  };
}

async function apply(args) {
  const api = String(args[args.indexOf('--api') + 1] || '').replace(/\/+$/, '');
  if (!args.includes('--api') || !/^https?:\/\//.test(api)) throw new Error('Préciser l’adresse de l’API : --api https://…');
  const dryRun = args.includes('--dry-run');
  const data = JSON.parse(fs.readFileSync(OUTPUT, 'utf8'));
  // Identifiant et mot de passe demandés au terminal (ou DASHBOARD_USER / DASHBOARD_PASSWORD, pour les essais).
  const username = process.env.DASHBOARD_USER || await ask('Identifiant administrateur : ');
  const password = process.env.DASHBOARD_PASSWORD || await ask('Mot de passe : ', true);
  const login = await fetch(`${api}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username, password }) });
  const auth = await login.json().catch(() => ({}));
  if (!login.ok) throw new Error(auth.error || `Connexion refusée (HTTP ${login.status})`);
  if (auth.user?.role !== 'admin') throw new Error('Ce compte n’est pas administrateur.');
  const headers = { 'content-type': 'application/json', authorization: `Bearer ${auth.token}` };
  const { sheets } = await (await fetch(`${api}/api/event-sheets`, { headers })).json();
  for (const [event, match] of Object.entries(data.matches)) {
    const sheet = sheets.find((item) => item.event === event);
    if (!sheet) { console.log(`${event.padEnd(16)} pas de fiche, ignoré`); continue; }
    const next = mergeSheet(sheet, match);
    const replaced = sheet.moments.length - sheet.moments.filter((moment) => !REPLACED_KINDS.has(moment.kind)).length;
    const summary = `${replaced} moment(s) remplacé(s), ${match.moments.length} ajouté(s), ${next.moments.length} au total`;
    if (dryRun) { console.log(`${event.padEnd(16)} ${summary} (essai, rien enregistré)`); continue; }
    const response = await fetch(`${api}/api/event-sheets/${encodeURIComponent(event)}`, { method: 'PUT', headers, body: JSON.stringify(next) });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(`${event} : ${body.error || `HTTP ${response.status}`}`);
    console.log(`${event.padEnd(16)} ${summary} → enregistré (${body.sheet.moments.length} moments en ligne)`);
  }
}

if (require.main === module) {
  const [command, ...args] = process.argv.slice(2);
  const run = command === 'build' ? build() : command === 'apply' ? apply(args) : Promise.reject(new Error('Commande : build ou apply (voir l’en-tête du script).'));
  run.catch((error) => { console.error(`Erreur : ${error.message}`); process.exit(1); });
}

module.exports = { matchMoments, mergeSheet, toMoment };
