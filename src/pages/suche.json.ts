import { entries, searchEntry } from '../lib/journal';
import { tourBy } from '../data/tours.js';
export async function GET() {
  const data = (await entries()).filter((e) => e.kind === 'post' || tourBy(e.id)).map(searchEntry);
  return Response.json(data);
}
