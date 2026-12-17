import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { io } from 'socket.io-client';
import { aiValue, bidIssue, nextBid, openNext, placeBid, rank, settle } from '../server/engine.mjs';
import { startServer } from '../server/index.mjs';
import { advanceOver, createTournament, deliveries, openMatch, playDelivery, seasonLeaders, simulateMatch, standings, useImpactPlayer } from '../server/tournament.mjs';
import { shuffleClips } from '../client/music.mjs';

const dataset = year => JSON.parse(readFileSync(new URL('../data/seasons/' + year + '.json', import.meta.url)));
const season = dataset(2025);
const start = (data = season, difficulty = 2) => ({
  settings: { difficulty, seconds: 3 }, index: -1, seed: 53, order: data.players.map((_, index) => index), bids: [], outcomes: [],
  teams: Object.fromEntries(data.teams.map(team => [team.id, { ...team, rtm: { ...team.rtm }, squad: [...team.retained], startPurse: team.purse }])),
});
const delay = () => new Promise(resolve => setTimeout(resolve, 125));

test('official pools, retained count, sold totals and franchise budgets validate', () => {
  for (const [year, pool, bought, retained] of [[2025,577,182,46],[2026,369,77,173],[2027,295,68,181]]) {
    const data = dataset(year);
    assert.equal(data.players.length, pool);
    assert.equal(data.historical.sold.length, bought);
    assert.equal(new Set(data.players.map(player => player.id)).size, pool);
    assert.equal(data.teams.length, 10);
    assert.equal(data.teams.flatMap(team => team.retained).length, retained);
    for (const player of data.players) assert.ok(player.role && player.country && Number.isSafeInteger(player.base));
    for (const team of data.teams) {
      assert.ok(team.purse > 0);
      assert.ok(team.retained.every(player => player.role));
      assert.ok(team.retained.filter(player => player.country !== 'India').length <= data.rules.overseas);
    }
    assert.ok(data.historical.sold.every(sale => sale.playerId && Number.isSafeInteger(sale.price)));
  }
});

test('bids are idempotent, stale competing bids fail, and lots settle to one owner', () => {
  const room = start();
  openNext(room, season, 1000);
  const player = season.players[0];
  const input = { id:'abc12345', lot:0, player:player.id, price:player.base };
  const accepted = placeBid(room, season, 'MI', input, 1100);
  assert.deepEqual(placeBid(room, season, 'MI', input, 1200), accepted);
  assert.throws(() => placeBid(room, season, 'RCB', { ...input, id:'abc12346' }, 1200), /changed/);
  assert.throws(() => placeBid(room, season, 'RCB', { ...input, price:nextBid(room, player, season.rules) }, 4100), /closed/);
  settle(room, season, 4100);
  assert.equal(room.teams.MI.purse, room.teams.MI.startPurse - 200);
  assert.equal(room.teams.MI.squad.filter(item => item.id === player.id).length, 1);
  openNext(room, season, 5100);
  settle(room, season, 8100);
  assert.equal(room.outcomes.at(-1).team, null);
});

test('slot, overseas and mandatory budget checks apply before a bid', () => {
  const player = season.players[0];
  assert.match(bidIssue({ squad: [], purse: 300 }, player, 200, season.rules), /reserve/);
  assert.match(bidIssue({ squad: Array(25).fill(player), purse: 9000 }, player, 200, season.rules), /full/i);
  assert.match(bidIssue({ squad: Array(8).fill(player), purse: 9000 }, player, 200, season.rules), /Overseas/);
});

