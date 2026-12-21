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
  authorName: string;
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
    author: { '@type': 'Person', name: input.authorName },
    publisher: { '@id': `${site.url}/#organization` },
  };
}

export function createServiceSchema(input: {
  name: string;
  description: string;
  path: string;
  serviceType?: string;
}): StructuredData {
  return {
    '@context': 'https://schema.org',
    '@type': 'Service',
    name: input.name,
    serviceType: input.serviceType ?? input.name,
    description: input.description,
    url: absoluteUrl(input.path),
    provider: { '@id': `${site.url}/#organization` },
    areaServed: site.entity.areaServed.length ? site.entity.areaServed : undefined,
  };
}
