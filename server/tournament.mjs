import { random, recommendation } from './engine.mjs';

const groups = [
  ['CSK', 'KKR', 'RR', 'RCB', 'PBKS'],
  ['MI', 'SRH', 'GT', 'DC', 'LSG'],
];

export function createTournament(teams) {
  const keys = Object.keys(teams);
  const fixtures = [];
  const add = (home, away, label = 'League') => fixtures.push({ id: fixtures.length + 1, home, away, label });
  const ring = [...keys];
  for (let round = 0; round < keys.length - 1; round++) {
    for (let i = 0; i < ring.length / 2; i++) {
      const a = ring[i], b = ring.at(-1 - i);
      const ai = groups.findIndex(group => group.includes(a)), bi = groups.findIndex(group => group.includes(b));
      const paired = ai === bi || groups[ai][groups[bi].indexOf(b)] === a;
      const groupA = ai === 0 ? a : b;
      const groupB = ai === 0 ? b : a;
      const offset = (groups[0].indexOf(groupA) - groups[1].indexOf(groupB) + 5) % 5;
      const home = paired ? (round % 2 ? b : a) : (offset <= 2 ? groupA : groupB);
      add(home, home === a ? b : a);
    }
    ring.splice(1, 0, ring.pop());
  }
  for (const match of [...fixtures]) {
    const ai = groups.findIndex(group => group.includes(match.home)), bi = groups.findIndex(group => group.includes(match.away));
    if (ai === bi || groups[ai][groups[bi].indexOf(match.away)] === match.home) add(match.away, match.home);
  }
  return { fixtures, cursor: 0, match: null, champion: null };
}

export function standings(tournament, teams) {
  const rows = Object.fromEntries(Object.keys(teams).map(id => [id, { id, played: 0, won: 0, lost: 0, points: 0, runs: 0, balls: 0, against: 0, delivered: 0, wickets: 0 }]));
  for (const fixture of tournament.fixtures) {
    if (fixture.label !== 'League' || !fixture.result) continue;
    const { innings, winner } = fixture.result;
    for (let i = 0; i < 2; i++) {
      const current = innings[i], other = innings[1 - i];
      const row = rows[current.team];
      row.played++;
      row.won += Number(winner === current.team);
      row.lost += Number(winner !== current.team);
      row.points = row.won * 2;
      row.runs += current.runs;
      row.balls += current.allOut ? 120 : current.balls;
      row.against += other.runs;
      row.delivered += other.allOut ? 120 : other.balls;
      row.wickets += other.wickets;
    }
  }
  return Object.values(rows).map(row => ({
    ...row, nrr: row.balls && row.delivered ? 6 * (row.runs / row.balls - row.against / row.delivered) : 0,
  })).sort((a, b) => b.points - a.points || b.won - a.won || b.nrr - a.nrr ||
    b.wickets / Math.max(1, b.delivered) - a.wickets / Math.max(1, a.delivered) || a.id.localeCompare(b.id));
}

const freshInnings = team => ({ team, runs: 0, balls: 0, wickets: 0, extras: 0, freeHit: false,
  overs: [], batting: {}, bowling: {}, striker: 0, partner: 1, allOut: false });
const bowlingRole = player => player.role === 'BOWLER' || player.role === 'ALL-ROUNDER';
export function deliveries(player) {
  const style = player?.bowling || '';
  if (/fast|medium/i.test(style)) return ['stock', 'inswing', 'outswing', 'bouncer', 'slower', 'yorker'];
  if (/off spin|orthodox/i.test(style)) return ['stock', 'flight', 'arm-ball', 'quicker'];
  if (/leg spin|unorthodox/i.test(style)) return ['stock', 'flight', 'googly', 'quicker'];
  return ['stock'];
}

export const bowlingLines = ['outside-off', 'stumps', 'outside-leg'];
export const bowlingLengths = ['full', 'good', 'short'];
export const fields = ['ring', 'balanced', 'boundary'];
export const trainingFocus = ['batting', 'bowling', 'fielding', 'recovery'];
export const trainingLoad = ['light', 'standard', 'intense'];

