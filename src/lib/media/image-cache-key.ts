// Supabase signed photo links change about hourly, but the file behind a path never does: uploads use new
// names and never overwrite. The link without its token therefore identifies the photo.
export function imageCacheKey(uri: string): string | undefined {
  const query = uri.indexOf('?');
  return query > 0 && /^https:\/\/[^/?#]+\/storage\/v1\/object\/sign\/./.test(uri) ? uri.slice(0, query) : undefined;
}

/** Same value for every signed link to one photo; any other address identifies itself. */
export function photoIdentity(uri: string): string { return imageCacheKey(uri) ?? uri; }
