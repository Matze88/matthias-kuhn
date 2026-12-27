import { $, $$, appear, swipe } from './ui.js';
const dialog = $('#gallery'),
  thumbs = $('#thumbs');
let album = [],
  index = 0;
function show(n) {
  index = (n + album.length) % album.length;
  const item = album[index];
  $('#photo').src = item.src;
  $('#photo').alt = item.alt;
  $('#position').textContent = index + 1 + ' / ' + album.length;
  const caption = $('#caption');
  caption.textContent = item.caption?.trim() || '';
  caption.hidden = !caption.textContent;
  const all = $$('button', thumbs);
  all.forEach((b, i) => {
    if (i === index) b.setAttribute('aria-current', 'true');
    else b.removeAttribute('aria-current');
  });
  const button = all[index];
  thumbs.scrollLeft = button.offsetLeft - (thumbs.clientWidth - button.offsetWidth) / 2;
  appear($('#photo'));
}
export function gallery(title, items, start = 0) {
  album = items;
  $('#gallery-title').textContent = title;
  thumbs.replaceChildren(
    ...items.map((item, i) => {
      const button = document.createElement('button');
      const img = new Image(90, 60);
      img.alt = '';
      img.src = item.thumb || item.src;
      button.append(img);
      button.setAttribute('aria-label', 'Foto ' + (i + 1) + ' – ' + item.alt);
      button.onclick = () => show(i);
      return button;
    }),
  );
  for (const el of [thumbs, $('#previous'), $('#following')]) el.hidden = items.length === 1;
  dialog.showModal();
  show(start);
}
$('#previous').onclick = () => show(index - 1);
$('#following').onclick = () => show(index + 1);
dialog.addEventListener('keydown', (e) => {
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
  e.preventDefault();
  show({ ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: album.length - 1 }[e.key]);
  if (thumbs.contains(e.target)) $('button[aria-current]', thumbs).focus({ preventScroll: true });
});
swipe($('.stage'), (d) => show(index + d));
dialog.addEventListener('close', () => $('#photo').removeAttribute('src'));

for (const el of $$('[data-photo]'))
  el.addEventListener('click', (e) => {
    if (e.ctrlKey || e.shiftKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    const container = el.closest('article');
    const unique = new Map();
    for (const a of $$('[data-photo]', container)) {
      const group = a.closest('figure') || a;
      const id = a.dataset.photo;
      const source = $('source[data-mobile-photo]', group);
      const key = source && matchMedia(source.media).matches ? source.dataset.mobilePhoto : id;
      const alt = $('img', group).alt;
      const caption = $('figcaption', group)?.textContent;
      if (!unique.has(id)) unique.set(id, { src: key === id ? a.href : '/fotos/' + key + '.webp', alt, caption, thumb: '/fotos/' + key + '-s.webp' });
    }
    gallery(
      $('.article-title', container)?.textContent || 'Aus dem Archiv',
      [...unique.values()],
      [...unique.keys()].indexOf(el.dataset.photo),
    );
  });
