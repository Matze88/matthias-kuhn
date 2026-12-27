import { $, $$ } from './ui.js';
import { getIndex, lookup, prepareIndex } from './search.js';

const posts = $('#posts');
const cards = $$('.post', posts);
const byUrl = new Map(cards.map(card => [$('a', card).pathname, card]));
const more = $('#more');
const query = $('#query');
const buttons = $$('#topics button');
const empty = $('#empty');
const status = $('#search-status');
const step = 12;
const saved = history.state?.archive;
let topic = saved?.topic || 'Alle';
let limit = saved?.limit || step;
let index;
let revision = 0;

// The generated HTML contains every link. Only the enhanced view limits the visible cards.
async function render(append = false) {
  const request = ++revision;
  const term = query?.value || '';
  history.replaceState({ ...history.state, archive: { topic, term, limit } }, '');
  for (const button of buttons) button.setAttribute('aria-pressed', String(button.textContent === topic));
  let matches = cards;
  let elsewhere = 0;
  status.hidden = true;
  if (term.trim()) {
    more.hidden = true;
    let source;
    try {
      index ??= await getIndex();
      source = index;
    } catch {
      // A missing full-text index should not prevent browsing or title searches.
      source = prepareIndex(cards.map(card => ({
        id: $('[data-save]', card).dataset.save, url: $('a', card).pathname,
        cat: card.dataset.topic, title: $('h2', card).textContent, desc: $('.desc', card).textContent,
      })));
    }
    if (request !== revision) return;
    if (!index) {
      status.textContent = 'Volltextsuche nicht verfügbar. Die Suche berücksichtigt Titel, Themen und Kurztexte.';
      status.hidden = false;
    }
    matches = lookup(source, term, topic).map(item => byUrl.get(item.url)).filter(Boolean);
    if (!matches.length && topic !== 'Alle') elsewhere = lookup(source, term).filter(item => byUrl.has(item.url)).length;
  } else if (topic !== 'Alle') {
    matches = cards.filter(card => card.dataset.topic === topic);
  }

  const total = matches.length;
  $('#hits').textContent = total + (total === 1 ? ' Beitrag' : ' Beiträge');
  empty.hidden = total !== 0;
  if (!total) {
    $('span', empty).textContent = elsewhere ? 'Keine Treffer im Thema „' + topic + '“. ' : 'Kein Beitrag gefunden. ';
    $('#reset').textContent = elsewhere
      ? (elsewhere === 1 ? '1 Treffer' : elsewhere + ' Treffer') + ' in allen Themen anzeigen'
      : 'Alle anzeigen';
    $('#reset').onclick = () => {
      if (!elsewhere) query.value = '';
      buttons[0].click();
      query.focus({ preventScroll: true });
    };
  }
  // Retain every original node so that bookmarks and their event handlers stay in sync.
  const visible = matches.slice(0, limit);
  const showing = new Set(visible);
  for (const card of cards) card.hidden = !showing.has(card);
  if (!append || visible.length <= limit - step) posts.prepend(...visible);
  else {
    const next = visible.slice(limit - step);
    visible[limit - step - 1].after(...next);
    $('a', next[0]).focus();
  }
  more.hidden = total <= limit;
}
if (query) {
  query.closest('label').hidden = false;
  $('#topics').hidden = false;
  query.value = saved?.term || '';
  query.oninput = () => {
    limit = step;
    render();
  };
  for (const button of buttons) button.onclick = () => {
    topic = button.textContent;
    limit = step;
    render();
  };
}
more.onclick = () => {
  limit += step;
  render(true);
};
render();
