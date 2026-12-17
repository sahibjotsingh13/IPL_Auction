import React, { lazy, Suspense, useEffect, useRef, useState, useMemo } from 'react';
import { createRoot } from 'react-dom/client';
import { io } from 'socket.io-client';
import { ArrowRight, ChevronLeft, CircleHelp, Clipboard, Download, Eye, Flame, Gavel, Handshake, History, Pause, Play, Radio, Settings, Shield, Trophy, Users, Volume2, X, Zap } from 'lucide-react';
import { recommendation } from '../server/engine.mjs';
import Tournament from './tournament.jsx';
import { Face } from './face.jsx';
import { soundtrack } from './music.mjs';
import './style.css';
import './manager.css';
import clips from '../public/music/clips.json';
const Scene = lazy(() => import('./scene.jsx'));

const backend = import.meta.env.VITE_AUCTION_BACKEND?.replace(/\/$/, '') || '';
const socket = io(backend || undefined, { autoConnect: false });
const sessionKey = 'auction-xi-session';
const readSession = () => { try { return JSON.parse(localStorage.getItem(sessionKey)); } catch { return null; } };
const inviteCode = new URLSearchParams(location.search).get('room') || '';
const cash = value => value >= 100 ? '₹' + (value / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 }) + ' Cr' : '₹' + value + ' L';
const title = value => value.toLowerCase().replace(/(^|[- ])[a-z]/g, part => part.toUpperCase());
const levels = ['Beginner', 'Moderate', 'Expert'];
const reactions = {
  fire: [Flame, 'Big bid'], respect: [Handshake, 'Respect'], shock: [Zap, 'What a steal'], eyes: [Eye, 'Watching'],
};
const initialOptions = { difficulty: 2, seconds: 8, recall: false, sprint: false, takeover: 20 };
function emit(event, payload = {}) {
  return new Promise((resolve, reject) => socket.timeout(5500).emit(event, payload, (error, result) =>
    error || !result.ok ? reject(Error(error ? 'Connection timed out. Try again.' : result.error)) : resolve(result)));
}
function invitation(code) { return new URL('?room=' + code, location.origin).href; }
function Brand({ onClick }) {
  return <button className="brand" onClick={onClick}><img src="/crest.svg" alt="" /><span>AUCTION <em>XI</em><small>CRICKET AUCTION SIM</small></span></button>;
}
function Chip({ children }) { return <span className="chip">{children}</span>; }

