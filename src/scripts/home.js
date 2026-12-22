import { $, $$, appear, swipe, watch } from './ui.js';
import { I } from '../data/icons.js';
import { picture, collections, slides } from '../data/tours.js';
import { gallery } from './gallery.js';
import { getIndex, lookup, bookmark, visual, refresh } from './search.js';
import { chooseRoute } from './planner.js';

let active = 0;
function feature(n) {
  active = (n + slides.length) % slides.length;
  const f = slides[active];
  $$('.frame').forEach((el, i) => el.classList.toggle('active', i === active));
  $$('.feature').forEach((el, i) => (el.hidden = i !== active));
  $('.place span').textContent = f.note;
  $('.place').setAttribute('aria-label', f.note + ' – Bilder der Tour ansehen');
  appear($('.place span'));
  $('.counter strong').textContent = '0' + (active + 1);
  $('.counter b').style.transform = 'translateX(' + active * 100 + '%)';
  $('.film-stack').replaceChildren(
    ...collections[f.id].slice(1, 4).map(([k]) => {
      const img = new Image(53, 39);
      img.alt = '';
      img.src = picture(k);
      return img;
    }),
  );
  $('#start').dataset.feature = f.id;
}
$('#prev').onclick = () => feature(active - 1);
$('#next').onclick = () => feature(active + 1);
swipe($('.hero'), (d) => feature(active + d));
$('.hero').addEventListener('keydown', (e) => {
  if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
  const b = $(e.key === 'ArrowLeft' ? '#prev' : '#next');
  b.focus({ preventScroll: true });
  b.click();
});
$('.place').onclick = $('.film').onclick = () => {
  const f = slides[active];
  gallery(
    f.title + ' ' + (f.prefix ? f.prefix + ' ' : '') + f.word,
    collections[f.id].map(([key, alt]) => ({
      src: picture(key),
      alt,
      caption: alt + (f.id === 'pitz' ? ' · Foto vom Tourismusverband Pitztal' : ''),
    })),
  );
};

function tabs(selector, onChange) {
  const buttons = $$(selector + ' button');
  buttons.forEach(
    (b) =>
      (b.onclick = () => {
        buttons.forEach((el) => el.setAttribute('aria-pressed', String(el === b)));
        onChange(b.textContent.trim());
      }),
  );
}
let expanded = false,
  sport = 'Alle';
const routes = $$('.tour'),
  expand = $('#all-routes');
function renderTours() {
  const relevant = routes.filter((el) => sport === 'Alle' || el.dataset.sport === sport);
  const visible = relevant.slice(0, expanded ? relevant.length : 3);
  routes.forEach((el) => (el.hidden = !visible.includes(el)));
  expand.hidden = relevant.length <= 3;
  expand.setAttribute('aria-expanded', String(expanded));
  expand.innerHTML = expanded
    ? 'Weniger anzeigen ' + I('up')
    : 'Alle ' + relevant.length + ' Strecken ' + I('down');
  watch($('#routes'));
}
tabs('#sports', (s) => {
  sport = s;
  expanded = false;
  renderTours();
});
expand.onclick = () => {
  expanded = !expanded;
  renderTours();
  if (!expanded) $('#touren').scrollIntoView();
  else if (innerWidth < 701) routes.filter((route) => !route.hidden)[3]?.scrollIntoView({ block: 'center' });
};
for (const a of $$('[data-plan]')) a.addEventListener('click', () => chooseRoute(a.dataset.plan));
$('#go-gpx').onclick = () => $('#gpx').click();

const template = $('#posts .post').cloneNode(true);
function card(s, i) {
  const post = template.cloneNode(true);
  post.style.setProperty('--delay', (i % 3) * 65 + 'ms');
  post.classList.remove('in');
  $('a', post).href = s.url;
  const image = $('.picture', post);
  image.replaceChildren(visual(s));
  if (s.id === 'pitz')
    image.insertAdjacentHTML('beforeend', '<small class="credit">Foto · Tourismusverband Pitztal</small>');
  $('.post-meta', post).replaceChildren(
    s.cat,
    Object.assign(document.createElement('span'), { textContent: '·' }),
    s.date,
  );
  $('h3', post).textContent = s.title;
  $('.desc', post).textContent = s.desc;
  $('[data-save]', post).replaceWith(bookmark(s));
  return post;
}
let topic = 'Alle',
  limit = 6,
  total = Number.parseInt($('#hits').textContent, 10);
const posts = $('#posts'),
  query = $('#query'),
  more = $('#more');
async function renderPosts(focus = false) {
  let index;
  try {
    index = await getIndex();
  } catch {
    $('#hits').textContent = 'Suche nicht verfügbar. Bitte öffne das Archiv.';
    return;
  }
  const visible = lookup(index, query.value, topic);
  total = visible.length;
  $('#hits').textContent = total + (total === 1 ? ' Beitrag' : ' Beiträge');
  if (focus) posts.append(...visible.slice(limit - 6, limit).map(card));
  else posts.replaceChildren(...visible.slice(0, limit).map(card));
  if (!total) {
    const elsewhere = topic !== 'Alle' && query.value.trim() ? lookup(index, query.value).length : 0;
    const message = document.createElement('div');
    message.className = 'empty';
    const reset = document.createElement('button');
    reset.id = 'reset';
    reset.className = 'inline';
    if (elsewhere) {
      message.textContent = 'Keine Treffer im Thema „' + topic + '“. ';
      reset.textContent = elsewhere === 1 ? '1 Treffer in allen Themen anzeigen' : elsewhere + ' Treffer in allen Themen anzeigen';
      $('#hits').textContent = '0 in ' + topic + ' · ' + elsewhere + ' insgesamt';
    } else {
      message.textContent = 'Kein Beitrag gefunden. ';
      reset.textContent = 'Alle anzeigen';
    }
    reset.onclick = () => {
      if (!elsewhere) query.value = '';
      $('#topics button').click();
      query.focus({ preventScroll: true });
    };
    message.append(reset);
    posts.append(message);
  }
  more.hidden = total <= 6;
  more.innerHTML = total > limit ? 'Mehr Beiträge ' + I('plus') : 'Weniger anzeigen ' + I('up');
  refresh();
  if (focus) posts.children[limit - 6]?.querySelector('a').focus({ preventScroll: true });
}
tabs('#topics', (s) => {
  topic = s;
  limit = 6;
  renderPosts();
});
more.onclick = () => {
  if (total <= limit) {
    limit = 6;
    renderPosts();
    $('#blog').scrollIntoView();
  } else {
    limit += 6;
    renderPosts(true);
  }
};
query.oninput = () => {
  limit = 6;
  renderPosts();
};
if (query.value) renderPosts();