export function availableBowlers(match) {
  const innings = match.innings[match.batting];
  const defence = match.lineups[match.innings[1 - match.batting].team];
  if (innings.activeOver) return defence.filter(player => player.id === innings.activeOver.bowler);
  const lastBowler = innings.overs.at(-1)?.bowler;
  return defence.filter(player => player.id !== lastBowler && (innings.bowling[player.id]?.balls ?? 0) < 24)
    .sort((a, b) => b.rating + 27 * Number(bowlingRole(b)) - a.rating - 27 * Number(bowlingRole(a)));
}

export function ensureMatchOptions(room) {
  const match = room.tournament?.match;
  if (!match) return;
  match.impact ??= {};
  match.startersOverseas ??= Object.fromEntries(Object.entries(match.lineups).map(([id, xi]) =>
    [id, xi.filter(player => player.country !== 'India').length]));
  match.benches ??= Object.fromEntries(Object.entries(match.lineups).map(([id, xi]) => {
    const starters = new Set(xi.map(player => player.id));
    const team = room.teams[id];
    const preferred = team.impact;
    const bench = team.squad.filter(player => !starters.has(player.id));
    bench.sort((a,b) => Number(b.id === preferred) - Number(a.id === preferred) || b.rating - a.rating);
    return [id, bench.slice(0,5)];
  }));
}

export function openMatch(room, rules) {
  const tournament = room.tournament;
  const fixture = tournament.fixtures[tournament.cursor];
  if (tournament.match || !fixture) throw Error('This match is unavailable');
  const lineups = Object.fromEntries([fixture.home, fixture.away].map(id => {
    const team = room.teams[id];
    const eligible = team.xi?.map(playerId => team.squad.find(player => player.id === playerId));
    // Persist a match-specific XI. Future team edits apply to later fixtures.
    return [id, eligible?.length === Math.min(11, team.squad.length) ? eligible : recommendation(team.squad, rules)];
  }));
  const first = random(room) < .5 ? fixture.home : fixture.away;
  const second = first === fixture.home ? fixture.away : fixture.home;
  tournament.condition ??= {};
  const preparations = Object.fromEntries([first, second].map(id => {
    const build = room.teams[id].training;
    const training = build?.fixture === fixture.id ? build : null;
    const baseline = tournament.condition[id] ?? 0;
    const load = training ? trainingLoad.indexOf(training.load) + 1 : 0;
    const recovery = training?.focus === 'recovery';
    const fatigue = Math.max(0, Math.min(8, baseline + (recovery ? -2 * load : load - 1)));
    tournament.condition[id] = fatigue;
    return [id, { focus: training?.focus, boost: recovery ? 0 : load * 2, fatigue }];
  }));
  tournament.match = { fixtureId: fixture.id, lineups, tossWinner: first, preparations,
    innings: [freshInnings(first), freshInnings(second)], batting: 0, step: 0, tactics: {}, pitch: Math.round(random(room) * 8 - 4) };
  ensureMatchOptions(room);
}

export function useImpactPlayer(match, team, incomingId, outgoingId, limit) {
  const lineup = match.lineups[team];
  const incoming = match.benches?.[team]?.find(player => player.id === incomingId);
  const index = lineup?.findIndex(player => player.id === outgoingId);
  const innings = match.innings[match.batting];
  if (!incoming || index === undefined || index < 0 || match.impact?.[team]) throw Error('Choose an eligible Impact Player and a player to replace');
  if (innings.activeOver) throw Error('Make the substitution between overs');
  if (incoming.country !== 'India' && match.startersOverseas[team] >= limit) throw Error('This XI started with the maximum number of overseas players');
  if (innings.team === team && [innings.striker, innings.partner].includes(index) && innings.balls > 0) throw Error('Choose a batter who is not at the crease');
  if (innings.team === team && innings.batting[outgoingId]?.out) throw Error('Choose a player who has not been dismissed in this innings');
  const without = lineup.filter(player => player.id !== outgoingId);
  if (without.filter(player => player.country !== 'India').length + Number(incoming.country !== 'India') > limit) throw Error('The revised XI exceeds the overseas limit');
  const outgoing = lineup[index];
  lineup[index] = incoming;
  match.impact ??= {};
  match.impact[team] = { incoming: incoming.name, outgoing: outgoing.name, over: Math.floor(innings.balls / 6) };
  match.step++;
}

