import { entries, searchEntry } from '../lib/journal';
export async function GET() {
  const data = (await entries()).filter((e) => e.kind === 'post').map(searchEntry);
  return Response.json(data);
}
