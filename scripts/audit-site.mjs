#!/usr/bin/env node

import { readFile, readdir, stat } from 'node:fs/promises';
import { extname, join, relative, resolve, sep } from 'node:path';
import { siteConfig } from '../src/config/site.mjs';

const root = resolve(process.cwd());
const dist = join(root, 'dist');
const allowStarterPlaceholders = process.env.ALLOW_STARTER_PLACEHOLDERS === 'true';
const errors = [];
const warnings = [];

const normalize = (value) => value.split(sep).join('/');

async function walk(directory) {
  const files = [];

  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const absolute = join(directory, entry.name);

    if (entry.isDirectory()) files.push(...await walk(absolute));
    if (entry.isFile()) files.push(absolute);
  }

  return files;
}

function countMatches(value, pattern) {
  return [...value.matchAll(pattern)].length;
}

function attribute(tag, name) {
  const quoted = tag.match(new RegExp(`\\b${name}\\s*=\\s*(["'])(.*?)\\1`, 'i'));
  if (quoted) return quoted[2];

  const unquoted = tag.match(new RegExp(`\\b${name}\\s*=\\s*([^\\s>]+)`, 'i'));
  return unquoted?.[1] ?? null;
}

function routeFromHtml(file) {
  const rel = normalize(relative(dist, file));
  if (rel === 'index.html') return '/';
  if (rel.endsWith('/index.html')) return `/${rel.slice(0, -'index.html'.length)}`;
  return `/${rel}`;
}

function targetCandidates(pathname) {
  const clean = decodeURIComponent(pathname).replace(/^\/+/, '');
  if (!clean) return [join(dist, 'index.html')];

  const candidates = [join(dist, clean)];
  if (!extname(clean)) {
    candidates.push(join(dist, clean, 'index.html'));
    candidates.push(join(dist, `${clean}.html`));
  }
  return candidates;
}

async function targetExists(pathname) {
  for (const candidate of targetCandidates(pathname)) {
    try {
      if ((await stat(candidate)).isFile()) return true;
    } catch {
      // Try the next generated-route shape.
    }
  }
  return false;
}

function report(file, message) {
  errors.push(`${normalize(relative(root, file))}: ${message}`);
}

