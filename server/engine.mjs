export const roles = ['BATTER', 'WICKETKEEPER', 'ALL-ROUNDER', 'BOWLER'];
const targets = [5, 2, 4, 6];
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export function nextBid(room, player, rules) {
  if (!room.lead) return player.base;
  return room.lead.price + rules.increments.find(([limit]) => room.lead.price < limit)[1];
}

export function bidIssue(team, player, price, rules) {
  if (team.squad.length >= rules.max) return 'Squad is full';
  if (player.country !== 'India' && team.squad.filter(item => item.country !== 'India').length >= rules.overseas) return 'Overseas quota is full';
  if (team.squad.some(item => item.id === player.id)) return 'Player already owned';
  const reserve = Math.max(0, rules.min - team.squad.length - 1) * rules.floor;
  if (price > team.purse - reserve) return 'Insufficient purse after minimum-squad reserve';
  return '';
}

export function placeBid(room, season, teamId, input, now) {
  const duplicate = room.bids.find(bid => bid.id === input.id && bid.team === teamId);
  if (duplicate) return duplicate;
  if (room.phase !== 'bidding' || room.paused || now >= room.deadline) throw Error('Bidding is closed');
  const player = season.players[room.order[room.index]];
  if (input.lot !== room.index || input.player !== player.id || input.price !== nextBid(room, player, season.rules)) throw Error('Price or lot has changed');
  if (room.lead?.team === teamId) throw Error('You already lead');
  const issue = bidIssue(room.teams[teamId], player, input.price, season.rules);
  if (issue) throw Error(issue);
  const bid = { id: input.id, lot: room.index, player: player.id, team: teamId, price: input.price, at: now };
  room.bids.push(bid);
  room.lead = bid;
  room.deadline = now + room.settings.seconds * 1000;
  return bid;
}

export function settle(room, season, now) {
  const player = season.players[room.order[room.index]];
  const winner = room.lead && room.teams[room.lead.team];
  const outcome = { player: player.name, id: player.id, team: winner?.id ?? null, price: room.lead?.price ?? 0 };
  if (winner) {
    winner.purse -= outcome.price;
    winner.squad.push({ ...player, price: outcome.price });
  }
  room.outcomes.push(outcome);
  room.phase = 'result';
  room.deadline = now + 1000;
}

export function openNext(room, season, now) {
  room.index += 1;
  room.lead = null;
  room.rtm = null;
  if (room.index === room.order.length && room.settings.recall) {
    const unsold = new Set(room.outcomes.filter(item => !item.team).map(item => item.id));
    room.order.push(...season.players.flatMap((player, index) => unsold.has(player.id) ? [index] : []));
    room.settings.recall = false;
  }
  room.phase = room.index < room.order.length ? 'bidding' : 'finished';
  room.deadline = room.phase === 'bidding' ? now + room.settings.seconds * 1000 : null;
}

export function recommendation(squad, rules) {
  // Keep the best partial XI for each combination of role counts and overseas slots.
  const states = new Map([['0,0,0,0,0', { counts: [0, 0, 0, 0], overseas: 0, value: 0, players: [] }]]);
  for (const player of squad) {
    const role = roles.indexOf(player.role);
    if (role < 0) continue;
    for (const state of [...states.values()]) {
      if (state.players.length === 11) continue;
      const overseas = state.overseas + Number(player.country !== 'India');
      if (overseas > rules.xiOverseas) continue;
      const counts = [...state.counts];
      counts[role]++;
      const value = state.value + player.rating;
      const key = [...counts, overseas].join(',');
      if (value > (states.get(key)?.value ?? -1)) states.set(key, { counts, overseas, value, players: [...state.players, player] });
    }
  }
  const fit = ({ counts: [bat, keep, all, bowl], value, players }) =>
    players.length * 200 + value - (keep ? 0 : 130) - Math.max(0, 5 - all - bowl) * 20 - Math.max(0, 5 - bat - keep - all) * 20;
  return [...states.values()].sort((a, b) => fit(b) - fit(a))[0].players.sort((a, b) => roles.indexOf(a.role) - roles.indexOf(b.role));
}

export function rank(room, season) {
  return Object.values(room.teams).map(team => {
    const xi = recommendation(team.squad, season.rules);
    const quality = (pool, n) => pool.map(player => player.rating).sort((a, b) => b - a).slice(0, n).reduce((sum, rating) => sum + rating, 0) / n;
    const group = role => xi.filter(player => player.role === role);
    const batting = quality([...group(roles[0]), ...group(roles[1]), ...group(roles[2])], 5);
    const bowling = quality([...group(roles[3]), ...group(roles[2])], 5);
    const keeping = quality(group(roles[1]), 1);
    const allRound = quality(group(roles[2]), 2);
    const bench = quality(team.squad.filter(player => !xi.includes(player)), 5);
    const balance = xi.length / 11 * 100 * Math.min(1, (group(roles[3]).length + group(roles[2]).length) / 5) * (keeping ? 1 : 0.7);
    const penalty = 3 * Math.max(0, season.rules.min - team.squad.length);
    const score = clamp(Math.round(batting * .21 + bowling * .21 + keeping * .08 + allRound * .07 + quality(xi, 11) * .22 + bench * .09 + balance * .09 + Math.min(team.purse / team.startPurse, .3) * 10 - penalty), 0, 100);
    return { id: team.id, score, batting, bowling, balance, xi: xi.map(player => player.id) };
  }).sort((a, b) => b.score - a.score || room.teams[b.id].purse - room.teams[a.id].purse);
}

export function random(room) {
  room.seed = (Math.imul(room.seed, 1664525) + 1013904223) >>> 0;
  return room.seed / 4294967296;
}

export function aiValue(room, season, team, player) {
  const role = roles.indexOf(player.role);
  const remaining = room.order.length - room.index;
  const progress = 1 - remaining / room.order.length;
  const count = team.squad.filter(item => item.role === player.role).length;
  const missing = Math.max(0, season.rules.min - team.squad.length);
  const difficulty = room.settings.difficulty;
  const need = clamp(1 + (targets[role] - count - 2) * .13, .52, 1.55);
  const strategy = ['stars', 'balanced', 'value', 'youth', 'bowling', 'batting', 'all-round'][Object.keys(room.teams).indexOf(team.id) % 7];
  const preference = ({ stars: player.rating >= 82, youth: player.age > 0 && player.age <= 24, bowling: role === 3, batting: role === 0, 'all-round': role === 2, value: player.base <= 50 })[strategy];
  const base = player.base + Math.max(0, player.rating - 54) ** 2 * .48;
  const variance = (.5 - random(room)) * [0, .48, .24, .10][difficulty];
  let value = base * (1 + variance) * (preference ? 1.18 : 1);
  if (difficulty >= 2) {
    const future = room.order.slice(room.index + 1, room.index + 121).map(index => season.players[index]);
    const alternatives = future.filter(item => item.role === player.role && item.rating >= player.rating - (difficulty === 3 ? 4 : 0));
    const competition = Object.values(room.teams).filter(other => other.squad.filter(item => item.role === player.role).length < targets[role]).length;
    value *= need * clamp(1.27 - alternatives.length / 35, .77, 1.27) * clamp(.9 + competition * .023, .9, 1.13);
    if (difficulty === 3) value *= clamp((team.purse / Math.max(4, missing + 3)) / Math.max(100, value), .58, 1.16);
  } else value *= .77;
  if (missing && (progress > .72 || remaining < 30)) value = Math.max(value, player.base * (1 + progress * .22));
  return Math.floor(clamp(value, 0, team.purse));
}
