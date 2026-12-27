// Some scheduled WordPress posts were last edited before their publication.
export function lastModified({ published, modified }) {
  return new Date(Math.max(Date.parse(published), Date.parse(modified))).toISOString();
}
