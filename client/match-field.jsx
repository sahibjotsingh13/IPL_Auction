import React, { useEffect, useId, useRef, useSyncExternalStore } from 'react';

const boundaryPositions = [[240,37],[348,59],[409,134],[368,213],[240,232],[112,213],[71,134],[116,66]];
const ring = [[233,80],[301,93],[330,132],[302,164],[233,184],[172,164],[141,132],[164,96],[231,156]];
const outer = [[248,54],[333,72],[387,127],[344,184],[213,206],[155,151],[103,118],[155,78],[229,154]];
const balanced = [[234,75],[326,81],[353,129],[340,193],[225,201],[157,154],[128,126],[150,88],[230,154]];
const fielders = { ring, balanced, boundary: outer };
const words = { W:'Wicket', Wd:'Wide', Nb:'No-ball', 0:'Dot ball', 1:'Single', 2:'Two runs', 3:'Three runs', 4:'Four', 6:'Six' };
const motionQuery = '(prefers-reduced-motion: reduce)';
function subscribeMotion(update) {
  const setting = matchMedia(motionQuery);
  setting.addEventListener('change', update);
  return () => setting.removeEventListener('change', update);
}
const reducedMotion = () => matchMedia(motionQuery).matches;

function BallPath({ ball, end, chase }) {
  const reduce = useSyncExternalStore(subscribeMotion, reducedMotion);
  const graphic = useRef(null);
  useEffect(() => {
    if (reduce) return;
    for (const animation of graphic.current.querySelectorAll('[data-delay]')) {
      animation.beginElementAt?.(Number(animation.dataset.delay));
    }
  }, [reduce, ball.sequence]);
  const six = ball.result === 6;
  const four = ball.result === 4;
  const shotColor = six ? '#ffcf40' : four ? '#58baff' : '#6ce0a1';
  const swing = ball.line === 'outside-off' ? 10 : ball.line === 'outside-leg' ? -10 : 0;
  const bounce = ball.length === 'short' ? 140 : ball.length === 'full' ? 114 : 126;
  const deliveryRoute = 'M240 172 Q' + (248 + swing) + ' 146 ' + (240 + swing) + ' ' + bounce + ' Q' +
    (239 + swing) + ' 117 240 109';
  const shotRoute = end && (six ? 'M240 109 Q' + (240 + end[0]) / 2 + ' ' + (Math.min(end[1], 94) - 77) + ' ' + end.join(' ') :
    'M240 109 Q' + (240 + end[0]) / 2 + ' ' + (109 + (end[1] - 109) * .58) + ' ' + end.join(' '));
  const shadowRoute = end && 'M240 109 L' + end.join(' ');
  return <g ref={graphic} data-ball-trajectory={six ? 'six' : four ? 'four' : 'delivery'} aria-hidden="true">
    <path d={deliveryRoute} fill="none" stroke="#ff566b" strokeOpacity=".86" strokeWidth="2.3" strokeDasharray="3 3"/>
    {!reduce && <g className="delivery-motion">
      <g transform="translate(239 205)" strokeLinecap="round">
        <animateTransform attributeName="transform" type="translate" values="239 205;240 170;244 160;246 162" keyTimes="0;.55;.85;1"
          dur=".76s" data-delay="0" begin="indefinite" fill="freeze"/>
        <ellipse cy="3" rx="5" ry="2" fill="#071827" opacity=".5"/>
        <circle cy="-9" r="2.15" fill="#d9edfa"/>
        <path d="M0 -6v5m0-1-4 5m4-5 4 4m-4-9-4 3" fill="none" stroke="#d9edfa" strokeWidth="1.9"/>
        <path d="M0 -6l5 3" fill="none" stroke="#d9edfa" strokeWidth="1.7">
          <animateTransform attributeName="transform" type="rotate" values="52 0 -6;-103 0 -6;0 0 -6"
            dur=".36s" data-delay=".25" begin="indefinite" fill="freeze"/>
        </path>
      </g>
      <g transform="translate(244 106)" strokeLinecap="round">
        <path d="M0-4v7m0-2-3 4m3-4 4 4" stroke="#f4d182" strokeWidth="1.9"/>
        <circle cy="-7" r="2.2" fill="#ffd786" />
        <path d="M-1-1 7 4" stroke="#e2b785" strokeWidth="2.5">
          <animateTransform attributeName="transform" type="rotate" values="-52 -1 -1;119 -1 -1;105 -1 -1"
            dur=".35s" data-delay=".73" begin="indefinite" fill="freeze"/>
        </path>
      </g>
      <circle r="4.3" fill="#ff526b" stroke="#fff1e3" strokeWidth=".72" opacity="0">
        <animate attributeName="opacity" values="0;1;1;0" keyTimes="0;.05;.92;1" dur=".43s" data-delay=".42" begin="indefinite" fill="freeze"/>
        <animateMotion path={deliveryRoute} dur=".43s" data-delay=".42" begin="indefinite" fill="freeze"/>
      </circle>
      <circle cx={240 + swing} cy={bounce} r="1" fill="none" stroke="#ffac95" opacity="0">
        <animate attributeName="r" from="1" to="6" dur=".24s" data-delay=".65" begin="indefinite"/>
        <animate attributeName="opacity" values="0;.72;0" dur=".24s" data-delay=".65" begin="indefinite" fill="freeze"/>
      </circle>
      {ball.result === 'W' && <g transform="translate(240 103)" stroke="#ffd0ae" strokeWidth="1.4">
        {[-1,1].map(sign => <path key={sign} d={'M0 0l' + sign * 5 + ' 0'} opacity="0">
          <animate attributeName="opacity" values="0;1;0" dur=".46s" data-delay=".85" begin="indefinite" fill="freeze"/>
          <animateTransform attributeName="transform" type="rotate" from="0" to={sign * 245} dur=".46s" data-delay=".85" begin="indefinite"/>
          <animateMotion path={'M0 0q' + sign * 9 + ' -22 ' + sign * 20 + ' -9'} dur=".46s" data-delay=".85" begin="indefinite"/>
        </path>)}
      </g>}
    </g>}
    {end && <g>
      {six && <path d={shadowRoute} fill="none" stroke="#07161b" strokeOpacity=".52" strokeWidth="3" strokeDasharray="3 3"/>}
      <path d={shotRoute} fill="none" stroke={shotColor} strokeWidth={six || four ? 2.8 : 1.8} strokeDasharray={six ? '5 4' : undefined}
        opacity={reduce ? .92 : 0}>
        {!reduce && <animate attributeName="opacity" from="0" to=".94" dur=".14s" data-delay=".84" begin="indefinite" fill="freeze"/>}
      </path>
      {!reduce && chase && !six && <g><ellipse rx="5.5" ry="2.8" cy="2" fill="#071923" opacity=".64"/><circle r="4.2" fill="#b4eaff" stroke="#243e59" strokeWidth="1.2"/>
        <animateMotion path={'M' + chase.join(' ') + ' Q' + (chase[0] + end[0]) / 2 + ' ' + (chase[1] - 8) + ' ' + end.join(' ')}
          dur={four ? '1s' : '.65s'} data-delay=".91" begin="indefinite" fill="freeze"/>
      </g>}
      {!reduce && six && <ellipse rx="7" ry="3" fill="#08171a" opacity="0">
        <animate attributeName="opacity" values="0;.52;.28;0" dur="1.02s" data-delay=".85" begin="indefinite" fill="freeze"/>
        <animateMotion path={shadowRoute} dur="1.02s" data-delay=".85" begin="indefinite" fill="freeze"/>
      </ellipse>}
      {reduce ? <circle cx={end[0]} cy={end[1]} r="4" fill={shotColor}/> : <circle r={six ? 5 : 4.4} fill={shotColor} stroke="#fff2d6" strokeWidth=".7" opacity="0">
        <animate attributeName="opacity" values="0;1;1;.55" dur={six ? '1.02s' : '.80s'} data-delay=".85" begin="indefinite" fill="freeze"/>
        <animateMotion path={shotRoute} dur={six ? '1.02s' : '.80s'} data-delay=".85" begin="indefinite" fill="freeze"/>
      </circle>}
      {!reduce && (four || six) && <circle cx={end[0]} cy={end[1]} r="2" fill="none" stroke={shotColor} strokeWidth="2" opacity="0">
        <animate attributeName="r" from="2" to="17" dur=".35s" data-delay={six ? '1.87' : '1.65'} begin="indefinite" fill="freeze"/>
        <animate attributeName="opacity" values="0;.85;0" dur=".35s" data-delay={six ? '1.87' : '1.65'} begin="indefinite" fill="freeze"/>
      </circle>}
    </g>}
  </g>;
}

