import { $, $$, watch, motion } from './ui.js';
import { I } from '../data/icons.js';
import { tourBy } from '../data/tours.js';
import { bookmark, visual, lookup, getIndex } from './search.js';
import './gallery.js';

const panel = $('#panel'),
  content = $('#panel-content'),
  home = $('#home');
const storage = 'mk-tourenjournal-favoriten-v1';
let saved = new Set(),
  persist = true,
  mode = '',
  timer;
try {
  const values = JSON.parse(localStorage.getItem(storage) || '[]');
  saved = new Set(values.filter((id) => typeof id === 'string' && /^[a-z0-9-]+$/.test(id)));
} catch {
  persist = false;
}
function sync() {
  $$('[data-save]').forEach((el) => {
    const on = saved.has(el.dataset.save);
    el.setAttribute('aria-pressed', String(on));
    el.title = on ? 'Aus Merkliste entfernen' : 'Auf die Merkliste';
  });
  const count = $('.bookmark-list b');
  count.textContent = saved.size;
  count.hidden = !saved.size;
  $('.bookmark-list').setAttribute('aria-label', 'Merkliste, ' + saved.size + ' gespeichert');
}
function notify(text) {
  clearTimeout(timer);
  $('#toast').textContent = text;
  $('#toast').classList.add('visible');
  timer = setTimeout(() => $('#toast').classList.remove('visible'), 2400);
}
function row(item) {
  const tour = tourBy(item.id);
  const el = document.createElement('div');
  el.className = 'result';
  el.innerHTML = '<a><div><small></small><strong></strong></div></a>';
  const link = $('a', el);
  link.href = item.url;
  link.prepend(visual(item));
  $('small', el).textContent = [item.cat, item.date, tour && tour.km.toLocaleString('de-AT') + ' km'].filter(Boolean).join(' · ');
  $('strong', el).textContent = item.title;
  el.append(bookmark(item));
  return el;
}
function savedList(index) {
  const items = [...saved]
    .reverse()
    .map((id) => index.find((s) => s.id === id))
    .filter(Boolean);
  if (!items.length) {
    content.innerHTML =
      '<p>Noch nichts gemerkt. Mit dem Lesezeichen an einem Beitrag oder einer Tour findest du deine Favoriten hier wieder.</p><a class="btn primary" href="/#touren">Touren entdecken ' +
      I('right') +
      '</a>';
    return;
  }
  content.innerHTML = persist
    ? '<p>In diesem Browser gespeichert.</p>'
    : '<p>Nur für diese Sitzung gespeichert.</p>';
  items.forEach((item) => {
    content.append(row(item));
    const tour = tourBy(item.id);
    if (tour) {
      const a = document.createElement('a');
      a.className = 'inline';
      a.href = '/tourenrechner/?tour=' + tour.id + '#rechner';
      a.innerHTML = I('clock') + ' Zeit für ' + tour.km.toLocaleString('de-AT') + ' km berechnen ' + I('right');
      content.append(a);
    }
  });
  sync();
}
async function toggle(id) {
  if (saved.has(id)) saved.delete(id);
  else saved.add(id);
  try {
    if (saved.size) localStorage.setItem(storage, JSON.stringify([...saved]));
    else localStorage.removeItem(storage);
  } catch {
    persist = false;
  }
  sync();
  if (panel.open && mode === 'saved') {
    const idx = $$('[data-save]', panel).findIndex((b) => b.dataset.save === id);
    const index = await getIndex();
    if (mode !== 'saved') return;
    savedList(index);
    const left = $$('[data-save]', panel);
    (left[Math.min(idx, left.length - 1)] || $('[data-close]', panel)).focus();
  } else
    notify(
      (saved.has(id) ? 'Auf der Merkliste' : 'Von der Merkliste entfernt') +
        (persist ? '' : ' · nur für diese Sitzung'),
    );
}
function menu() {
  const links = [
    ...$$('.site-nav a').map((a) => [a.getAttribute('href'), a.textContent]),
    ['/sponsoren/', 'Sponsoren'],
    ['/webdesign/', 'Webdesign'],
    ['/kontakt/', 'Kontakt'],
  ];
  content.replaceChildren(
    ...links.map(([href, label], i) => {
      const a = document.createElement('a');
      a.className = 'mobile-link';
      a.href = href;
      a.style.setProperty('--delay', i * 40 + 'ms');
      a.textContent = label;
      a.insertAdjacentHTML('beforeend', I('right'));
      return a;
    }),
  );
}
function search(index) {
  const input = $('#searchbar'),
    results = $('#found');
  input.oninput = () => {
    const query = input.value.trim();
    const matches = lookup(index, query);
    results.innerHTML = '<p class="eyebrow" role="status"></p>';
    $('p', results).textContent = matches.length + (matches.length === 1 ? ' Beitrag' : ' Beiträge');
    if (!query || /gpx|rechner|tempo|strecke|zeit/i.test(query))
      results.insertAdjacentHTML(
        'afterbegin',
        '<a class="inline" href="/tourenrechner/">' + I('route') + 'Zum Tourenrechner</a>',
      );
    if (!matches.length) results.append('Probier einen Ort wie Reutte oder ein Thema wie Langlauf.');
    let start = 0;
    function next() {
      const items = matches.slice(start, start + 12);
      results.append(...items.map(row));
      start += items.length;
      if (start < matches.length) {
        const more = document.createElement('button');
        more.className = 'more';
        more.textContent = 'Mehr Treffer';
        more.onclick = () => {
          const last = more.previousElementSibling;
          more.remove();
          next();
          last.nextElementSibling.querySelector('a').focus();
        };
        results.append(more);
      }
      sync();
    }
    next();
  };
  input.oninput();
}
async function openPanel(type) {
  mode = type;
  $('#panel-title').textContent = { menu: 'Menü', search: 'Suche', saved: 'Merkliste' }[mode];
  content.innerHTML = '<p>Journal wird geladen …</p>';
  if (type === 'menu') menu();
  if (type === 'search')
    content.innerHTML =
      '<label class="field">' +
      I('search') +
      '<input type="search" aria-label="Alle Beiträge und Touren durchsuchen" id="searchbar" placeholder="Ort, Sportart oder Beitrag …"></label><div id="found">Suche wird geladen …</div>';
  panel.showModal();
  panel.scrollTop = 0;
  if (type === 'menu') return;
  $('#searchbar')?.focus();
  try {
    const index = await getIndex();
    if (type !== mode || !panel.open) return;
    if (type === 'search') search(index);
    else savedList(index);
  } catch {
    content.innerHTML =
      '<p>Das Journal konnte nicht geladen werden.</p><a href="/journal/" class="inline">Zum Journal</a>';
  }
}
$$('dialog').forEach((d) => {
  $('[data-close]', d).onclick = () => d.close();
  d.addEventListener('click', (e) => {
    if (e.target !== d) return;
    const r = d.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.close();
  });
});
document.addEventListener('keydown', (e) => {
  if (
    e.key === '/' &&
    !e.metaKey &&
    !e.ctrlKey &&
    !e.altKey &&
    !e.target.closest('input,textarea,select') &&
    !$('dialog[open]')
  ) {
    e.preventDefault();
    openPanel('search');
  }
});
document.addEventListener('click', (e) => {
  const action = e.target.closest('button,a');
  if (!action) return;
  if (action.dataset.open) openPanel(action.dataset.open);
  if (action.dataset.save) toggle(action.dataset.save);
  if (panel.open && action.matches('a')) panel.close();
});
let frame = 0;
const sections = $$('#home>section'),
  nav = $$('.site-nav a'),
  article = $('.blog-article');
