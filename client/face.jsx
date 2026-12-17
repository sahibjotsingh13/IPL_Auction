import React, { useState } from 'react';
import portraits from '../public/portraits.json';

const likenesses = {
  'Ruturaj Gaikwad': '/faces/illustrated/ruturaj-gaikwad.webp',
  'Sarfaraz Khan': '/faces/illustrated/sarfaraz-khan.webp',
};

function illustratedPortrait(name) {
  if (likenesses[name]) return likenesses[name];
  const index = [...name].reduce((hash, character) => (Math.imul(hash, 31) + character.codePointAt(0)) >>> 0, 17) % 12;
  return '/faces/illustrated/player-' + String(index + 1).padStart(2, '0') + '.webp';
}

export function Face({ name, className = 'face-thumb' }) {
  const [failed, setFailed] = useState(null);
  const photo = portraits[name];
  const illustration = illustratedPortrait(name);
  const real = photo && failed !== photo.src && failed !== illustration;
  const src = real ? photo.src : failed === illustration ? '/player.svg' : illustration;
  return <span className={'face-card ' + className + (real ? ' original-face' : ' illustrated-face')}>
    <img src={src} alt={real ? name : name + ' (illustrated avatar)'} loading={className === 'face-thumb' ? 'lazy' : 'eager'}
      onError={() => setFailed(src)} />
    {!real && <small className="ai-face-label">AI</small>}
  </span>;
}
