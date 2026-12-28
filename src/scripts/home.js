import { $, $$, appear, swipe, watch } from './ui.js';
import { I } from '../data/icons.js';
import { slides } from '../data/tours.js';
import { gallery } from './gallery.js';
import { chooseRoute } from './planner.js';

const features = $$('.feature');
const albums = features.map(el => JSON.parse(el.dataset.album));
let active = 0;
function feature(n) {
  active = (n + slides.length) % slides.length;
  const f = slides[active];
  const album = albums[active];
  $$('.frame').forEach((el, i) => {
    const template = $('template', el);
    if (i === active && template) template.replaceWith(template.content);
    el.classList.toggle('active', i === active);
  });
  features.forEach((el, i) => (el.hidden = i !== active));
  $('.place span').textContent = f.note;
  $('.place').setAttribute('aria-label', f.note + ' – Bilder der Tour ansehen');
  appear($('.place span'));
  $('.counter strong').textContent = String(active + 1).padStart(2, '0');
  $('.counter b').style.transform = 'translateX(' + active * 100 + '%)';
  const count = album.length + (album.length === 1 ? ' Foto' : ' Fotos');
  $('.film-count').textContent = count;
  $('.film').setAttribute('aria-label', count + ' – Bildergalerie öffnen');
  $('.film-stack').replaceChildren(
    ...album.slice(1, 4).map(({thumb}) => {
      const img = new Image(53, 39);
      img.alt = '';
      img.src = thumb;
      return img;
    }),
  );
  $('#start').dataset.feature = f.id;
  const credit = $('#feature-credit');
  credit.textContent = f.credit || album[0].caption;
  credit.hidden = !credit.textContent;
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
    albums[active],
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