const anchors = $$('.article-toc a');
function track() {
  frame = 0;
  $('#head').classList.toggle('solid', !home || scrollY > 35);
  const marker = $('#head').offsetHeight + Math.min(135, innerHeight * 0.19);
  const current = home
    ? sections.filter((s) => s.getBoundingClientRect().top <= marker).at(-1)?.id || 'start'
    : location.pathname === '/tourenrechner/' ? 'rechner'
    : location.pathname.startsWith('/about/')
      ? 'ueber-mich'
      : article?.querySelector('.article-byline') || $('[data-archive]')
        ? 'blog'
        : '';
  const destination = current === 'blog' ? '/journal/' : current === 'rechner' ? '/tourenrechner/'
    : '/#' + (current === 'sponsoren' ? 'ueber-mich' : current);
  for (const a of nav) {
    if (a.getAttribute('href') === destination)
      a.setAttribute('aria-current', 'location');
    else a.removeAttribute('aria-current');
  }
  if (article) {
    const end = $('.article-end', article).getBoundingClientRect().bottom + scrollY;
    $('#progress').style.transform =
      'scaleX(' + Math.min(1, Math.max(0, scrollY / Math.max(1, end - innerHeight * 0.82))) + ')';
    const active =
      anchors
        .filter((a) => document.getElementById(a.hash.slice(1))?.getBoundingClientRect().top <= marker)
        .at(-1) || anchors[0];
    anchors.forEach((a) => {
      if (a === active) a.setAttribute('aria-current', 'location');
      else a.removeAttribute('aria-current');
    });
  }
  if (home)
    $('.backdrop').style.transform =
      motion.matches && scrollY < innerHeight * 1.5
        ? 'translateY(' + Math.max(0, scrollY * 0.13) + 'px)'
        : '';
}
function schedule() {
  if (!frame) frame = requestAnimationFrame(track);
}
addEventListener('scroll', schedule, { passive: true });
addEventListener('resize', schedule);
motion.addEventListener('change', schedule);
sync();
watch();
track();
