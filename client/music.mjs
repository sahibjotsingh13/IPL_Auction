export function shuffleClips(clips, previous, random = Math.random) {
  const shuffled = [...clips];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  if (shuffled.length > 1 && shuffled[0] === previous) {
    const j = 1 + Math.floor(random() * (shuffled.length - 1));
    [shuffled[0], shuffled[j]] = [shuffled[j], shuffled[0]];
  }
  return shuffled;
}

export function soundtrack(audio, clips, reportError) {
  let pending = [];
  let previous;
  let enabled = false;
  audio.volume = .44;

  async function advance() {
    if (!pending.length) pending = shuffleClips(clips, previous);
    previous = pending.shift();
    audio.src = previous;
    await audio.play();
  }
  const onEnded = () => {
    if (enabled) advance().catch(reportError);
  };
  audio.addEventListener('ended', onEnded);
  return {
    async start() {
      enabled = true;
      try {
        if (previous && !audio.ended && !audio.error) await audio.play();
        else await advance();
      } catch (error) {
        enabled = false;
        throw error;
      }
    },
    pause() {
      enabled = false;
      audio.pause();
    },
    dispose() {
      enabled = false;
      audio.removeEventListener('ended', onEnded);
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
    },
  };
}
