import { getCollection, type CollectionEntry } from 'astro:content';
import featuredData from '../data/featured.json';
import photoData from '../content/photos.json';
export type Entry = CollectionEntry<'journal'>['data'];
export const photos: Record<string, (typeof photoData)['18']> = photoData;
const featured: Record<string, (typeof featuredData)[keyof typeof featuredData]> = featuredData;
const day = new Intl.DateTimeFormat('de-AT', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});
export const displayDate = (d: Entry) => day.format(new Date(d.date.slice(0, 10) + 'T12:00Z'));
export const photoURL = (key: string, small = false) => '/fotos/' + key + (small ? '-s' : '') + '.webp';
export const albumIds = (e: Entry) => e.blocks.flatMap((b) => ('photos' in b ? b.photos : []));
export const imageId = (e: Entry) =>
  e.cover ||
  albumIds(e)[0] ||
  e.blocks.flatMap((b) => ('html' in b ? b.html.match(/\/fotos\/(\d+)\.webp/)?.[1] || '' : '')).find(Boolean);
export const textOf = (e: Entry) =>
  e.blocks
    .map((b) =>
      'html' in b
        ? b.html
            .replace(/<[^>]+>/g, ' ')
            .replace(/&amp;/g, '&')
            .replace(/&nbsp;/g, ' ')
        : '',
    )
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
export const readTime = (e: Entry) => Math.max(1, Math.ceil(textOf(e).split(' ').length / 210));
export function card(e: Entry) {
  const special = featured[e.path],
    key = imageId(e);
  return {
    id: e.id,
    title: e.title,
    cat: e.topic,
    date: displayDate(e),
    url: e.path,
    desc: special?.desc || e.description,
    image: special ? '/design/' + special.image + '.webp' : key ? photoURL(key, true) : '',
  };
}
export function searchEntry(e: Entry) {
  return {
    ...card(e),
    keywords: [featured[e.path]?.keywords, ...e.terms.map((t) => t.name), textOf(e)].join(' '),
  };
}
export async function entries() {
  return (await getCollection('journal')).map((x) => x.data).sort((a, b) => b.date.localeCompare(a.date));
}
export function related(current: Entry, posts: Entry[]) {
  const tags = new Set(current.terms.filter((t) => t.path != '/category/news/').map((t) => t.path));
  const score = (other: Entry) =>
    (other.topic === current.topic ? 3 : 0) + other.terms.filter((t) => tags.has(t.path)).length;
  return posts
    .filter((d) => d.id !== current.id)
    .sort((a, b) => score(b) - score(a))
    .slice(0, 2);
}
export type Archive = {
  base: string;
  label: string;
  page: number;
  total: number;
  count: number;
  items: Entry[];
};
export function archives(posts: Entry[]) {
  const groups = new Map<string, string>([['/news/', 'Mein Journal']]);
  for (const entry of posts) for (const term of entry.terms) groups.set(term.path, term.name);
  return [...groups].flatMap(([base, label]) => {
    const all = base === '/news/';
    const items = all ? posts : posts.filter((d) => d.terms.some((term) => term.path.startsWith(base)));
    const size = all ? 6 : 5,
      total = Math.ceil(items.length / size);
    return Array.from({ length: total }, (_, i) => ({
      base,
      label,
      page: i + 1,
      total,
      count: items.length,
      items: items.slice(i * size, (i + 1) * size),
    }));
  });
}
export const pagePath = (base: string, page: number) => (page === 1 ? base : base + 'page/' + page + '/');
