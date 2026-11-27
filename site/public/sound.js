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
