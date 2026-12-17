import express from 'express';
import { Server } from 'socket.io';
import { createServer } from 'node:http';
import { randomBytes, createHash } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { aiValue, bidIssue, nextBid, openNext, placeBid, random, rank, settle } from './engine.mjs';
import { advanceOver, availableBowlers, bowlingLengths, bowlingLines, createTournament, deliveries, ensureMatchOptions, fields, openMatch, playDelivery, seasonLeaders, simulateMatch, standings, trainingFocus, trainingLoad, useImpactPlayer } from './tournament.mjs';

const manifest = JSON.parse(readFileSync(new URL('../data/manifest.json', import.meta.url)));
const seasons = new Map(manifest.filter(entry => entry.playable).map(entry =>
  [entry.year, JSON.parse(readFileSync(new URL('../data/seasons/' + entry.year + '.json', import.meta.url)))]));
const digest = token => createHash('sha256').update(token).digest('hex');
const text = (value, max) => typeof value === 'string' ? value.trim().replace(/[\u0000-\u001f\u007f]/g, '').slice(0, max) : '';
const roomCode = value => text(value, 6).toUpperCase();
function check(condition, message) { if (!condition) throw Error(message); }

export async function startServer({ port = Number(process.env.PORT || 3000), host = process.env.HOST || '0.0.0.0', dbPath = process.env.DB_PATH || 'storage/auction.sqlite', clock = Date.now,
  allowedOrigins = (process.env.AUCTION_ALLOWED_ORIGINS || '').split(',').map(origin => origin.trim()).filter(Boolean) } = {}) {
  if (dbPath !== ':memory:') mkdirSync(dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS rooms (code TEXT PRIMARY KEY, json TEXT NOT NULL)');
  const save = db.prepare('INSERT INTO rooms VALUES (?, ?) ON CONFLICT(code) DO UPDATE SET json=excluded.json');
  const rooms = new Map(db.prepare('SELECT * FROM rooms').all().map(row => [row.code, JSON.parse(row.json)]));
  for (const room of rooms.values()) ensureMatchOptions(room);
  const peers = new Map();
  const frontendOrigins = new Set(allowedOrigins);
  const app = express();
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('Referrer-Policy', 'same-origin');
    next();
  });
  app.use('/api', (req, res, next) => {
    if (frontendOrigins.has(req.headers.origin)) {
      res.set('Access-Control-Allow-Origin', req.headers.origin);
      res.vary('Origin');
    }
    next();
  });
  app.get('/api/seasons', (_req, res) => res.json(manifest));
  app.get('/api/seasons/:year', (req, res) => {
    const season = seasons.get(Number(req.params.year));
    if (!season) return res.sendStatus(404);
    res.json({ ...season, players: undefined, historical: undefined });
  });
  app.use(express.static(resolve('dist')));
  const server = createServer(app);
  const io = new Server(server, {
    maxHttpBufferSize: 8192,
    cors: { origin: (origin, callback) => callback(null, frontendOrigins.has(origin)) },
    allowRequest: (req, callback) => {
      try { callback(null, !req.headers.origin || frontendOrigins.has(req.headers.origin) || new URL(req.headers.origin).host === req.headers.host); }
      catch { callback(null, false); }
    },
  });

  const connected = (code, id) => [...(peers.get(code)?.values() ?? [])].includes(id);
  const seasonFor = room => seasons.get(room.year);
  function publish(room) {
    save.run(room.code, JSON.stringify(room));
    sync(room);
  }
  function sync(room) {
    const season = seasonFor(room);
    const player = season.players[room.order[room.index]];
    const participants = room.people.map(({ id, name, team, ready, simulate }) => ({ id, name, team, ready, simulate: Boolean(simulate), connected: connected(room.code, id) }));
    io.to(room.code).emit('state', {
      code: room.code, year: room.year, host: room.host, mode: room.mode, participants,
      settings: room.settings, teams: room.teams, phase: room.phase, index: room.index, total: room.order.length,
      player, lead: room.lead, deadline: room.deadline, serverNow: clock(), paused: Boolean(room.paused),
      rtm: room.rtm, emotes: (room.emotes || []).filter(item => clock() - item.at < 6000), nextPrice: player && room.phase === 'bidding' ? nextBid(room, player, season.rules) : null,
      rules: season.rules, latest: room.outcomes.at(-1), recent: room.bids.slice(-12).reverse(),
      upcoming: room.order.slice(room.index + 1, room.index + 4).map(index => season.players[index].name),
      rankings: room.rankings, outcomes: room.phase === 'finished' ? room.outcomes : undefined,
      tournament: room.tournament && {
        ...room.tournament,
        table: standings(room.tournament, room.teams),
        fixtures: room.tournament.fixtures.map(fixture => ({
          ...fixture, result: fixture.result && { ...fixture.result, innings: fixture.result.innings.map(({ team, runs, wickets, balls }) => ({ team, runs, wickets, balls })) },
        })),
      },
    });
  }
  function member(room, name) {
    const token = randomBytes(32).toString('base64url');
    const person = { id: randomBytes(8).toString('hex'), name, tokenHash: digest(token), team: null, ready: false, seen: clock() };
    room.people.push(person);
    return { token, person };
  }
  function attach(socket, room, person) {
    detach(socket);
    socket.data.code = room.code;
    socket.data.id = person.id;
    socket.join(room.code);
    if (!peers.has(room.code)) peers.set(room.code, new Map());
    peers.get(room.code).set(socket.id, person.id);
    person.seen = clock();
  }
  function detach(socket) {
    const { code, id } = socket.data;
    if (!code) return;
    const room = rooms.get(code);
    peers.get(code)?.delete(socket.id);
    socket.leave(code);
    socket.data.code = undefined;
    socket.data.id = undefined;
    if (room && !connected(code, id)) {
      room.people.find(person => person.id === id).seen = clock();
      publish(room);
    }
  }
  function context(socket) {
    const room = rooms.get(socket.data.code);
    const person = room?.people.find(item => item.id === socket.data.id);
    check(person, 'Join a room first');
    return { room, person, season: seasonFor(room) };
  }
  function control(room, team, now) {
    const person = room.people.find(item => item.team === team);
    return !person || person.simulate || (!connected(room.code, person.id) && now - person.seen >= room.settings.takeover * 1000);
  }
  function acceptRtm(room, use, now) {
    if (use) room.lead = { ...room.lead, team: room.rtm.team, price: room.rtm.price };
    if (use) room.teams[room.rtm.team].rtm[room.rtm.category]--;
    if (use) room.teams[room.rtm.team].rtm.total--;
    room.rtm = null;
    settle(room, seasonFor(room), now);
  }
  function closeBidding(room, season, now) {
    const player = season.players[room.order[room.index]];
    const team = room.teams[player.rtm];
    const category = player.status === 'Uncapped' ? 'uncapped' : 'capped';
    if (!room.lead || !team?.rtm?.total || !team.rtm[category] || room.lead.team === team.id ||
        bidIssue(team, player, room.lead.price, season.rules)) return settle(room, season, now);
    if (control(room, team.id, now) && aiValue(room, season, team, player) < room.lead.price) return settle(room, season, now);
    room.rtm = { team: team.id, category, price: room.lead.price, stage: 'claim', winner: room.lead.team };
    room.phase = 'rtm';
    room.deadline = now + room.settings.seconds * 1000;
  }
  function simulateLot(room, season, now, excluded) {
    const player = season.players[room.order[room.index]];
    if (room.phase === 'bidding') {
      while (now < room.deadline) {
        const price = nextBid(room, player, season.rules);
        const bidders = Object.values(room.teams).filter(team =>
          team.id !== room.lead?.team && team.id !== excluded && !bidIssue(team, player, price, season.rules))
          .map(team => [team, aiValue(room, season, team, player)]).filter(([, value]) => value >= price);
        if (!bidders.length) break;
        const [team] = bidders[Math.floor(random(room) * bidders.length)];
        placeBid(room, season, team.id, { id: randomBytes(12).toString('hex'), lot: room.index, player: player.id, price }, now);
      }
      closeBidding(room, season, now);
    }
    if (room.phase === 'rtm') {
      const { team, price } = room.rtm;
      const claimant = room.teams[team];
      acceptRtm(room, team !== excluded && !bidIssue(claimant, player, price, season.rules) &&
        aiValue(room, season, claimant, player) >= price, now);
    }
  }
  const managersWatching = room => room.people.filter(person => person.team).every(person => person.simulate);
  function finishIntoTournament(room, season, now) {
    room.paused = 0;
    while (room.phase !== 'finished') {
      if (room.phase === 'result') openNext(room, season, now);
      else simulateLot(room, season, now);
    }
    room.rankings = rank(room, season);
    room.tournament = createTournament(room.teams);
    room.phase = 'tournament';
  }
  // Event handlers and ticks mutate rooms synchronously. Each committed snapshot is a single SQLite write.
  io.on('connection', socket => {
    let times = [];
    const handle = (event, action) => socket.on(event, (payload, ack) => {
      if (typeof ack !== 'function') return;
      try {
        const now = clock();
        times = times.filter(time => time > now - 1000);
        check(times.length < 12, 'Too many actions');
        times.push(now);
        check(payload && typeof payload === 'object' && !Array.isArray(payload), 'Invalid action');
        ack({ ok: true, ...action(payload, now) });
      } catch (error) {
        ack({ ok: false, error: error.message });
      }
    });
    handle('create', input => {
      const season = seasons.get(input.year);
      check(season, 'This season is unavailable');
      check(rooms.size < 250, 'Room capacity reached');
      const name = text(input.name, 24);
      check(name, 'Enter a display name');
      let code;
      do { code = randomBytes(3).toString('hex').toUpperCase(); } while (rooms.has(code));
      const settings = {
        difficulty: [1, 2, 3].includes(input.difficulty) ? input.difficulty : 2,
        seconds: [3, 5, 8, 12, 20, 30].includes(input.seconds) ? input.seconds : 8,
        takeover: [10, 20, 30, 60].includes(input.takeover) ? input.takeover : 20, recall: input.recall === true,
        sprint: input.sprint === true,
      };
      const order = season.players.map((_player, index) => index).filter(index => !settings.sprint || index < 24);
      const teams = Object.fromEntries(season.teams.map(team => [team.id, { ...team, startPurse: team.purse, squad: team.retained, retained: undefined, xi: null }]));
      const room = { code, year: season.year, mode: input.mode === 'solo' ? 'solo' : 'multi', settings, teams, people: [], seed: randomBytes(4).readUInt32LE(), phase: 'lobby', order, index: -1, outcomes: [], bids: [] };
      const { token, person } = member(room, name);
      room.host = person.id;
      rooms.set(code, room);
      attach(socket, room, person);
      publish(room);
      return { code, token, id: person.id };
    });
    handle('join', input => {
      const room = rooms.get(roomCode(input.code));
      check(room, 'Room code was not found');
      check(room.mode === 'multi' && room.phase === 'lobby', 'Room is closed to new players');
      check(room.people.length < Object.keys(room.teams).length, 'Room is full');
      const name = text(input.name, 24);
      check(name, 'Enter a display name');
      const { token, person } = member(room, name);
      attach(socket, room, person);
      publish(room);
      return { code: room.code, token, id: person.id };
    });
    handle('resume', input => {
      const room = rooms.get(roomCode(input.code));
      const token = text(input.token, 64);
      const person = room?.people.find(item => item.tokenHash === digest(token));
      check(person, 'Saved session was not found');
      attach(socket, room, person);
      publish(room);
      return { code: room.code, token, id: person.id };
    });
    handle('select', input => {
      const { room, person } = context(socket);
      check(room.phase === 'lobby' && Object.hasOwn(room.teams, input.team), 'Franchise unavailable');
      check(!room.people.some(other => other !== person && other.team === input.team), 'Franchise is taken');
      person.team = input.team;
      person.ready = false;
      publish(room);
    });
    handle('ready', () => {
      const { room, person } = context(socket);
      check(room.phase === 'lobby' && person.team, 'Choose a franchise first');
      person.ready = !person.ready;
      publish(room);
    });
    handle('start', (_input, now) => {
      const { room, person, season } = context(socket);
      check(room.host === person.id && room.phase === 'lobby', 'Only the host can start');
      check(person.team, 'Choose your franchise first');
      check(room.people.every(other => other === person || (other.ready && other.team)), 'Waiting for participants to ready up');
      openNext(room, season, now);
      publish(room);
    });
    handle('pause', (_input, now) => {
      const { room, person } = context(socket);
      check(room.host === person.id && ['bidding', 'result', 'rtm'].includes(room.phase), 'Only the host can pause');
      if (room.paused) {
        room.deadline = now + room.paused;
        room.paused = 0;
      } else room.paused = Math.max(1, room.deadline - now);
      publish(room);
    });
    handle('bid', (input, now) => {
      const { room, person, season } = context(socket);
      check(!person.simulate, 'Your franchise is on AI control');
      check(person.team && /^[\w-]{8,80}$/.test(text(input.id, 81)) && Number.isSafeInteger(input.price), 'Invalid bid');
      const bid = placeBid(room, season, person.team, input, now);
      room.aiAt = now + 400;
      publish(room);
      return { bid };
    });
    handle('pass', input => {
      const { room, person } = context(socket);
      check(person.team && !person.simulate && room.phase === 'bidding' && room.index === input.lot, 'This lot is unavailable');
      // Pass is informational. It leaves the player free to bid on this or any future lot.
    });
    handle('skip-player', (input, now) => {
      const { room, person, season } = context(socket);
      check(room.mode === 'solo' && person.id === room.host && !person.simulate, 'This action is available under human control in single player');
      check(room.phase === 'bidding' && !room.paused && room.index === input.lot, 'This lot is unavailable');
      simulateLot(room, season, now, person.team);
      publish(room);
    });
    handle('spectate', (input, now) => {
      const { room, person, season } = context(socket);
      check(['bidding', 'rtm', 'result'].includes(room.phase) && room.teams[person.team]?.squad.length >= season.rules.min,
        'Your franchise must reach the minimum squad size');
      person.simulate = input.enabled === true;
      if (managersWatching(room)) finishIntoTournament(room, season, now);
      publish(room);
    });
    handle('emote', (input, now) => {
      const { room, person } = context(socket);
      check(person.team && ['bidding', 'rtm', 'result'].includes(room.phase), 'Reactions are available in the auction');
      check(['fire', 'respect', 'shock', 'eyes'].includes(input.kind), 'Unknown reaction');
      check(now - (person.lastEmote ?? -Infinity) >= 3500, 'Wait a moment before reacting again');
      person.lastEmote = now;
      room.emotes = [...(room.emotes || []).filter(item => now - item.at < 6000).slice(-7),
        { team: person.team, kind: input.kind, at: now, id: randomBytes(6).toString('hex') }];
      publish(room);
    });
    handle('rtm', (input, now) => {
      const { room, person, season } = context(socket);
      check(!person.simulate, 'Your franchise is on AI control');
      check(room.phase === 'rtm' && !room.paused && now < room.deadline && room.index === input.lot, 'RTM decision closed');
      const rtm = room.rtm;
      if (rtm.stage === 'claim') {
        check(person.team === rtm.team, 'Only the eligible franchise can claim');
        if (input.use === true) {
          rtm.stage = 'raise';
          room.deadline = now + room.settings.seconds * 1000;
        } else acceptRtm(room, false, now);
      } else if (rtm.stage === 'raise') {
        check(person.team === rtm.winner, 'Only the leading franchise can raise');
        const price = Number(input.price);
        if (Number.isSafeInteger(price) && price > room.lead.price) {
          check(!bidIssue(room.teams[rtm.winner], season.players[room.order[room.index]], price, season.rules), 'Final offer exceeds available budget');
          rtm.price = price;
          room.lead = { ...room.lead, price };
        }
        rtm.stage = 'match';
        room.deadline = now + room.settings.seconds * 1000;
      } else {
        check(person.team === rtm.team, 'Only the eligible franchise can match');
        const team = room.teams[rtm.team];
        if (input.use === true) check(!bidIssue(team, season.players[room.order[room.index]], rtm.price, season.rules), 'Final offer exceeds available budget');
        acceptRtm(room, input.use === true, now);
      }
      publish(room);
    });
    handle('lineup', input => {
      const { room, person, season } = context(socket);
      check(person.team && room.phase !== 'lobby', 'Squad is unavailable');
      const team = room.teams[person.team];
      if (input.ids === null) team.xi = null;
      else {
        check(Array.isArray(input.ids) && input.ids.length <= 11 && new Set(input.ids).size === input.ids.length, 'Choose up to 11 unique players');
        const pool = input.ids.map(id => team.squad.find(player => player.id === id));
        check(pool.every(Boolean) && pool.filter(player => player.country !== 'India').length <= season.rules.xiOverseas, 'Invalid Playing XI');
        team.xi = input.ids;
      }
      publish(room);
    });
    handle('impact-nomination', input => {
      const { room, person } = context(socket);
      const team = room.teams[person.team];
      check(room.phase === 'tournament' && team?.squad.some(player => player.id === input.player), 'Select a player from your auction squad');
      team.impact = input.player;
      publish(room);
    });
    handle('training', input => {
      const { room, person } = context(socket);
      const team = room.teams[person.team];
      check(team && room.tournament, 'Training is available after the auction');
      check(trainingFocus.includes(input.focus) && trainingLoad.includes(input.load), 'Choose a valid training session');
      const upcoming = room.tournament.fixtures.slice(room.tournament.cursor).find(fixture =>
        fixture.id !== room.tournament.match?.fixtureId && [fixture.home, fixture.away].includes(team.id));
      check(upcoming, 'Your franchise has no upcoming fixture to prepare for');
      team.training = { fixture: upcoming.id, focus: input.focus, load: input.load };
      publish(room);
    });
    handle('tournament:start', () => {
      const { room, person } = context(socket);
      check(person.id === room.host && room.phase === 'finished', 'The host can start the season after the auction');
      room.tournament = createTournament(room.teams);
      room.phase = 'tournament';
      publish(room);
    });
    handle('match', input => {
      const { room, person, season } = context(socket);
      const tournament = room.tournament;
      const fixture = tournament?.fixtures[tournament.cursor];
      check(fixture && fixture.id === input.fixture, 'This fixture has changed');
      const match = tournament.match;
      const playing = person.team === fixture.home || person.team === fixture.away;
      const isHost = person.id === room.host;
      if (input.action === 'tactic') {
        check(playing && match && match.step === input.step, 'Tactics are unavailable for this over');
        check(['steady', 'balanced', 'attack'].includes(input.style), 'Choose a valid tactic');
        const innings = match.innings[match.batting];
        const tactic = match.tactics[person.team] ??= {};
        if (innings.team === person.team) {
          const striker = match.lineups[person.team][innings.striker];
          check(striker, 'No batter is at the crease');
          tactic.batters ??= {};
          if (input.individual === true) tactic.batters[striker.id] = input.style;
          else {
            tactic.style = input.style;
            delete tactic.batters[striker.id];
          }
        } else {
          const candidates = availableBowlers(match);
          const bowler = input.bowler ? candidates.find(player => player.id === input.bowler) : candidates[0];
          check(bowler || !input.bowler, 'Bowler is unavailable this over');
          const delivery = input.delivery || 'stock';
          check(deliveries(bowler).includes(delivery), 'This delivery is unavailable for the selected bowler');
          const line = input.line || 'stumps', length = input.length || 'good', field = input.field || 'balanced';
          check(bowlingLines.includes(line) && bowlingLengths.includes(length) && fields.includes(field), 'Choose an available bowling and field plan');
          Object.assign(tactic, { style: input.style, bowler: input.bowler || null, delivery, line, length, field });
        }
      } else if (input.action === 'open') {
        check(playing || isHost, 'Only managers or the host can start the match');
        openMatch(room, season.rules);
      } else if (input.action === 'toss') {
        check(playing && match && match.step === 0 && !match.tossChoice && person.team === match.tossWinner, 'The toss decision is unavailable');
        check(input.choice === 'bat' || input.choice === 'bowl', 'Choose to bat or bowl');
        match.tossChoice = input.choice;
        if (input.choice === 'bowl') match.innings.reverse();
      } else if (input.action === 'over') {
        check((playing || isHost) && match && match.step === input.step, 'This over has already moved on');
        advanceOver(room);
      } else if (input.action === 'ball') {
        check((playing || isHost) && match && match.step === input.step, 'This delivery has already moved on');
        playDelivery(room);
      } else if (input.action === 'impact') {
        check(playing && match && match.step === input.step, 'The match has already moved on');
        useImpactPlayer(match, person.team, input.incoming, input.outgoing, season.rules.xiOverseas);
      } else if (input.action === 'innings') {
        check(isHost && match && match.step === input.step, 'Only the host can simulate the innings');
        const batting = match.batting;
        do advanceOver(room);
        while (tournament.match && tournament.match.batting === batting);
      } else if (input.action === 'simulate') {
        check(isHost, 'Only the host can simulate the fixture');
        simulateMatch(room, season.rules);
      } else if (input.action === 'skip-ai') {
        check(isHost && !match, 'Only the host can simulate neutral fixtures');
        const isManaged = id => room.people.some(other => other.team === id);
        while (tournament.fixtures[tournament.cursor] && !tournament.champion) {
          const next = tournament.fixtures[tournament.cursor];
          if (isManaged(next.home) || isManaged(next.away)) break;
          simulateMatch(room, season.rules);
        }
      } else throw Error('Unknown match action');
      publish(room);
    });
    handle('scorecard', input => {
      const { room } = context(socket);
      const fixture = room.tournament?.fixtures.find(item => item.id === input.fixture);
      check(fixture?.result, 'Scorecard is unavailable');
      return { fixture };
    });
    handle('season-stats', () => {
      const { room } = context(socket);
      check(room.tournament, 'The season has not started');
      return seasonLeaders(room.tournament);
    });
    handle('leave', () => {
      const { room, person } = context(socket);
      detach(socket);
      if (room.phase === 'lobby' && room.host !== person.id) {
        room.people = room.people.filter(other => other !== person);
        publish(room);
      }
    });
    socket.on('disconnect', () => detach(socket));
  });

  const timer = setInterval(() => {
    const now = clock();
    for (const room of rooms.values()) {
      if (room.paused || !room.deadline) continue;
      const season = seasonFor(room);
      const player = season.players[room.order[room.index]];
      if (now >= room.deadline) {
        if (room.phase === 'bidding') closeBidding(room, season, now);
        else if (room.phase === 'rtm') {
          if (room.rtm.stage === 'raise') {
            room.rtm.stage = 'match';
            room.deadline = now + room.settings.seconds * 1000;
          } else acceptRtm(room, false, now);
        } else if (room.phase === 'result') {
          room.recalled = room.index >= season.players.length - 1;
          openNext(room, season, now);
          if (room.phase === 'finished') room.rankings = rank(room, season);
        }
        publish(room);
      } else if (room.phase === 'rtm') {
        const { team, winner, stage, price } = room.rtm;
        if (room.deadline - now < room.settings.seconds * 1000 - 600 && control(room, stage === 'raise' ? winner : team, now)) {
          if (stage === 'claim') room.rtm.stage = 'raise';
          else if (stage === 'raise') room.rtm.stage = 'match';
          else acceptRtm(room, !bidIssue(room.teams[team], player, price, season.rules) && aiValue(room, season, room.teams[team], player) >= price, now);
          if (room.phase === 'rtm') room.deadline = now + room.settings.seconds * 1000;
          publish(room);
        }
      } else if (room.phase === 'bidding' && now >= (room.aiAt ?? 0)) {
        room.aiAt = now + 475 + random(room) * 700;
        const price = nextBid(room, player, season.rules);
        const options = Object.values(room.teams).filter(team => team.id !== room.lead?.team && control(room, team.id, now) &&
          !bidIssue(team, player, price, season.rules)).map(team => [team, aiValue(room, season, team, player)]);
        const candidates = options.filter(([, value]) => value >= price);
        if (candidates.length) {
          const [team] = candidates[Math.floor(random(room) * candidates.length)];
          placeBid(room, season, team.id, { id: randomBytes(12).toString('hex'), lot: room.index, player: player.id, price }, now);
          publish(room);
        }
      }
    }
  }, 100);
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, host, resolve); });
  return {
    port: server.address().port,
    close: () => new Promise(resolve => { clearInterval(timer); io.close(() => { db.close(); resolve(); }); }),
  };
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const service = await startServer();
  console.log('AUCTION XI listening on port ' + service.port);
}