test('all three AI levels complete full auctions reproducibly and obey hard limits', () => {
  function auction(difficulty) {
    const room = start(season, difficulty);
    openNext(room, season, 0);
    while (room.phase === 'bidding') {
      const player = season.players[room.order[room.index]];
      for (let turn = 0; turn < 50; turn++) {
        const price = nextBid(room, player, season.rules);
        const buyer = Object.values(room.teams).filter(team => team.id !== room.lead?.team && !bidIssue(team, player, price, season.rules))
          .map(team => [team, aiValue(room, season, team, player)]).sort((a,b) => b[1] - a[1])[0];
        if (!buyer || buyer[1] < price) break;
        placeBid(room, season, buyer[0].id, { id: room.index + '-' + turn, lot: room.index, player: player.id, price }, 0);
      }
      settle(room, season, 3000);
      openNext(room, season, 0);
    }
    for (const team of Object.values(room.teams)) {
      assert.ok(team.purse >= 0);
      assert.ok(team.squad.length <= season.rules.max);
      assert.ok(team.squad.filter(player => player.country !== 'India').length <= season.rules.overseas);
    }
    assert.equal(room.outcomes.length, 577);
    assert.equal(rank(room, season).length, 10);
    return room;
  }
  const easy = auction(1);
  const moderate = auction(2);
  const expert = auction(3);
  assert.deepEqual(expert.outcomes, auction(3).outcomes);
  assert.notDeepEqual(easy.outcomes, moderate.outcomes);
  assert.notDeepEqual(moderate.outcomes, expert.outcomes);
});

test('tournament runs 70 league fixtures and four playoffs with the drafted squads', () => {
  const data = dataset(2026);
  const room = start(data);
  room.tournament = createTournament(room.teams);
  assert.equal(room.tournament.fixtures.length, 70);
  for (const id of Object.keys(room.teams)) {
    assert.equal(room.tournament.fixtures.filter(match => match.home === id).length, 7);
    assert.equal(room.tournament.fixtures.filter(match => match.away === id).length, 7);
  }
  openMatch(room, data.rules);
  const active = room.tournament.match;
  for (const [team, players] of Object.entries(active.lineups)) {
    assert.equal(players.length, 11);
    assert.ok(players.every(player => room.teams[team].squad.includes(player)));
  }
  const defence = active.innings[1].team;
  const bowler = active.lineups[defence].find(player => deliveries(player).includes('slower'));
  if (bowler) {
    active.tactics[defence] = { bowler: bowler.id, delivery:'slower', style:'attack' };
    advanceOver(room);
    assert.equal(active.innings[0].overs[0].bowler, bowler.id);
    assert.equal(active.innings[0].overs[0].delivery, 'slower');
  }
  while (!room.tournament.champion) simulateMatch(room, data.rules);
  assert.equal(room.tournament.cursor, 74);
  assert.deepEqual(room.tournament.fixtures.slice(70).map(match => match.label), ['Qualifier 1','Eliminator','Qualifier 2','Final']);
  assert.equal(standings(room.tournament, room.teams).reduce((sum, row) => sum + row.points, 0), 140);
  assert.ok(seasonLeaders(room.tournament).batting[0].runs > 0);
  assert.ok(seasonLeaders(room.tournament).bowling[0].wickets > 0);
  for (const fixture of room.tournament.fixtures) for (const innings of fixture.result.innings) {
    assert.ok(innings.balls <= 120);
    assert.ok(Object.values(innings.bowling).every(bowler => bowler.balls <= 24));
    assert.ok(innings.overs.every((over, i) => !i || over.bowler !== innings.overs[i - 1].bowler));
  }
});

test('one delivery updates the live field and locks the current bowler; roster impact and training carry into a fixture', () => {
  const room = start(dataset(2026));
  room.tournament = createTournament(room.teams);
  const first = room.tournament.fixtures[0];
  room.teams[first.home].training = { fixture:first.id, focus:'bowling', load:'intense' };
  openMatch(room, season.rules);
  const match = room.tournament.match;
  assert.equal(match.preparations[first.home].boost, 6);
  const xi = match.lineups[first.home];
  const bench = match.benches[first.home].find(player => player.country === 'India');
  useImpactPlayer(match, first.home, bench.id, xi.at(-1).id, season.rules.xiOverseas);
  assert.equal(xi.at(-1).id, bench.id);
  assert.throws(() => useImpactPlayer(match, first.home, bench.id, xi[0].id, 4), /eligible/);
  playDelivery(room);
  const innings = match.innings[0];
  assert.equal(innings.activeOver.delivered.length,1);
  assert.equal(match.lastDelivery.result, innings.activeOver.delivered[0]);
  const bowler = innings.activeOver.bowler;
  advanceOver(room);
  assert.equal(innings.overs[0].bowler,bowler);
  assert.equal(innings.balls,6);
});