async function auditHtml(file) {
  const html = await readFile(file, 'utf8');
  const route = routeFromHtml(file);

  if (!/<html\b[^>]*\blang=["'][^"']+["']/i.test(html)) report(file, 'missing html lang attribute');
  if (countMatches(html, /<main\b/gi) !== 1) report(file, 'must contain exactly one main element');
  if (countMatches(html, /<h1\b/gi) !== 1) report(file, 'must contain exactly one h1');
  if (!/<title>\s*[^<]+\s*<\/title>/i.test(html)) report(file, 'missing non-empty title');
  if (!/<meta\b[^>]*\bname=["']description["'][^>]*\bcontent=["'][^"']+["']/i.test(html)) report(file, 'missing meta description');
  if (route !== '/404.html' && !/<link\b[^>]*\brel=["']canonical["'][^>]*\bhref=["']https?:\/\//i.test(html)) report(file, 'missing absolute canonical URL');
  if (!/<a\b[^>]*\bhref=["']#main-content["']/i.test(html) || !/\bid=["']main-content["']/i.test(html)) {
    report(file, 'missing functional skip link to #main-content');
  }

  for (const tag of html.match(/<img\b[^>]*>/gi) ?? []) {
    if (attribute(tag, 'alt') === null) report(file, 'image is missing alt');
    if (!attribute(tag, 'width') || !attribute(tag, 'height')) report(file, 'image is missing intrinsic width or height');
  }

  for (const tag of html.match(/<a\b[^>]*>/gi) ?? []) {
    if (attribute(tag, 'target') === '_blank') {
      const relValue = attribute(tag, 'rel') ?? '';
      if (!relValue.split(/\s+/).includes('noopener')) report(file, 'target=_blank link is missing rel=noopener');
    }
  }

  for (const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    const type = attribute(match[1], 'type');
    const src = attribute(match[1], 'src');

    if (type === 'application/ld+json') {
      try {
        JSON.parse(match[2]);
      } catch {
        report(file, 'contains invalid JSON-LD');
      }
    } else if (!src && match[2].trim()) {
      report(file, 'contains executable inline JavaScript; move it to a local module');
    }
  }

  for (const tag of html.match(/<(?:script|img|iframe|link)\b[^>]*>/gi) ?? []) {
    const value = attribute(tag, 'src') ?? attribute(tag, 'href');
    const rel = attribute(tag, 'rel') ?? '';
    const linkLoadsResource = /^<link/i.test(tag)
      && rel.split(/\s+/).some((item) => ['stylesheet', 'preload', 'modulepreload', 'icon'].includes(item));
    const loadsResource = !/^<link/i.test(tag) || linkLoadsResource;

    if (loadsResource && value && /^https?:\/\//i.test(value)) {
      const origin = new URL(value).origin;
      if (!siteConfig.security.externalResourceOrigins.includes(origin)) {
        report(file, `loads an unapproved external resource: ${value}`);
      }
    }
  }

  for (const tag of html.match(/<a\b[^>]*>/gi) ?? []) {
    const href = attribute(tag, 'href');
    if (!href || href.startsWith('#') || /^(?:https?:|mailto:|tel:)/i.test(href)) continue;

    const pathname = new URL(href, siteConfig.url).pathname;
    if (!await targetExists(pathname)) report(file, `internal link has no generated target: ${href}`);
  }

  const placeholderPatterns = [
    /__[A-Z0-9_]+__/g,
    /replace this/gi,
    /astro starter/gi,
    /example\.(?:com|org|net)/gi,
  ];
  if (!allowStarterPlaceholders && placeholderPatterns.some((pattern) => pattern.test(html))) {
    report(file, 'contains starter or placeholder content');
  }
}

async function requireGenerated(relativePath) {
  const absolute = join(dist, relativePath);
  try {
    if (!(await stat(absolute)).isFile()) throw new Error('not a file');
  } catch {
    errors.push(`dist/${relativePath}: required generated file is missing`);
  }
}

async function auditSitemap() {
  const sitemapIndex = join(dist, 'sitemap-index.xml');
  let indexXml;

  try {
    indexXml = await readFile(sitemapIndex, 'utf8');
  } catch {
    return;
  }

  const sitemapUrls = [...indexXml.matchAll(/<loc>(.*?)<\/loc>/g)].map((match) => match[1]);
  if (!sitemapUrls.length) errors.push('dist/sitemap-index.xml: does not contain a sitemap URL');

  for (const sitemapUrl of sitemapUrls) {
    const sitemapName = new URL(sitemapUrl).pathname.split('/').filter(Boolean).at(-1);
    if (!sitemapName) continue;

    let sitemap;
    try {
      sitemap = await readFile(join(dist, sitemapName), 'utf8');
    } catch {
      errors.push(`dist/${sitemapName}: referenced sitemap is missing`);
      continue;
    }

    for (const match of sitemap.matchAll(/<loc>(.*?)<\/loc>/g)) {
      const url = new URL(match[1]);
      if (url.origin !== new URL(siteConfig.url).origin) errors.push(`${sitemapName}: unexpected origin ${url.origin}`);
      if (siteConfig.indexing.excludeFromSitemap.some((excluded) => url.pathname.startsWith(excluded))) {
        errors.push(`${sitemapName}: excluded route is present: ${url.pathname}`);
      }
      if (!await targetExists(url.pathname)) errors.push(`${sitemapName}: route has no generated target: ${url.pathname}`);
    }
  }
}

try {
  const files = await walk(dist);
  const htmlFiles = files.filter((file) => file.endsWith('.html'));

  if (!htmlFiles.length) errors.push('dist: no generated HTML files found');
  for (const file of htmlFiles) await auditHtml(file);

  await Promise.all([
    requireGenerated('robots.txt'),
    requireGenerated('sitemap-index.xml'),
    requireGenerated('favicon.ico'),
    requireGenerated('favicon-48x48.png'),
    requireGenerated('favicon-96x96.png'),
    requireGenerated('apple-touch-icon.png'),
  ]);
  await auditSitemap();
} catch (error) {
  errors.push(`audit could not inspect dist: ${error.message}`);
}

if (warnings.length) {
  console.warn(`Site audit warnings (${warnings.length}):`);
  for (const warning of warnings) console.warn(`- ${warning}`);
}

if (errors.length) {
  console.error(`Site audit failed (${errors.length}):`);
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}

console.log(`Site audit passed: ${siteConfig.url}`);