export function MatchField({ ball, preset, over, first, second, batting }) {
  const prefix = useId().replaceAll(':','');
  const chosen = preset || ball?.field || 'balanced';
  const lineup = fielders[chosen] || balanced;
  const spots = over < 6 ? lineup.map(([x,y], index) => index === 1 || index === 4 ? [x,y] : ring[index]) : lineup;
  const hit = ball && [1,2,3,4,6].includes(ball.result) ? boundaryPositions[ball.direction] : null;
  const carry = ball?.result === 6 ? 1 : ball?.result === 4 ? .92 : ball?.result === 2 ? .65 : .47;
  const end = hit && [239+(hit[0]-239)*carry, 121+(hit[1]-121)*carry];
  const chase = end && spots.reduce((best, spot) =>
    Math.hypot(spot[0] - end[0], spot[1] - end[1]) < Math.hypot(best[0] - end[0], best[1] - end[1]) ? spot : best);
  return <div className="field-screen">
    <div className="field-pair">{[first,second].map(team => <span key={team.id} className={batting === team.id ? 'batting' : ''} style={{ '--franchise': team.color }}><i/>{team.id}</span>)}</div>
    <svg viewBox="0 0 480 265" aria-label={'Cricket field with ' + chosen + ' placement'} role="img">
      <defs>
        <linearGradient id={prefix+'grass'} x2=".8" y2="1"><stop stopColor="#236850"/><stop offset="1" stopColor="#0d3734"/></linearGradient>
        <linearGradient id={prefix+'pitch'} x2="1" y2="1"><stop stopColor="#d1b78a"/><stop offset="1" stopColor="#907656"/></linearGradient>
        <pattern id={prefix+'stripe'} patternUnits="userSpaceOnUse" width="46" height="240" patternTransform="rotate(18)"><rect width="23" height="240" fill="#d0ffae" opacity=".08"/></pattern>
      </defs>
      <ellipse cx="240" cy="133" rx="221" ry="117" fill="#050f15" stroke="#536477" strokeWidth="2"/>
      <ellipse cx="240" cy="130" rx="207" ry="108" fill={'url(#'+prefix+'grass)'}/>
      <ellipse cx="240" cy="130" rx="207" ry="108" fill={'url(#'+prefix+'stripe)'}/>
      <ellipse cx="240" cy="130" rx="198" ry="100" fill="none" stroke="#ecc675" strokeOpacity=".73" strokeWidth="1.8"/>
      <ellipse cx="240" cy="130" rx="111" ry="62" fill="none" stroke="#cedcc2" strokeOpacity=".43" strokeDasharray="3 5"/>
      <path d="M191 130h98m-49-53v106" stroke="#94b6a2" strokeOpacity=".14" strokeDasharray="2 5"/>
      <rect x="223" y="88" width="34" height="83" rx="2" fill={'url(#'+prefix+'pitch)'}/>
      <path d="M219 101h42m-42 57h42m-36-65v15m30-15v15m-30 41v16m30-16v16" stroke="#f4f0da" strokeWidth="1.35"/>
      <circle cx="240" cy="109" r="5.4" fill="#efc569" stroke="#fff6d8"/>
      <circle cx="240" cy="149" r="4.8" fill="#efc569" stroke="#fff6d8"/>
      <circle cx="240" cy="172" r="4.5" fill="#e4f0ff" stroke="#385979"/>
      {spots.map(([x,y], index) => <g className="field-marker" key={index}><circle cx={x} cy={y} r="7" fill="#8bd8f1" opacity=".23"/><circle cx={x} cy={y} r="3.8" fill="#b0eaff" stroke="#193743" strokeWidth="1"/></g>)}
      {ball && <BallPath ball={ball} end={end} chase={chase} key={ball.sequence}/>}
    </svg>
    <div className={'field-callout ' + (ball?.result === 6 ? 'six' : ball?.result === 4 ? 'four' : ball?.result === 'W' ? 'wicket' : '')}>{ball ? <><b>{words[ball.result]}</b><span>{ball.bowler} to {ball.batter}</span></> : <><b>{over < 6 ? 'Powerplay' : over < 15 ? 'Middle overs' : 'Death overs'}</b><span>Field · {chosen}</span></>}</div>
    <div className="field-legend"><span>Delivery</span><span>Four</span><span>Six</span></div>
  </div>;
}
