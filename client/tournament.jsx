import React, { useEffect, useState } from 'react';
import { ArrowRight, Crosshair, Gavel, Trophy } from 'lucide-react';
import { availableBowlers, bowlingLengths, bowlingLines, deliveries, fields, trainingFocus, trainingLoad } from '../server/tournament.mjs';
import { MatchField } from './match-field.jsx';
import { Face } from './face.jsx';

const overs = balls => Math.floor(balls / 6) + '.' + balls % 6;
const label = value => value.replace(/-/g, ' ').replace(/^./, c => c.toUpperCase());

function MatchPortrait({ role, player, figures, accented }) {
  return <div className={'match-player ' + (accented ? 'active-player' : '')}>
    {player && <Face name={player.name} className="face-match"/>}
    <div><small>{role}</small><b>{player?.name || '—'}</b><span>{figures || player?.hand || player?.role}</span></div>
  </div>;
}

function Scorecard({ innings }) {
  return <div className="score-grid">{innings.map(item => <div className="scorecard" key={item.team}>
    <h3>{item.team} <strong>{item.runs}/{item.wickets}</strong> <small>({overs(item.balls)} ov)</small></h3>
    {item.extras > 0 && <small>Extras {item.extras}</small>}
    <ul className="history">{Object.entries(item.batting || {}).map(([id, batter]) => <li key={id}><span>{batter.name}{batter.out ? '' : ' *'}</span><strong>{batter.runs} ({batter.balls})</strong></li>)}</ul>
    {Object.keys(item.bowling || {}).length > 0 && <><h3>Opposition bowling</h3><ul className="history">{Object.entries(item.bowling).map(([id, bowler]) => <li key={id}>{bowler.name}<strong>{bowler.wickets}/{bowler.runs} ({overs(bowler.balls)})</strong></li>)}</ul></>}
  </div>)}</div>;
}