test('soundtrack shuffle covers all eight clips and avoids repeating the prior clip at the queue boundary', () => {
  const clips = JSON.parse(readFileSync(new URL('../public/music/clips.json', import.meta.url)));
  assert.equal(clips.length,8);
  assert.equal(clips[0].start,0);
  for (const [index, clip] of clips.entries()) {
    if (index) assert.equal(clip.start, clips[index-1].end);
    assert.ok(readFileSync(new URL('../public' + clip.src, import.meta.url)).length > 100000);
  }
  const files = clips.map(clip => clip.src);
  const first = shuffleClips(files,files[0], () => .999);
  assert.notEqual(first[0],files[0]);
  assert.deepEqual(new Set(first),new Set(files));
});

test('the separate Vercel frontend origin can load the archive and connect over WebSocket', async () => {
  const origin = 'https://auction-xi.example';
  const service = await startServer({ port:0, host:'127.0.0.1', dbPath:':memory:', allowedOrigins:[origin] });
  const url = 'http://127.0.0.1:' + service.port;
  const client = io(url, { transports:['websocket'], extraHeaders:{ Origin:origin }, reconnection:false });
  try {
    const feed = url + '/api/seasons';
    assert.equal((await fetch(feed, { headers:{ Origin:origin } })).headers.get('access-control-allow-origin'),origin);
    assert.equal((await fetch(feed, { headers:{ Origin:'https://unrelated.example' } })).headers.get('access-control-allow-origin'),null);
    const room = await client.timeout(3000).emitWithAck('create',{year:2027,name:'Frontend test'});
    assert.equal(room.ok,true);
  } finally {
    client.disconnect();
    await service.close();
  }
});

test('multiplayer authorisation, room isolation, reconnect and SQLite restart recovery', async () => {
  const path = join(mkdtempSync(join(tmpdir(), 'auction-xi-')), 'test.sqlite');
  let now = 100000;
  let service = await startServer({ port: 0, host: '127.0.0.1', dbPath: path, clock: () => now });
  const clients = [];
  function connect() {
    const client = io('http://127.0.0.1:' + service.port, { transports: ['websocket'], forceNew: true });
    client.on('state', state => { client.state = state; });
    clients.push(client);
    return client;
  }
  const send = (client, event, payload={}) => client.timeout(3000).emitWithAck(event, payload);
  try {
    const host = connect(), guest = connect(), unrelated = connect();
    assert.equal((await send(guest,'join',{ code:'ABCDEF',name:'Guest' })).ok,false);
    const first = await send(host,'create',{ year:2025,name:'Host',seconds:3,sprint:true });
    const second = await send(unrelated,'create',{ year:2027,name:'Other' });
    assert.notEqual(first.code,second.code);
    const invited = await send(guest,'join',{ code:first.code,name:'Guest' });
    assert.equal(invited.ok,true);
    await send(host,'select',{ team:'MI' });
    assert.equal((await send(guest,'select',{team:'MI'})).ok,false);
    await send(guest,'select',{ team:'RCB' });
    assert.equal((await send(guest,'start')).ok,false);
    await send(guest,'ready');
    await send(host,'start');
    assert.equal((await send(guest,'emote',{kind:'fire'})).ok,true);
    assert.equal(host.state.emotes.at(-1).team,'RCB');
    assert.equal((await send(guest,'emote',{kind:'shock'})).ok,false);
    const price = host.state.nextPrice;
    const bid = { lot:0, player:host.state.player.id, price };
    const race = await Promise.all([send(host,'bid',{...bid,id:'firstbid'}),send(guest,'bid',{...bid,id:'secondbid'})]);
    assert.equal(race.filter(result => result.ok).length,1);
    await delay();
    assert.equal(guest.state.lead.team, host.state.lead.team);
    assert.equal(unrelated.state.phase,'lobby');
    assert.ok(!JSON.stringify(host.state).includes(first.token));
    guest.disconnect();
    await delay();
    assert.equal(host.state.participants.find(person => person.id === invited.id).connected,false);
    const restored = connect();
    await send(restored,'resume',invited);
    assert.equal(restored.state.lead.price,price);
    await service.close();
    clients.forEach(client => client.disconnect());
    service = await startServer({ port: 0, host:'127.0.0.1', dbPath:path, clock:()=>now });
    const restarted = connect();
    await send(restarted,'resume',first);
    assert.equal(restarted.state.lead.price,price);
    now += 3100;
    await delay();
    await delay();
    assert.equal(restarted.state.latest.price,price);
  } finally {
    clients.forEach(client => client.disconnect());
    await service.close();
  }
});

