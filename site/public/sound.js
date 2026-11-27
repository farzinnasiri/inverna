const player = document.querySelector('audio');
const button = document.querySelector('.sound');
const label = button.querySelector('.sound-label');
const icon = button.querySelector('.sound-icon');

function updateControl() {
  const playing = !player.paused && !player.ended;
  button.classList.toggle('playing', playing);
  label.textContent = playing ? 'Pause Waves' : 'Listen to Waves';
  icon.textContent = playing ? 'Ⅱ' : '▶';
}

button.hidden = false;
button.addEventListener('click', async () => {
  if (!player.paused) {
    player.pause();
    return;
  }
  try {
    await player.play();
  } catch {
    label.textContent = 'Retry Waves';
  }
});
for (const event of ['play', 'pause', 'ended']) player.addEventListener(event, updateControl);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) player.pause();
});

const screens = {
  sounds: 'The Sounds tab with the Starfield sound orb and preset controls',
  settle: 'Settle paused with its board and glass game controls',
  settings: 'Inverna Settings on iPhone',
};
for (const choice of document.querySelectorAll('[data-view]')) {
  choice.onclick = () => {
    const key = choice.dataset.view;
    const screen = document.querySelector('#screen');
    screen.src = '/' + key + '.webp';
    screen.alt = screens[key];
    for (const item of document.querySelectorAll('[data-view]')) {
      item.setAttribute('aria-pressed', String(item === choice));
    }
  };
}

const island = document.querySelector('#island');
const breathLabel = document.querySelector('#breath-label');
const chord = document.querySelector('#chord');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let holdTimer, resetTimer, startY, holding = false;
function beginBreath() {
  if (holding) return;
  holding = true;
  clearTimeout(resetTimer);
  island.parentElement.classList.remove('exhaling');
  breathLabel.textContent = 'Breathe in';
  let count = 0;
  holdTimer = setInterval(() => {
    count++;
    breathLabel.textContent = count >= 4 ? 'Let go' : 'Hold · ' + count;
    if (count >= 4) clearInterval(holdTimer);
  }, 1000);
}
function finishBreath(playChord) {
  if (!holding) return;
  holding = false;
  clearInterval(holdTimer);
  island.style.transform = '';
  breathLabel.textContent = playChord ? 'Breathe out' : 'Pull down to breathe';
  if (playChord) {
    island.parentElement.classList.add('exhaling');
    chord.currentTime = 0;
    chord.play().catch(() => {});
  }
  resetTimer = setTimeout(() => { breathLabel.textContent = 'Pull down to breathe'; }, 2600);
}
island.onpointerdown = e => { startY = e.clientY; island.setPointerCapture(e.pointerId); beginBreath(); };
island.onpointermove = e => {
  if (holding && !reduced.matches) island.style.transform = 'translateY(' + Math.min(36, Math.max(0, e.clientY-startY)*.45) + 'px)';
};
island.onpointerup = () => finishBreath(true);
island.onpointercancel = island.onblur = () => finishBreath(false);
island.onkeydown = e => { if ([' ', 'Enter'].includes(e.key)) { e.preventDefault(); beginBreath(); } };
island.onkeyup = e => { if ([' ', 'Enter'].includes(e.key)) finishBreath(true); };

for (const band of document.querySelectorAll('[data-band]')) {
  band.onclick = () => {
    for (const wave of document.querySelectorAll('[data-wave]')) {
      wave.setAttribute('opacity', wave.dataset.wave === band.dataset.band ? '1' : '0');
    }
    for (const option of document.querySelectorAll('[data-band]')) {
      option.setAttribute('aria-pressed', String(option === band));
    }
    document.querySelector('#hz').textContent = band.dataset.range + ' Hz';
  };
}