export default function Tournament({ room, team, host, matchAction, busy, requestScore, requestStats, nominate, planTraining, squad, back, showAuction }) {
  const { tournament } = room;
  const { match, fixtures, table, cursor, champion } = tournament;
  const fixture = fixtures[cursor];
  const playing = team && (fixture?.home === team.id || fixture?.away === team.id);
  const innings = match?.innings[match.batting];
  const batting = team && innings?.team === team.id;
  const [style, setStyle] = useState('balanced');
  const [bowler, setBowler] = useState('');
  const [delivery, setDelivery] = useState('stock');
  const [line, setLine] = useState('stumps');
  const [length, setLength] = useState('good');
  const [field, setField] = useState('balanced');
  const [individual, setIndividual] = useState(false);
  const [incoming, setIncoming] = useState('');
  const [outgoing, setOutgoing] = useState('');
  const [section, setSection] = useState('Match Centre');
  const [score, setScore] = useState(null);
  const [mine, setMine] = useState(false);
  const [stats, setStats] = useState(null);
  const [focus, setFocus] = useState('batting');
  const [load, setLoad] = useState('standard');
  const eligible = playing && match && !batting ? availableBowlers(match) : [];
  const deliveryOptions = deliveries(eligible.find(player => player.id === bowler) || eligible[0]);
  const currentOver = Math.floor((innings?.balls ?? 0) / 6);
  const order = match?.lineups[innings?.team];
  const striker = order?.[innings.striker];
  const partner = order?.[innings.partner];
  const defence = match?.lineups[match.innings[1 - match.batting].team];
  const currentBowler = defence?.find(player => player.id === innings.activeOver?.bowler);
  const displayedBowler = currentBowler || (match && (availableBowlers(match).find(player => player.id === bowler) || availableBowlers(match)[0]));
  const battingFigures = player => {
    const line = innings?.batting[player?.id];
    return line && line.runs + ' (' + line.balls + ')';
  };
  const bowlingLine = displayedBowler && innings.bowling[displayedBowler.id];
  const impactBench = playing ? match?.benches?.[team.id] ?? [] : [];
  const impactLineup = playing ? match?.lineups?.[team.id] ?? [] : [];
  const impactDone = playing && match?.impact?.[team.id];
  const shownOver = innings?.activeOver || innings?.overs.at(-1);
  useEffect(() => { setBowler(''); setDelivery('stock'); }, [currentOver, match?.batting, fixture?.id]);
  useEffect(() => { setIncoming(''); setOutgoing(''); }, [fixture?.id]);
  const act = (action, options = {}) => matchAction({ action, fixture: fixture.id, step: match?.step, ...options });
  const submit = (event, advance) => {
    event.preventDefault();
    matchAction({ action: 'tactic', fixture: fixture.id, step: match.step, style, individual,
      bowler: batting ? null : bowler, delivery: batting ? 'stock' : delivery, line, length, field }, advance);
  };
  const lastResult = fixtures[cursor - 1];
  return <main className="workspace tournament">
    <div className="page-heading"><div className="eyebrow"><span/> {room.year} SEASON · {cursor}/74 MATCHES</div><h1>{champion ? room.teams[champion].name : 'Tournament'}</h1>
      <p>{champion ? 'IPL simulation champion' : 'Your auction squad. A full league season.'}</p></div>
    {champion && <div className="champion"><Trophy size={42}/><strong>{room.teams[champion].name} win the title</strong></div>}
    <div className="filters">{['Match Centre', 'Standings', 'Fixtures', 'Playoffs', 'Season Stats', 'Training', 'My Squad'].map(name =>
      <button key={name} className={section === name ? 'selected' : ''} onClick={() => {
        setSection(name); setScore(null);
        if (name === 'Season Stats') requestStats(setStats);
      }}>{name}</button>)}</div>
    {section === 'Match Centre' && <>
      {fixture && <section className="panel match-centre">
        <div className="eyebrow">{fixture.label} · Match {fixture.id}</div>
        <h2>{fixture.home} <em>vs</em> {fixture.away}</h2>
        <div className="managers">{[fixture.home, fixture.away].map(id => <span key={id}><b>{id}</b> · {room.participants.find(person => person.team === id)?.name || 'AI manager'}</span>)}</div>
        {match && <>
          {match.tossWinner && <p className="toss-line">{match.tossWinner} won the toss{match.tossChoice ? ' and chose to ' + match.tossChoice : ''}.
            {team?.id === match.tossWinner && !match.tossChoice && match.step === 0 && <><button disabled={busy} onClick={() => act('toss', { choice:'bat' })}>Bat first</button><button disabled={busy} onClick={() => act('toss', { choice:'bowl' })}>Bowl first</button></>}
          </p>}
          <div className="match-broadcast">
            <div className="match-score"><div><small>{match.batting === 0 ? '1ST INNINGS' : 'CHASE'}</small><strong>{innings.team} {innings.runs}/{innings.wickets}</strong></div><div><b>{overs(innings.balls)} / 20</b><small>OVERS</small></div>
              {match.batting === 1 && <div><b>{Math.max(0, match.innings[0].runs + 1 - innings.runs)}</b><small>NEEDED FROM {120 - innings.balls}</small></div>}</div>
            <MatchField ball={match.lastDelivery} preset={playing && !batting ? field : undefined} over={currentOver} batting={innings.team} first={room.teams[fixture.home]} second={room.teams[fixture.away]}/>
            <div className="broadcast-strip">
              <MatchPortrait role="Striker" player={striker} figures={battingFigures(striker)} accented/>
              <MatchPortrait role="Non-striker" player={partner} figures={battingFigures(partner)}/>
              <MatchPortrait role={currentBowler ? 'Bowler' : 'Next bowler'} player={displayedBowler}
                figures={bowlingLine ? bowlingLine.wickets + '/' + bowlingLine.runs + ' (' + overs(bowlingLine.balls) + ')' : displayedBowler?.bowling}/>
            </div>
            <div className="over-track"><span>{shownOver ? 'OVER ' + (innings.activeOver ? currentOver + 1 : currentOver) : 'FIRST DELIVERY'}</span><div className="balls">{shownOver?.delivered.map((ball, index) => <b className={ball === 'W' ? 'wicket' : ball === 4 ? 'four' : ball === 6 ? 'six' : ''} key={index}>{ball}</b>)}</div>
              {match.lastDelivery && <small>{label(match.lastDelivery.line)} · {label(match.lastDelivery.length)} · {label(match.lastDelivery.delivery)}</small>}</div>
            {(playing || host) && <div className="field-actionbar"><button type="button" disabled={busy} onClick={event => playing ? submit(event, 'over') : act('over')}>Play over</button>
              <button type="button" className="primary" disabled={busy} onClick={event => playing ? submit(event, 'ball') : act('ball')}>Play ball <ArrowRight size={17}/></button></div>}
          </div>
          {playing && <form className="match-tactics" onSubmit={event => submit(event, 'ball')}><h3><Crosshair size={18}/> {batting ? 'Batting plan' : 'Bowling plan'} · Over {currentOver + 1}</h3>
            <div className="match-options">
              <label>Approach<select aria-label="Tactical approach" value={style} onChange={event => setStyle(event.target.value)}><option value="steady">Conservative</option><option value="balanced">Balanced</option><option value="attack">Aggressive</option></select></label>
              {batting && <label className="fixture-filter"><input type="checkbox" checked={individual} onChange={event => setIndividual(event.target.checked)}/> Apply to {striker?.name || 'the striker'} only</label>}
              {!batting && <><label>Bowler<select aria-label="Bowler" disabled={Boolean(innings.activeOver)} value={bowler} onChange={event => { setBowler(event.target.value); setDelivery('stock'); }}><option value="">{currentBowler?.name ?? 'Automatic'}</option>{eligible.map(player => <option key={player.id} value={player.id}>{player.name} · {player.bowling || label(player.role.toLowerCase())} ({overs(innings.bowling[player.id]?.balls ?? 0)} ov)</option>)}</select></label>
                <label>Delivery<select aria-label="Delivery" value={delivery} onChange={event => setDelivery(event.target.value)}>{deliveryOptions.map(option => <option key={option} value={option}>{label(option)}</option>)}</select></label>
                <label>Line<select aria-label="Line" value={line} onChange={event => setLine(event.target.value)}>{bowlingLines.map(option => <option key={option} value={option}>{label(option)}</option>)}</select></label>
                <label>Length<select aria-label="Length" value={length} onChange={event => setLength(event.target.value)}>{bowlingLengths.map(option => <option key={option} value={option}>{label(option)}</option>)}</select></label>
                <label>Field<select aria-label="Field plan" value={field} onChange={event => setField(event.target.value)}>{fields.map(option => <option key={option} value={option}>{label(option)}</option>)}</select></label></>}
            </div>
            <div className="result-actions"><button type="button" disabled={busy} onClick={event => submit(event, false)}>Set tactics</button></div>
          </form>}
          {playing && (impactDone || impactBench.length > 0) && <details className="impact-panel"><summary>Impact Player</summary>
            {impactDone ? <p>{impactDone.incoming} replaced {impactDone.outgoing}.</p> : <>
              <div className="match-options"><label>Bring on<select aria-label="Impact player to bring on" value={incoming} onChange={event => setIncoming(event.target.value)}><option value="">Select substitute</option>{impactBench.map(player => <option key={player.id} value={player.id}>{player.name} · {player.role}</option>)}</select></label>
              <label>Replace<select aria-label="Player to replace" value={outgoing} onChange={event => setOutgoing(event.target.value)}><option value="">Select player</option>{impactLineup.map(player => <option key={player.id} value={player.id}>{player.name}</option>)}</select></label></div>
              <button disabled={busy || !incoming || !outgoing || Boolean(innings.activeOver)} onClick={() => act('impact',{ incoming,outgoing })}>Make substitution</button>
            </>}
          </details>}
          <Scorecard innings={match.innings}/>
        </>}
        <div className="result-actions">
          {!match && (playing || host) && <button className="primary" disabled={busy} onClick={() => act('open')}><Gavel size={17}/> Start match</button>}
          {host && <button disabled={busy} onClick={() => act('simulate')}>Simulate {match ? 'remaining overs' : 'match'}</button>}
          {host && match && <button disabled={busy} onClick={() => act('innings')}>Simulate innings</button>}
          {host && !match && !playing && <button disabled={busy} onClick={() => act('skip-ai')}>Simulate AI fixtures</button>}
        </div>
      </section>}
      {lastResult && <section className="panel last-result"><h2>Last Result</h2><p>{lastResult.result.winner} won · {lastResult.result.note}</p><button onClick={() => requestScore(lastResult.id, setScore)}>Full scorecard</button></section>}
    </>}
    {section === 'Standings' && <section className="panel"><h2>League Table</h2><div className="table-scroll"><table><thead><tr><th>#</th><th>Team</th><th aria-label="Played" title="Played">P</th><th aria-label="Won" title="Won">W</th><th aria-label="Lost" title="Lost">L</th><th>Pts</th><th aria-label="Net run rate" title="Net run rate">NRR</th></tr></thead><tbody>{table.map((row, i) => <tr key={row.id} className={row.id === team?.id ? 'your-team' : ''}>
      <td>{i + 1}</td><th>{row.id}</th><td>{row.played}</td><td>{row.won}</td><td>{row.lost}</td><td>{row.points}</td><td>{row.nrr.toFixed(3)}</td>
    </tr>)}</tbody></table></div></section>}
    {section === 'Season Stats' && <div className="results-grid">{[['batting','Run Leaders'],['bowling','Wicket Leaders']].map(([type, heading]) => <section className="panel" key={type}><h2>{heading}</h2>
      {stats?.[type]?.length ? <ol className="stat-list">{stats[type].map((player,index) => <li key={player.id}><b>{index + 1}</b><span>{player.name}<small>{player.team}</small></span><strong>{type === 'batting' ? player.runs : player.wickets}</strong><small>{type === 'batting' ? 'SR ' + (100 * player.runs / player.balls).toFixed(1) : 'Econ ' + (6 * player.conceded / player.delivered).toFixed(2)}</small></li>)}</ol> : <p className="muted">Completed matches populate the season stats.</p>}
    </section>)}</div>}
    {section === 'Training' && team && <section className="panel">
      <h2>{team.id} Training</h2><p>Prepare for your franchise’s next fixture. Higher intensity improves the chosen skill and increases fatigue.</p>
      <p className="muted">Current fatigue {tournament.condition?.[team.id] ?? 0}/8{team.training && ' · Planned for match ' + team.training.fixture + ' · ' + label(team.training.focus)}</p>
      <form onSubmit={event => { event.preventDefault(); planTraining({ focus, load }); }}><div className="match-options"><label>Focus<select aria-label="Training focus" value={focus} onChange={event => setFocus(event.target.value)}>{trainingFocus.map(option => <option value={option} key={option}>{label(option)}</option>)}</select></label>
        <label>Intensity<select aria-label="Training intensity" value={load} onChange={event => setLoad(event.target.value)}>{trainingLoad.map(option => <option value={option} key={option}>{label(option)}</option>)}</select></label></div>
        <button className="primary" disabled={busy}>Schedule training</button></form>
    </section>}
    {(section === 'Fixtures' || section === 'Playoffs') && <section className="panel"><h2>{section}</h2>
      {section === 'Fixtures' && <label className="fixture-filter"><input type="checkbox" checked={mine} onChange={event => setMine(event.target.checked)}/> My franchise only</label>}
      {section === 'Playoffs' && cursor < 70 && <p className="muted">The top four advance to Qualifier 1, the Eliminator, Qualifier 2 and the Final.</p>}
      <ul className="fixture-list">{fixtures.filter(item => section === 'Playoffs' ? item.label !== 'League' : !mine || [item.home, item.away].includes(team?.id)).map(item =>
        <li key={item.id}><span><small>{item.label} · {item.id}</small><strong>{item.home} vs {item.away}</strong></span>
          <span>{item.result ? item.result.winner + ' won' : item.id === fixture?.id ? 'Next' : 'Scheduled'}</span>
          {item.result && <button onClick={() => requestScore(item.id, setScore)}>Scorecard</button>}</li>)}</ul>
    </section>}
    {section === 'My Squad' && <section className="panel"><h2>Franchise Manager</h2><p className="muted">Manager · {room.participants.find(person => person.team === team?.id)?.name}</p>{squad}
      {team && <label className="impact-nominate">Preferred Impact Player<select aria-label="Preferred Impact Player" value={team.impact || ''} onChange={event => { if(event.target.value) nominate(event.target.value); }}>
        <option value="">Automatic nominees</option>{team.squad.map(player => <option key={player.id} value={player.id}>{player.name}</option>)}</select></label>}
    </section>}
    {score && <div className="backdrop" onClick={() => setScore(null)}><section className="panel dialog score-dialog" role="dialog" aria-label="Match scorecard" onClick={event => event.stopPropagation()}>
      <h2>{score.home} vs {score.away}</h2><p>{score.result.winner} won · {score.result.note}</p><Scorecard innings={score.result.innings}/><button onClick={() => setScore(null)}>Close scorecard</button>
    </section></div>}
    <div className="result-actions"><button onClick={showAuction}>Auction rankings</button><button onClick={back}>Main menu</button></div>
  </main>;
}