function addPlayoff(tournament, label, home, away) {
  tournament.fixtures.push({ id: tournament.fixtures.length + 1, label, home, away });
}

function finish(room, winner, note) {
  const tournament = room.tournament;
  const fixture = tournament.fixtures[tournament.cursor];
  fixture.result = { winner, note, innings: tournament.match.innings, impact: tournament.match.impact };
  tournament.match = null;
  tournament.cursor++;
  if (tournament.cursor === 70) {
    const [first, second, third, fourth] = standings(tournament, room.teams);
    addPlayoff(tournament, 'Qualifier 1', first.id, second.id);
    addPlayoff(tournament, 'Eliminator', third.id, fourth.id);
  } else if (fixture.label === 'Eliminator') {
    const q1 = tournament.fixtures[70];
    addPlayoff(tournament, 'Qualifier 2', q1.result.winner === q1.home ? q1.away : q1.home, winner);
  } else if (fixture.label === 'Qualifier 2') {
    addPlayoff(tournament, 'Final', tournament.fixtures[70].result.winner, winner);
  } else if (fixture.label === 'Final') tournament.champion = winner;
}

export function seasonLeaders(tournament) {
  const players = new Map();
  function getPlayer(id, name, team) {
    if (!players.has(id)) players.set(id, { id, name, team, runs:0, balls:0, wickets:0, delivered:0, conceded:0, high:0 });
    return players.get(id);
  }
  for (const fixture of tournament.fixtures) {
    if (!fixture.result) continue;
    for (const [index, innings] of fixture.result.innings.entries()) {
      for (const [id, line] of Object.entries(innings.batting)) {
        const player = getPlayer(id, line.name, innings.team);
        player.runs += line.runs;
        player.balls += line.balls;
        player.high = Math.max(player.high, line.runs);
      }
      for (const [id, line] of Object.entries(innings.bowling)) {
        const player = getPlayer(id, line.name, fixture.result.innings[1 - index].team);
        player.wickets += line.wickets;
        player.delivered += line.balls;
        player.conceded += line.runs;
      }
    }
  }
  const list = [...players.values()];
  return {
    batting: list.filter(player => player.balls).sort((a,b) => b.runs - a.runs || a.balls - b.balls).slice(0,20),
    bowling: list.filter(player => player.delivered).sort((a,b) => b.wickets - a.wickets || a.conceded/a.delivered - b.conceded/b.delivered).slice(0,20),
  };
}

function superOver(room, first, second, lineups) {
  const score = id => {
    const quality = lineups[id].slice(0, 3).reduce((sum, player) => sum + player.rating, 0);
    return Math.floor(random(room) * 18 + quality / 48);
  };
  for (let round = 1; round <= 25; round++) {
    const a = score(first), b = score(second);
    if (a !== b) return [a > b ? first : second, 'Super Over ' + a + '–' + b];
  }
  return [random(room) < .5 ? first : second, 'Tiebreak draw'];
}

function completeInnings(room, match, innings) {
  if (match.batting === 0) { match.batting = 1; return; }
  const [first, second] = match.innings;
  if (first.runs === second.runs) {
    finish(room, ...superOver(room, first.team, second.team, match.lineups));
  } else if (second.runs > first.runs) {
    finish(room, second.team, Math.max(1, match.lineups[second.team].length - 1 - second.wickets) + ' wickets');
  } else finish(room, first.team, (first.runs - second.runs) + ' runs');
}

