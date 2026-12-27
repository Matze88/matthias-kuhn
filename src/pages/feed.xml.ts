import { entries } from '../lib/journal';
import { site } from '../data/site';
import { absoluteUrl } from '../lib/seo';
const xml = (value: string) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
export async function GET() {
  const posts = (await entries()).filter((d) => d.kind === 'post' && !d.noindex).slice(0, 20);
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/"><channel>
    <title>${xml(site.defaultTitle)}</title><link>${site.url}</link><description>${xml(site.description)}</description><language>de-AT</language>
    ${posts.map((d) => `<item><title>${xml(d.title)}</title><link>${absoluteUrl(d.path)}</link><guid>${absoluteUrl(d.path)}</guid><pubDate>${new Date(d.published).toUTCString()}</pubDate><dc:creator>${xml(d.guestAuthor || site.name)}</dc:creator><description>${xml(d.description)}</description></item>`).join('')}
  </channel></rss>`,
    { headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' } },
  );
}