test('solo lot simulation and unanimous manager handoff preserve auction squads', async () => {
  const data = dataset(2026);
  const path = join(mkdtempSync(join(tmpdir(), 'auction-xi-skip-')), 'test.sqlite');
  let service = await startServer({ port: 0, host: '127.0.0.1', dbPath: path, clock: () => 5000 });
  let client;
  let second;
  function connect() {
    client = io('http://127.0.0.1:' + service.port, { transports: ['websocket'], reconnection: false });
    client.on('state', state => { client.state = state; });
  }
  const send = (event, payload = {}) => client.timeout(3000).emitWithAck(event, payload);
  try {
    connect();
    const identity = await send('create', { name: 'Solo manager', year: 2026, mode: 'solo', sprint: true });
    await send('select', { team: 'CSK' });
    await send('start');
    assert.match((await send('spectate', { enabled: true })).error, /minimum squad/);
    const lot = client.state.index;
    assert.equal((await send('skip-player', { lot })).ok, true);
    assert.equal(client.state.phase, 'result');
    assert.notEqual(client.state.latest.team, 'CSK');
    assert.equal((await send('skip-player', { lot })).ok, false);

    client.disconnect();
    await service.close();
    const db = new DatabaseSync(path);
    const room = JSON.parse(db.prepare('SELECT json FROM rooms WHERE code = ?').get(identity.code).json);
    const assigned = new Set(Object.values(room.teams).flatMap(team => team.squad.map(player => player.id)));
    const eligible = data.players.filter(player => player.country === 'India' && player.base === 30 && !assigned.has(player.id));
    for (const team of Object.values(room.teams)) while (team.squad.length < 18) {
      const player = eligible.pop();
      assigned.add(player.id);
      team.squad.push({ ...player, price: player.base });
      team.purse -= player.base;
    }
    room.order = room.order.filter((playerIndex, index) => index <= lot || !assigned.has(data.players[playerIndex].id));
    const secondToken = 'guest-test-session';
    room.mode = 'multi';
    room.people.push({ id: 'guest-test', tokenHash: createHash('sha256').update(secondToken).digest('hex'), team: 'RCB', name: 'Guest manager' });
    db.prepare('UPDATE rooms SET json=? WHERE code=?').run(JSON.stringify(room), room.code);
    db.close();
    service = await startServer({ port: 0, host: '127.0.0.1', dbPath: path, clock: () => 5000 });
    connect();
    await send('resume', identity);
    second = io('http://127.0.0.1:' + service.port, { transports: ['websocket'], reconnection: false });
    await second.timeout(3000).emitWithAck('resume', { code: identity.code, token: secondToken });
    const ids = Object.values(client.state.teams).flatMap(team => team.squad.map(player => player.id));
    assert.equal((await send('spectate', { enabled: true })).ok, true);
    assert.equal(client.state.phase, 'result');
    assert.equal(client.state.participants.find(person => person.id === identity.id).simulate, true);
    const update = new Promise(resolve => client.once('state', resolve));
    assert.equal((await second.timeout(3000).emitWithAck('spectate', { enabled: true })).ok, true);
    await update;
    assert.equal(client.state.phase, 'tournament');
    assert.equal(client.state.tournament.fixtures.length, 70);
    const combined = Object.values(client.state.teams).flatMap(team => team.squad.map(player => player.id));
    assert.equal(new Set(combined).size, combined.length);
    assert.ok(ids.every(id => combined.includes(id)));
    for (const team of Object.values(client.state.teams)) {
      assert.ok(team.purse >= 0);
      assert.ok(team.squad.length >= 18 && team.squad.length <= 25);
    }
  } finally {
    second?.disconnect();
    client?.disconnect();
    await service.close();
  }
});
