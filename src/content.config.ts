import { defineCollection } from 'astro:content';
import { file } from 'astro/loaders';
import { z } from 'astro/zod';

const path = z.string().regex(/^\/(?:[a-z0-9_-]+\/)*$/);
const journal = defineCollection({
  loader: file('src/content/journal.json'),
  schema: z.object({
    id: z.string().regex(/^[a-z0-9-]+$/),
    wpId: z.number().optional(),
    path,
    kind: z.enum(['post', 'page']),
    title: z.string().min(1),
    date: z.string(),
    published: z.iso.datetime(),
    modified: z.iso.datetime(),
    topic: z.string(),
    guestAuthor: z.string().trim().min(1).optional(),
    description: z.string().min(1),
    cover: z.string().regex(/^\d*$/),
    noindex: z.boolean().default(false),
    terms: z.array(z.object({ name: z.string(), path })),
    headings: z.array(z.object({ id: z.string(), label: z.string() })),
    blocks: z.array(
      z.union([
        z.object({ html: z.string() }),
        z.object({
          photos: z.array(z.string().regex(/^\d+$/)).min(1),
          mobilePhotos: z.record(z.string(), z.string().regex(/^\d+$/)).optional(),
        }),
      ]),
    ),
  }),
});
export const collections = { journal };