export function playDelivery(room) {
  const match = room.tournament.match;
  const innings = match.innings[match.batting];
  const other = match.innings[1 - match.batting];
  const lineup = match.lineups[innings.team];
  const player = lineup[innings.striker];
  const over = Math.floor(innings.balls / 6);
  const target = match.batting ? other.runs + 1 : Infinity;
  const needed = match.batting ? (target - innings.runs) * 6 / Math.max(1, 120 - innings.balls) : 8;
  const level = room.settings.difficulty;
  const attack = match.tactics[innings.team]?.batters?.[player?.id] || match.tactics[innings.team]?.style || (level >= 2 && (needed > 9 || over >= 17) ? 'attack' :
    level === 3 && innings.wickets >= 5 && over < 14 ? 'steady' : 'balanced');
  const field = match.tactics[other.team]?.style || (level === 3 ? (over < 6 ? 'attack' : over >= 16 ? 'steady' : 'balanced') : 'balanced');
  const candidates = availableBowlers(match);
  const chosen = candidates.find(player => player.id === match.tactics[other.team]?.bowler) || candidates[0];
  // Short squads can run out of eligible bowlers. The fielding side forfeits.
  if (lineup.length < 2 || !chosen || !player) {
    finish(room, lineup.length < 2 ? other.team : innings.team, 'Squad forfeit');
    return;
  }
  const bowling = innings.bowling[chosen.id] ??= { name: chosen.name, balls: 0, runs: 0, wickets: 0 };
  const available = deliveries(chosen);
  const plan = match.tactics[other.team]?.delivery;
  const preferred = over < 6 ? 'outswing' : over >= 16 ? 'yorker' : available.includes('googly') ? 'googly' : 'flight';
  const delivery = available.includes(plan) ? plan : level === 3 && available.includes(preferred) ? preferred : 'stock';
  const bowlingPlan = match.tactics[other.team] || {};
  const line = bowlingPlan.line || 'stumps';
  const length = delivery === 'yorker' ? 'full' : delivery === 'bouncer' ? 'short' : bowlingPlan.length || 'good';
  const fieldSet = bowlingPlan.field || 'balanced';
  const activeOver = innings.activeOver ??= { bowler: chosen.id, name: chosen.name, delivery, delivered: [] };
  const delivered = activeOver.delivered;
  const variation = {
    stock: [0, 0], inswing: [.018, .012], outswing: [.019, .012], bouncer: [.023, .047],
    slower: [.013, -.016], yorker: [.019, -.018], flight: [.021, .035],
    'arm-ball': [.012, -.01], googly: [.026, .023], quicker: [.009, -.017],
  }[delivery];
  const limit = lineup.length - 1;
  {
    const batter = innings.batting[player.id] ??= { name: player.name, balls: 0, runs: 0, out: false };
    const batterRole = { BATTER: 11, WICKETKEEPER: 7, 'ALL-ROUNDER': 4, BOWLER: -19 };
    const bowlerRole = { BOWLER: 10, 'ALL-ROUNDER': 3, BATTER: -12, WICKETKEEPER: -20 };
    const attackPrep = match.preparations?.[innings.team];
    const defencePrep = match.preparations?.[other.team];
    const batterBonus = (attackPrep?.focus === 'batting' ? attackPrep.boost : 0) - (attackPrep?.fatigue ?? 0) / 2;
    const bowlerBonus = (defencePrep?.focus === 'bowling' ? defencePrep.boost : 0) - (defencePrep?.fatigue ?? 0) / 2;
    const skill = (player.rating - chosen.rating + (batterRole[player.role] ?? 0) - (bowlerRole[chosen.role] ?? 0) + match.pitch + batterBonus - bowlerBonus) / 100;
    const aggressive = attack === 'attack' ? .13 : attack === 'steady' ? -.09 : 0;
    const pressure = field === 'attack' ? .025 : field === 'steady' ? -.018 : 0;
    const pace = over < 6 || over >= 16 ? .035 : 0;
    const chance = random(room);
    if (random(room) < (bowlingRole(chosen) ? .022 : .042) + (line === 'outside-leg' ? .023 : 0)) {
      const noBall = random(room) < .25;
      innings.runs++;
      innings.extras = (innings.extras ?? 0) + 1;
      bowling.runs++;
      innings.freeHit ||= noBall;
      delivered.push(noBall ? 'Nb' : 'Wd');
    } else {
    const arm = chosen.bowling?.startsWith('LEFT') ? 'LHB' : 'RHB';
    const handedMatchup = player.hand && ((delivery === 'outswing' && player.hand === arm) ||
      (delivery === 'inswing' && player.hand !== arm));
    const phaseBonus = (over < 6 && ['inswing', 'outswing'].includes(delivery)) ||
      (over >= 16 && ['yorker', 'slower'].includes(delivery)) ? .01 : 0;
    const wicket = Math.max(.017, .045 + aggressive * .22 + pressure - skill * .07 + variation[0] + phaseBonus +
      (handedMatchup ? .011 : 0) + (over >= 16 ? .015 : 0) + (length === 'good' ? .007 : 0) +
      (fieldSet === 'ring' ? .008 : 0));
    innings.balls++;
    batter.balls++;
    bowling.balls++;
    if (chance < wicket && !innings.freeHit) {
      innings.wickets++;
      bowling.wickets++;
      batter.out = true;
      innings.allOut = innings.wickets >= limit;
      innings.striker = innings.wickets + 1;
      delivered.push('W');
    } else {
      const boundary = Math.max(.055, .18 + pace + aggressive * .63 + pressure + skill * .24 + variation[1] -
        (defencePrep?.focus === 'fielding' ? defencePrep.boost * .004 : 0) +
        (length === 'short' ? .022 : 0) + (fieldSet === 'boundary' ? (over < 6 ? -.016 : -.032) : fieldSet === 'ring' ? .012 : 0));
      const run = chance < wicket + boundary * .28 ? 6 : chance < wicket + boundary ? 4 :
        chance < .37 + boundary * .45 ? 0 : chance < .9 ? 1 : 2;
      innings.runs += run;
      batter.runs += run;
      bowling.runs += run;
      delivered.push(run);
      if (run % 2) [innings.striker, innings.partner] = [innings.partner, innings.striker];
    }
    innings.freeHit = false;
    }
  }
  const result = delivered.at(-1);
  let direction = Math.floor(random(room) * 8);
  if (line === 'outside-off') direction = player.hand === 'LHB' ? 3 + direction % 3 : (6 + direction % 3) % 8;
  if (line === 'outside-leg') direction = player.hand === 'LHB' ? (6 + direction % 3) % 8 : 3 + direction % 3;
  match.lastDelivery = { result, batter: player.name, bowler: chosen.name, line, length, delivery, field: fieldSet, direction, sequence: match.step };
  const inningsDone = innings.balls >= 120 || innings.runs >= target || innings.allOut;
  const overDone = typeof result !== 'string' || result === 'W' ? innings.balls % 6 === 0 : false;
  if (overDone || inningsDone) {
    innings.overs.push(activeOver);
    innings.activeOver = null;
    if (match.tactics[other.team]) {
      match.tactics[other.team].bowler = null;
      match.tactics[other.team].delivery = 'stock';
    }
    [innings.striker, innings.partner] = [innings.partner, innings.striker];
  }
  match.step++;
  if (inningsDone) completeInnings(room, match, innings);
}

export function advanceOver(room) {
  const match = room.tournament.match;
  const innings = match.innings[match.batting];
  const over = innings.overs.length;
  do playDelivery(room);
  while (room.tournament.match && match.innings[match.batting] === innings && innings.overs.length === over);
}

export function simulateMatch(room, rules) {
  if (!room.tournament.match) openMatch(room, rules);
  while (room.tournament.match) advanceOver(room);
}
