import { drawStars } from '/js/stars.js?v=67';

const form = document.querySelector('form');
const input = form.querySelector('input');
const status = document.querySelector('[role=status]');
const links = [...document.querySelectorAll('nav a')];
const topics = links.map(link => {
  const section = document.querySelector(link.hash);
  const items = [...section.querySelectorAll('details')].map(item => ({
    item,
    text: [link.textContent, item.querySelector('summary').textContent,
      item.querySelector('.answer div').textContent, item.dataset.keywords].join(' ').toLowerCase(),
  }));
  return { link, section, items };
});

function filter() {
  const query = input.value.toLowerCase().trim();
  const words = query.split(/\s+/);
  let count = 0;
  for (const { link, section, items } of topics) {
    for (const { item, text } of items) {
      item.hidden = !words.every(word => text.includes(word));
      if (!item.hidden) count++;
    }
    link.hidden = section.hidden = items.every(({ item }) => item.hidden);
  }
  status.textContent = !query ? '' : count ? count + (count === 1 ? ' answer' : ' answers')
    : 'No matches. Try a shorter search or email me below.';
}

function followLink() {
  const target = document.getElementById(location.hash.slice(1));
  if (target?.matches('details')) {
    input.value = '';
    filter();
    target.open = true;
    target.scrollIntoView();
  }
  for (const { link, section } of topics) {
    if (section.contains(target)) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  }
}

form.hidden = false;
form.addEventListener('submit', event => event.preventDefault());
input.addEventListener('input', filter);
window.addEventListener('hashchange', followLink);
followLink();
drawStars(document.querySelector('.stardust'));
