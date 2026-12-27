import { site } from '../data/site';

export type StructuredData = Record<string, unknown>;

export interface BreadcrumbItem {
  name: string;
  path: string;
}

export function absoluteUrl(pathname: string): string {
  return new URL(pathname, site.url).toString();
}

export function createBreadcrumbSchema(items: readonly BreadcrumbItem[]): StructuredData {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: absoluteUrl(item.path),
    })),
  };
}

export function createArticleSchema(input: {
  title: string;
  description: string;
  path: string;
  published: Date;
  modified?: Date;
  image?: string;
  guestAuthor?: string;
}): StructuredData {
  const url = absoluteUrl(input.path);
  return {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: input.title,
    description: input.description,
    datePublished: input.published.toISOString(),
    dateModified: (input.modified ?? input.published).toISOString(),
    mainEntityOfPage: url,
    image: input.image ? absoluteUrl(input.image) : undefined,
    author: input.guestAuthor
      ? { '@type': 'Person', name: input.guestAuthor }
      : { '@type': 'Person', '@id': site.url + '/#author', name: site.name, url: absoluteUrl('/about/') },
    publisher: { '@id': `${site.url}/#author` },
  };
}
