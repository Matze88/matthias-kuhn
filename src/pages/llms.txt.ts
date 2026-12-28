import { entries } from '../lib/journal';
import { absoluteUrl } from '../lib/seo';

export async function GET() {
  const data = await entries();
  const posts = data.filter(e => e.kind === 'post' && !e.noindex);
  const recent = posts.slice(0, 10).map(e =>
    '- [' + e.title.replace(/[\[\]\n]/g, ' ') + '](' + absoluteUrl(e.path) + ') · ' + e.topic + ', ' + e.date.slice(0,10) + (e.guestAuthor ? ' · Gastbeitrag von ' + e.guestAuthor : '')
  );
  const text = [
    '# Matthias Kuhn – Touren und Rennen aus Tirol',
    '',
    '> Matthias Kuhn aus Reutte schreibt über eigene Rennrad-, Langlauf- und Lauferlebnisse, Reisen und seine Arbeit als Webentwickler bei mk-newmedia.',
    '',
    '## Touren und Sport',
    '',
    '- [Touren und Rennen](' + absoluteUrl('/#touren') + ') mit Distanz, Sportart und persönlichen Berichten',
    '- [Tourenrechner](' + absoluteUrl('/tourenrechner/') + ') für Fahrzeit, Laufzeit, Pausen und Ankunft mit optionalem lokalem GPX-Import',
    ...data.filter(e=>e.path.startsWith('/touren/') && !e.noindex).map(e=>'- [' + e.title + '](' + absoluteUrl(e.path) + ') · ' + e.description),
    '- [Journal](' + absoluteUrl('/journal/') + ') mit allen ' + posts.length + ' Beiträgen',
    '- [Ergebnisse](' + absoluteUrl('/about/ergebnisse/') + ') nach Saison und Wettbewerb',
    '- [Sportprojekte](' + absoluteUrl('/projekte/') + ') mit Hochwasserhilfe und Vasaloppet',
    '',
    '## Person und Kontakt',
    '',
    '- [Über Matthias Kuhn](' + absoluteUrl('/about/') + ')',
    '- [Webdesign und mk-newmedia](' + absoluteUrl('/webdesign/') + ')',
    '- [Kontakt](' + absoluteUrl('/kontakt/') + ')',
    '',
    '## Aktuelle Berichte',
    '',
    ...recent,
    '',
    '## Weitere Quellen',
    '',
    '- [RSS](' + absoluteUrl('/feed.xml') + ')',
    '- [Sitemap](' + absoluteUrl('/sitemap-index.xml') + ')',
    '',
  ].join('\n');
  return new Response(text, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}