function App() {
  const [manifest, setManifest] = useState([]);
  const [screen, setScreen] = useState('home');
  const [modal, setModal] = useState(inviteCode ? 'join' : '');
  const [mode, setMode] = useState('solo');
  const [filter, setFilter] = useState('All');
  const [year, setYear] = useState(null);
  const [room, setRoom] = useState(null);
  const [session, setSession] = useState(null);
  const [saved, setSaved] = useState(readSession);
  const [online, setOnline] = useState(false);
  const [name, setName] = useState(localStorage.getItem('auction-xi-name') || '');
  const [code, setCode] = useState(inviteCode);
  const [options, setOptions] = useState(initialOptions);
  const [sound, setSound] = useState(localStorage.getItem('auction-xi-sound') === 'true');
  const [music, setMusic] = useState(false);
  const audioElement = useRef(null);
  const playlist = useRef(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState('Auction');
  const [notice, setNotice] = useState('');
  const [showAuction, setShowAuction] = useState(false);
  const [audioContext, setAudioContext] = useState(null);
  const selected = manifest.find(entry => entry.year === year);
  const me = room?.participants.find(person => person.id === session?.id);
  const team = room?.teams[me?.team];
  const host = room?.host === me?.id;
  useEffect(() => () => playlist.current?.dispose(), []);
  useEffect(() => {
    fetch(backend + '/api/seasons').then(response => {
      if (!response.ok) throw Error();
      return response.json();
    }).then(setManifest).catch(() => setError('The season archive is unavailable. Reload when connected.'));
    const receive = state => setRoom(state);
    const resume = () => {
      setOnline(true);
      const current = readSession();
      if (current?.active) emit('resume', current).catch(err => {
        setError(err.message);
        setScreen('home');
      });
    };
    const offline = () => setOnline(false);
    socket.on('state', receive).on('connect', resume).on('disconnect', offline).connect();
    const current = readSession();
    if (current?.active && (!inviteCode || inviteCode === current.code)) {
      setSession(current);
      setScreen('room');
      setModal('');
    } else if (current?.active) {
      const inactive = { ...current, active: false };
      localStorage.setItem(sessionKey, JSON.stringify(inactive));
      setSaved(inactive);
    }
    return () => { socket.off('state', receive).off('connect', resume).off('disconnect', offline).disconnect(); };
  }, []);
  useEffect(() => {
    if (!sound || !audioContext || !room?.lead) return;
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.frequency.value = room.phase === 'result' ? 330 : 625;
    gain.gain.value = 0.035;
    oscillator.connect(gain).connect(audioContext.destination);
    oscillator.start();
    gain.gain.exponentialRampToValueAtTime(.001, audioContext.currentTime + .12);
    oscillator.stop(audioContext.currentTime + .13);
  }, [room?.lead?.id, room?.phase, sound, audioContext]);
  function enableAudio() {
    if (!audioContext) {
      const Context = window.AudioContext || window.webkitAudioContext;
      if (Context) setAudioContext(new Context());
    } else if (audioContext.state === 'suspended') audioContext.resume().catch(() => {});
  }
  async function toggleMusic() {
    if (music) {
      playlist.current?.pause();
      setMusic(false);
      return;
    }
    const reportError = () => {
      setMusic(false);
      setNotice('Background music could not play');
      setTimeout(() => setNotice(''), 2400);
    };
    playlist.current ??= soundtrack(audioElement.current, clips.map(clip => clip.src), reportError);
    setMusic(true);
    try { await playlist.current.start(); } catch { reportError(); }
  }
  function toggleSound() {
    if (!sound) enableAudio();
    localStorage.setItem('auction-xi-sound', String(!sound));
    setSound(!sound);
  }
  async function run(action) {
    if (busy) return;
    setError('');
    setBusy(true);
    try { await action(); } catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  function enter(credential) {
    const active = { ...credential, active: true };
    localStorage.setItem(sessionKey, JSON.stringify(active));
    localStorage.setItem('auction-xi-name', name.trim());
    setSession(active);
    setSaved(active);
    setScreen('room');
    setModal('');
    setTab('Auction');
    history.replaceState({}, '', '/');
  }
  function goHome() {
    const current = readSession();
    if (current) {
      const inactive = { ...current, active: false };
      localStorage.setItem(sessionKey, JSON.stringify(inactive));
      setSaved(inactive);
    }
    socket.disconnect();
    socket.connect();
    setScreen('home');
    setRoom(null);
    setSession(null);
    setModal('');
    setError('');
  }
  function browse(next) {
    setMode(next); setYear(null); setFilter('All'); setScreen('archive'); setError('');
  }
  const action = (event, payload) => run(() => emit(event, payload));
  const pick = year => { setYear(year); setError(''); };
  const create = event => {
    event.preventDefault();
    run(async () => enter(await emit('create', { name, mode, year, ...options })));
  };
  const copy = value => run(async () => {
    await navigator.clipboard.writeText(value);
    setNotice('Copied to clipboard');
    setTimeout(() => setNotice(''), 2000);
  });
  const openModal = value => { setModal(value); setError(''); };
  const renderOption = (id, label, values) => <label>{label}<select value={options[id]} onChange={event => setOptions({ ...options, [id]: Number(event.target.value) })}>{values.map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>;
  const active = screen === 'room' && room && me;
  const live = active && ['bidding', 'rtm', 'result'].includes(room.phase);
  const openSetup = () => openModal('setup');
  return <div className={'app ' + (screen === 'home' ? 'home-shell' : 'inner-shell')} style={{ '--team': team?.color || 'var(--gold)' }}>
    <audio ref={audioElement} preload="none" aria-hidden="true" hidden/>
    <header className="top"><Brand onClick={goHome} /><div className="top-right"><span className="online"><i className={online ? 'lit' : ''} />{online ? 'ONLINE' : 'CONNECTING'}</span><button className="icon-button music-button" title={music ? 'Mute music' : 'Play music'} aria-label={music ? 'Mute music' : 'Play music'} aria-pressed={music} onClick={toggleMusic}><Volume2 size={18}/></button><button className="icon-button" title="How to play" aria-label="How to play" onClick={() => openModal('help')}><CircleHelp size={19}/></button><button className="icon-button" title="Settings" aria-label="Settings" onClick={() => openModal('settings')}><Settings size={19}/></button></div></header>

    {screen === 'home' && <main className="home">
      <div className="stadium" aria-hidden="true"/><div className="stadium-overlay" aria-hidden="true"/>
      <section className="home-copy">
        <div className="eyebrow"><span/> THE IPL AUCTION SIMULATOR</div>
        <h1>BUILD YOUR<br/><em>LEGACY<span>.</span></em></h1>
        <p>Build your squad. Outsmart your rivals.<br/>Take your seat at the IPL auction table.</p>
        <Suspense fallback={<div className="game-scene scene-stadium" aria-hidden="true"/>}><Scene/></Suspense>
        <div className="mode-grid">
          <button className="mode primary" onClick={() => browse('solo')}><Gavel size={23}/><span><strong>Single Player</strong><small>Take on AI franchises</small></span><ArrowRight className="arrow" size={19}/></button>
          <button className="mode" onClick={() => browse('multi')}><Users size={23}/><span><strong>Create Room</strong><small>Host a private auction</small></span><ArrowRight className="arrow" size={19}/></button>
          <button className="mode" onClick={() => openModal('join')}><Radio size={22}/><span><strong>Join Room</strong><small>Enter an invitation code</small></span><ArrowRight className="arrow" size={19}/></button>
        </div>
        {saved && <button className="text-button continue" onClick={() => run(async () => enter(await emit('resume', saved)))}><Play size={16}/> Continue saved auction</button>}
        <button className="text-button archive-link" onClick={() => browse('archive')}><History size={18}/> Historical Auction Archive <ArrowRight size={16}/></button>
        {error && !modal && <p className="error" role="alert">{error}</p>}
      </section>
      <div className="broadcast-mark"><span>AUCTION</span><strong>XI</strong></div>
      <footer><span>AUCTION XI</span><small>Unofficial fan-made cricket auction simulation.</small></footer>
    </main>}

    {screen === 'archive' && <main className="workspace">
      <button className="text-button" onClick={goHome}><ChevronLeft size={18}/> Main menu</button>
      <div className="page-heading"><div className="eyebrow"><span/> THE IPL THROUGH THE YEARS</div><h1>{mode === 'archive' ? 'Auction Archive' : 'Select a Season'}</h1></div>
      <div className="filters">{['All', 'Mega', 'Mini'].map(value => <button key={value} className={filter === value ? 'selected' : ''} onClick={() => setFilter(value)}>{value === 'All' ? 'All Seasons' : value + ' Auctions'}</button>)}</div>
      <div className="season-grid">{manifest.filter(entry => filter === 'All' || entry.format === filter).map(entry =>
        <button key={entry.year} className={'season ' + (entry.year === year ? 'selected' : '')} onClick={() => pick(entry.year)}>
          <Chip>{entry.format ? entry.format + ' auction' : 'Historical season'}</Chip><strong>{entry.year}</strong>
          <span>{entry.playable ? entry.teamCount + ' franchises · ' + entry.actualCount + ' players' : 'Import pending'}</span>
        </button>)}</div>
      {selected && <section className="panel season-detail"><div><h2>{selected.year} {selected.format ? selected.format + ' Auction' : 'Archive'}</h2><p>{selected.summary || 'Historical data is awaiting verification.'}</p>
        {selected.missing?.length > 0 && <small>Pending verification · {selected.missing.join(', ')}</small>}
        {selected.sources?.[0] && <p><a href={selected.sources[0]} target="_blank" rel="noreferrer">Official auction records</a></p>}</div>
        {selected.playable && <button className="primary" onClick={() => { if (mode === 'archive') setMode('solo'); openSetup(); }}>Set up auction <ArrowRight size={18}/></button>}</section>}
    </main>}

    {screen === 'room' && !active && <main className="workspace"><h1>Connecting to room</h1>{error && <p className="error">{error}</p>}<button onClick={goHome}>Main menu</button></main>}
    {active && room.phase === 'lobby' && <main className="workspace">
      <div className="lobby-heading"><div className="page-heading"><div className="eyebrow"><span/> {room.year} IPL AUCTION</div><h1>Choose Your Franchise</h1><p>{levels[room.settings.difficulty - 1]} AI · {room.settings.seconds}s timer · {room.settings.sprint ? '24-player sprint' : 'Full auction pool'}</p></div>
      {room.mode === 'multi' && <div className="room-code"><small>PRIVATE ROOM</small><strong>{room.code}</strong><button onClick={() => copy(invitation(room.code))}><Clipboard size={16}/> Copy invitation</button></div>}</div>
      <div className="team-grid">{Object.values(room.teams).map(item => {
        const owner = room.participants.find(person => person.team === item.id);
        return <button key={item.id} disabled={Boolean(owner && owner.id !== me.id) || busy} className={'team-pick ' + (item.id === team?.id ? 'selected' : '')} style={{ '--franchise': item.color }} onClick={() => action('select', { team: item.id })}>
          <span className="jersey">{item.id}</span><strong>{item.name}</strong><span className="team-purse">{cash(item.purse)}</span>
          <small>{item.squad.length} retained · {room.rules.max - item.squad.length} open</small>
          <small>{room.rules.overseas - item.squad.filter(player => player.country !== 'India').length} overseas slots</small>
          <span>{owner ? owner.name + (owner.connected ? (owner.ready ? ' · Ready' : '') : ' · Offline') : 'AI if unclaimed'}</span>
        </button>;
      })}</div>
      {team && <p className="retained"><strong>Retained</strong> {team.squad.map(player => player.name).join(', ') || 'None'}</p>}
      {room.participants.some(person => !person.team) && <p className="muted">{room.participants.filter(person => !person.team).map(person => person.name).join(', ')} selecting franchises</p>}
      <div className="lobby-actions">{room.mode === 'multi' && !host && <button disabled={!team || busy} onClick={() => action('ready')}>{me.ready ? 'Cancel ready' : 'Ready up'}</button>}
        {host && <button className="primary" disabled={!team || busy} onClick={() => action('start')}><Play size={18}/> Start auction</button>}</div>
    </main>}

    {live && <Arena {...{ room, team, me, host, online, busy, tab, setTab, action, setNotice }} />}
    {active && (room.phase === 'finished' || showAuction && room.phase === 'tournament') && <Results
      {...{ room, team, action, copy, goHome, browse }}
      startSeason={room.tournament ? () => setShowAuction(false) : host ? () => action('tournament:start') : null}
      rematch={() => { setYear(room.year); setMode(room.mode); setOptions(room.settings); openSetup(); }} />}
    {active && room.phase === 'tournament' && !showAuction && <Tournament room={room} team={team} host={host} busy={busy || !online}
      matchAction={(input, advance) => run(async () => {
        await emit('match', input);
        if (advance) await emit('match', { action: advance, fixture: input.fixture, step: input.step });
      })}
      requestScore={(fixture, callback) => run(async () => callback((await emit('scorecard', { fixture })).fixture))}
      requestStats={callback => run(async () => callback(await emit('season-stats')))}
      nominate={player => action('impact-nomination', { player })}
      planTraining={plan => action('training', plan)}
      squad={<Squad team={team} rules={room.rules} edit={ids => action('lineup', { ids })}/>}
      back={goHome} showAuction={() => setShowAuction(true)} />}
    {screen !== 'home' && error && !modal && <div className="toast error" role="alert">{error} <button aria-label="Dismiss message" onClick={() => setError('')}><X size={16}/></button></div>}
    {notice && <div className="toast" role="status">{notice}</div>}
    {modal && <div className="backdrop" onClick={() => setModal('')}><section className="dialog panel" role="dialog" aria-modal="true" aria-labelledby="dialog-title" onClick={event => event.stopPropagation()}>
      <button className="icon-button close" aria-label="Close dialog" onClick={() => setModal('')}><X size={22}/></button>
      {modal === 'join' && <><h2 id="dialog-title">Join a Room</h2><form onSubmit={event => { event.preventDefault(); run(async () => enter(await emit('join', { name, code }))); }}><label>Display name<input value={name} maxLength={24} required onChange={event => setName(event.target.value)} autoComplete="nickname" /></label><label>Room code<input className="code-input" maxLength={6} required value={code} onChange={event => setCode(event.target.value.toUpperCase())}/></label><button className="primary" disabled={busy || !online}>Join auction <ArrowRight size={18}/></button></form></>}
      {modal === 'setup' && <><h2 id="dialog-title">{year} Auction Setup</h2><form onSubmit={create}><label>Display name<input value={name} required maxLength={24} onChange={event => setName(event.target.value)} autoComplete="nickname" /></label>
        <div className="form-grid">{renderOption('difficulty', 'AI difficulty', levels.map((label, index) => [index + 1, label]))}{renderOption('seconds', 'Bid timer', [3, 5, 8, 12, 20, 30].map(value => [value, value + ' seconds']))}</div>
        {mode === 'multi' && renderOption('takeover', 'Disconnected player AI takeover', [10, 20, 30, 60].map(value => [value, value + ' seconds']))}
        <label className="check"><input type="checkbox" checked={options.sprint} onChange={event => setOptions({ ...options, sprint: event.target.checked })}/> 24-player sprint</label>
        <label className="check"><input type="checkbox" checked={options.recall} onChange={event => setOptions({ ...options, recall: event.target.checked })}/> Recall unsold players once</label>
        <button className="primary" disabled={busy || !online}>Choose franchise <ArrowRight size={18}/></button></form></>}
      {modal === 'help' && <><h2 id="dialog-title">How to Play</h2><ol className="help"><li>Choose an auction season and claim a franchise.</li><li>Bid on the current player before the server timer expires. Every accepted bid resets the countdown.</li><li>Pass skips your turn without removing your ability to bid. Squad, overseas and budget rules apply to everyone.</li><li>Choose a balanced Playing XI and compare squads when the auction concludes.</li></ol></>}
      {modal === 'settings' && <><h2 id="dialog-title">Game Settings</h2><div className="form-grid"><button onClick={toggleMusic}><Volume2 size={17}/> Music {music ? 'on' : 'off'}</button><button onClick={toggleSound}><Volume2 size={17}/> Effects {sound ? 'on' : 'off'}</button></div><p><a href="/credits.html" target="_blank" rel="noreferrer">Photo and soundtrack credits</a></p></>}
      {error && <p className="error" role="alert">{error}</p>}
    </section></div>}
  </div>;
}

function Arena({ room, team, me, host, online, busy, tab, setTab, action, setNotice }) {
  const [time, setTime] = useState(Date.now());
  const [offer, setOffer] = useState('');
  const offset = useMemo(() => room.serverNow - Date.now(), [room.serverNow]);
  useEffect(() => { const tick = setInterval(() => setTime(Date.now()), 100); return () => clearInterval(tick); }, []);
  useEffect(() => setOffer(''), [room.index]);
  const remaining = Math.max(0, room.deadline - time - offset);
  const player = room.player;
  const leader = room.teams[room.lead?.team];
  const status = room.phase === 'result' ? (room.latest?.team ? 'Sold' : 'Unsold') : room.phase === 'rtm' ? 'Right to Match' : 'Live auction';
  const canBid = online && team && !me.simulate && !busy && !room.paused && room.phase === 'bidding' && remaining > 0 && team.id !== leader?.id;
  const canSpectate = team?.squad.length >= room.rules.min;
  const waiting = room.participants.filter(person => person.team && !person.simulate).length;
  const visibleEmotes = (room.emotes || []).filter(emote => time + offset - emote.at < 6000).slice(-3);
  return <main className="arena">
    <div className="arena-heading"><div><Chip><i className="lit"/> {status}</Chip><h1>{room.year} Auction</h1></div><div className="lot-number"><small>LOT</small> {Math.min(room.index + 1, room.total)} / {room.total}</div>{host && <button onClick={() => action('pause')} disabled={!online || busy}>{room.paused ? <Play size={16}/> : <Pause size={16}/>} {room.paused ? 'Resume' : 'Pause'}</button>}</div>
    {canSpectate && <div className="fast-finish"><button disabled={busy || !online} onClick={() => action('spectate', { enabled: !me.simulate })}>{me.simulate ? 'Return to bidding' : 'Simulate to tournament'} <ArrowRight size={16}/></button>
      {me.simulate && <small>AI manages {team.id}. {waiting} {waiting === 1 ? 'manager' : 'managers'} still bidding.</small>}</div>}
    <div className="arena-grid">
      <aside className={'panel competition ' + (tab === 'Teams' ? 'mobile-visible' : '')}><h2>Franchises</h2><div className="team-strip">{Object.values(room.teams).map(item => {
        const owner = room.participants.find(person => person.team === item.id);
        return <div className={'strip-team ' + (item.id === leader?.id ? 'leading' : '')} style={{ '--franchise': item.color }} key={item.id}><span>{item.id}</span><div><strong>{cash(item.purse)}</strong><small>{item.squad.length}/{room.rules.max} · {owner ? (owner.simulate ? 'AI handoff' : owner.connected ? owner.name : 'Reconnecting') : 'AI'}</small></div></div>;
      })}</div></aside>
      <section className={'live-stage ' + (tab === 'Auction' ? 'mobile-visible' : '')}>
        <div className={'player-card ' + (player.set.startsWith('M') ? 'marquee' : '')} key={player.id} style={{ '--franchise': room.phase === 'result' && room.latest?.team ? room.teams[room.latest.team].color : 'var(--gold)' }}>
          <div className="player-top"><Chip>{player.set} · {player.status}</Chip><div className="rating">{player.rating}<small>OVR · RANK #{player.overallRank}</small></div></div>
          <div className="player-art"><Face name={player.name} className="face-stage"/></div>
          {room.phase === 'result' && <strong className={'sale ' + (room.latest?.team ? 'sold' : '')}>{room.latest?.team ? 'SOLD · ' + room.latest.team : 'UNSOLD'}</strong>}
          <div className="player-details"><div className="eyebrow">{title(player.role)} · {player.country}</div><h2>{player.name}</h2><small>{player.age ? 'Age ' + player.age + ' · ' : ''}Base price {cash(player.base)}{Number.isInteger(player.ipl) ? ' · ' + player.ipl + ' prior IPL matches' : ''}</small><br/><small>{[player.hand === 'LHB' ? 'Left-hand bat' : player.hand === 'RHB' ? 'Right-hand bat' : '', player.bowling && title(player.bowling)].filter(Boolean).join(' · ')}</small></div>
        </div>
        <div className="emote-row" aria-label="Franchise reactions">
          <div className="emote-actions">{Object.entries(reactions).map(([id, [Icon, label]]) => <button key={id} disabled={busy || !online || !team}
            type="button" title={label} aria-label={'React: ' + label} onClick={() => action('emote', { kind: id })}><Icon size={16}/></button>)}</div>
          <div className="emote-feed" aria-live="polite">{visibleEmotes.map(emote => {
            const [Icon, label] = reactions[emote.kind];
            return <span key={emote.id} title={label} aria-label={emote.team + ': ' + label} style={{ '--emote-color': room.teams[emote.team]?.color }}><Icon size={15}/>{emote.team}</span>;
          })}</div>
        </div>
        <section className="panel bid-panel"><div><span className="muted">{leader ? 'Current bid' : 'Opening bid'}</span><strong className="current-price" key={room.lead?.price}>{cash(room.lead?.price ?? player.base)}</strong><small>{leader ? leader.name : 'Awaiting first bid'}</small></div><div className={'clock ' + (remaining < 2000 ? 'warning' : '')}><strong>{room.paused ? 'Ⅱ' : Math.ceil(remaining / 1000)}</strong><small>{room.paused ? 'PAUSED' : 'SECONDS'}</small></div></section>
        {room.phase === 'rtm' && <section className="panel rtm"><h2>Right to Match</h2><p>{room.rtm.stage === 'raise' ? room.rtm.winner + ' may name a final offer.' : room.rtm.team + ' may match ' + cash(room.rtm.price) + '.'}</p>
          {!me.simulate && room.rtm.stage === 'raise' && team?.id === room.rtm.winner && <div className="form-grid"><input aria-label="Final offer in lakh" type="number" min={room.rtm.price + 1} placeholder="Offer in lakh" value={offer} onChange={event => setOffer(event.target.value)}/><button onClick={() => action('rtm', { lot: room.index, price: Number(offer) })}>Confirm offer</button></div>}
          {!me.simulate && room.rtm.stage !== 'raise' && team?.id === room.rtm.team && <div className="form-grid"><button className="primary" onClick={() => action('rtm', { lot: room.index, use: true })}>Match</button><button onClick={() => action('rtm', { lot: room.index, use: false })}>Decline</button></div>}</section>}
        <div className="bid-actions"><button disabled={!canBid} onClick={() => { action('pass', { lot: room.index }); setNotice('Passed for now'); setTimeout(() => setNotice(''), 1500); }}>Pass</button><button disabled={!canBid} className="primary" onClick={() => action('bid', { id: globalThis.crypto.randomUUID?.() ?? Date.now() + '-' + Math.random().toString(36).slice(2), lot: room.index, player: player.id, price: room.nextPrice })}><Gavel size={20}/> Bid {room.nextPrice !== null ? cash(room.nextPrice) : ''}</button></div>
        {room.mode === 'solo' && !me.simulate && <button className="text-button skip-player" disabled={busy || room.paused || room.phase !== 'bidding' || !online} onClick={() => action('skip-player', { lot: room.index })}>Simulate this player <ArrowRight size={17}/></button>}
      </section>
      <aside className={'side-panel ' + (tab === 'My Squad' || tab === 'History' ? 'mobile-visible' : '')}>
        <div className={'panel aside-squad ' + (tab === 'My Squad' ? 'mobile-visible' : '')}><Squad team={team} rules={room.rules} edit={ids => action('lineup', { ids })}/></div>
        <div className={'panel aside-history ' + (tab === 'History' ? 'mobile-visible' : '')}><h2>Bid History</h2>{room.recent.length ? <ul className="history">{room.recent.map(bid => <li key={bid.id}><b>{bid.team}</b> <small>Lot {bid.lot + 1}</small><span>{cash(bid.price)}</span></li>)}</ul> : <p className="muted">No accepted bids yet.</p>}
          {room.upcoming.length > 0 && <><h3>Upcoming</h3><p className="muted">{room.upcoming.join(' · ')}</p></>}</div>
      </aside>
    </div>
    <nav className="mobile-nav" aria-label="Auction navigation">{[['Auction', Gavel], ['My Squad', Shield], ['Teams', Users], ['History', History]].map(([label, Icon]) => <button className={tab === label ? 'selected' : ''} key={label} onClick={() => setTab(label)}><Icon size={18}/>{label}</button>)}</nav>
  </main>;
}

function Squad({ team, rules, edit }) {
  const recommended = useMemo(() => team ? recommendation(team.squad, rules).map(player => player.id) : [], [team?.squad, rules]);
  const xi = team?.xi ?? recommended;
  const [show, setShow] = useState(false);
  if (!team) return <p className="muted">No franchise selected.</p>;
  const selected = xi.map(id => team.squad.find(player => player.id === id)).filter(Boolean);
  const bench = team.squad.filter(player => !xi.includes(player.id));
  const roleCounts = Object.fromEntries(['BATTER', 'WICKETKEEPER', 'ALL-ROUNDER', 'BOWLER'].map(role => [role, team.squad.filter(player => player.role === role).length]));
  const warnings = [team.squad.length < rules.min && 'Below minimum squad size', xi.length < 11 && 'Playing XI has open slots', !selected.some(player => player.role === 'WICKETKEEPER') && 'No wicketkeeper selected', selected.filter(player => ['BOWLER', 'ALL-ROUNDER'].includes(player.role)).length < 5 && 'Fewer than five bowling options'].filter(Boolean);
  return <><h2>{team.id} Squad</h2><div className="squad-metrics"><strong>{cash(team.purse)}</strong><span>{team.squad.length}/{rules.max} players · {team.squad.filter(player => player.country !== 'India').length}/{rules.overseas} overseas<br/>{cash(team.startPurse - team.purse)} spent at auction</span></div>
    <small className="muted">{Object.entries(roleCounts).map(([role, count]) => title(role) + ' ' + count).join(' · ')}</small>
    <button className="text-button" onClick={() => setShow(!show)}>{show ? 'Hide Playing XI' : 'Show Playing XI'}</button>
    {show && <><div className="pitch">{selected.map((player, index) => <button disabled={!edit} onClick={() => edit(xi.filter(id => id !== player.id))} key={player.id}>{index + 1}. {player.name}</button>)}</div>
      {edit && <ol className="batting-order">{selected.map((player, index) => <li key={player.id}><span>{index + 1}. {player.name}</span><button disabled={index < 1} aria-label={'Move ' + player.name + ' up the order'} onClick={() => { const order = [...xi]; [order[index - 1], order[index]] = [order[index], order[index - 1]]; edit(order); }}>↑</button></li>)}</ol>}
      {warnings.length > 0 && <p className="warning">{warnings.join(' · ')}</p>}
      {edit && <button className="text-button" onClick={() => edit(null)}>Use recommended XI</button>}</>}
    <ul className="squad-list">{(show ? bench : team.squad).map(player => <li key={player.id}>
      <span className="squad-player"><Face name={player.name} className="face-thumb"/><span><strong>{player.name}</strong><small>{title(player.role || 'Role unverified')} · {player.country} · {player.rating} OVR · #{player.overallRank}</small><small>{[player.hand, player.bowling && title(player.bowling)].filter(Boolean).join(' · ')}</small></span></span>
      {show && edit ? <button aria-label={'Add ' + player.name + ' to XI'} onClick={() => edit([...xi, player.id])}>Add</button> : <small>{player.price ? cash(player.price) : 'Retained'}</small>}
    </li>)}</ul></>;
}

function Results({ room, team, action, copy, goHome, rematch, startSeason }) {
  const [view, setView] = useState(team?.id || room.rankings[0].id);
  const winner = room.teams[room.rankings[0].id];
  const sales = room.outcomes.filter(item => item.team);
  const top = [...sales].sort((a, b) => b.price - a.price).slice(0, 3);
  const bestValue = [...sales].sort((a, b) => {
    const find = item => room.teams[item.team].squad.find(player => player.id === item.id);
    return find(b).rating / b.price - find(a).rating / a.price;
  }).slice(0, 3);
  function download() {
    const json = JSON.stringify({ year: room.year, rankings: room.rankings, teams: room.teams, outcomes: room.outcomes }, null, 2);
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    Object.assign(document.createElement('a'), { href: url, download: 'auction-xi-' + room.year + '.json' }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return <main className="workspace results"><div className="result-hero"><div className="trophy-model"><Trophy size={56}/><Suspense fallback={null}><Scene kind="trophy"/></Suspense></div><div className="eyebrow">{room.year} AUCTION CHAMPION</div><h1>{winner.name}</h1><strong>{room.rankings[0].score}/100 squad rating</strong></div>
    <div className="results-grid"><section className="panel"><h2>Leaderboard</h2>{room.rankings.map((row, index) => <button className={'rank-row ' + (row.id === view ? 'selected' : '')} key={row.id} onClick={() => setView(row.id)}><b>{index + 1}. {row.id}</b><svg viewBox="0 0 100 14" role="img" aria-label={'Batting ' + Math.round(row.batting) + ', bowling ' + Math.round(row.bowling) + ', balance ' + Math.round(row.balance)}>{[row.batting, row.bowling, row.balance].map((value, index) => <rect key={index} y={index * 5} height="4" width={value} fill={['#f5c542', '#00d6a0', '#7caaff'][index]}/>)}</svg><span>{cash(room.teams[row.id].purse)}</span><strong>{row.score}</strong></button>)}</section>
    <section className="panel"><h2>View All Squads</h2><Squad team={room.teams[view]} rules={room.rules} edit={team?.id === view ? ids => action('lineup', { ids }) : null}/></section></div>
    <div className="results-grid">{[['Most Expensive', top], ['Best Value', bestValue]].map(([label, list]) => <section className="panel" key={label}><h2>{label}</h2><ul className="history">{list.map(item => <li key={item.id}>{item.player} · {item.team}<strong>{cash(item.price)}</strong></li>)}</ul></section>)}</div>
    <div className="result-actions">{startSeason && <button className="primary" onClick={startSeason}>{room.tournament ? 'Return to season' : 'Start IPL season'} <ArrowRight size={18}/></button>}<button onClick={download}><Download size={18}/> Download results</button><button onClick={() => copy(room.year + ' AUCTION XI results\n' + room.rankings.map((row, index) => (index + 1) + '. ' + room.teams[row.id].name + ' ' + row.score + '/100').join('\n'))}>Share results</button><button onClick={rematch}>Rematch</button><button onClick={goHome}>Main menu</button></div></main>;
}

createRoot(document.getElementById('root')).render(<App/>);
if (import.meta.env.PROD && 'serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
