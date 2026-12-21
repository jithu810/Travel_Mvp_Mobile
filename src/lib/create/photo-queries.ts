import { supabase } from '../supabase/client';
import { accountCheckMessage } from '../auth/model';
import { isJourneyId } from '../discovery/model';
import { SaveFailure, type CreateForm } from './model';
import type { LocalPhoto } from './photo-model';
import { readPreparedPhoto } from './photo-device';
import { isThumbnailObjectName, storedThumbnailsEnabled, thumbnailObjectName } from '../media/image-variants';
async function viewer(expectedOwner: string, signal: AbortSignal) {
  if (!supabase || signal.aborted) throw new SaveFailure('Photo saving is unavailable or cancelled.');
  const { data, error } = await supabase.auth.getUser();
  if (signal.aborted || error || data.user?.id !== expectedOwner || !isJourneyId(data.user.id)) throw new SaveFailure(accountCheckMessage(error, 'Sign in again before saving photos.'));
  return { client: supabase, owner: data.user.id };
}
export async function checkPhotoDraft(form: CreateForm, ownerId: string, signal: AbortSignal) {
  const status = form.editingPublished ? 'published' : 'draft';
  const { client, owner } = await viewer(ownerId,signal);
  const { data, error } = await client.from('journeys').select('id,user_id,status,updated_at,is_demo')
    .eq('id',form.id).eq('user_id',owner).eq('status',status).abortSignal(signal).maybeSingle();
  if (error || signal.aborted) throw new SaveFailure('Could not verify your private draft. No new photo was uploaded. Try again.');
  if (!data || data.id !== form.id || data.user_id !== owner || data.status !== status || data.is_demo !== false || data.updated_at !== form.updatedAt) throw new SaveFailure('This journey changed or is no longer editable. Reload before saving photos.',true);
  const { data: stops, error: stopError } = await client.from('journey_stops').select('id').eq('journey_id',form.id).abortSignal(signal);
  if (stopError || signal.aborted || !Array.isArray(stops)) throw new SaveFailure('Could not verify every saved memory. No new photo was uploaded. Try again.');
  return { ownerId: owner, stopIds: stops.map(stop => stop.id) };
}
export async function uploadJourneyPhoto(objectName: string, photo: LocalPhoto, expectedOwner: string, signal: AbortSignal) {
  const { client, owner } = await viewer(expectedOwner,signal);
  const segments = objectName.split('/'), ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[photo.mime];
  const cover = segments.length === 4 && segments[2] === 'cover';
  const memory = segments.length === 5 && segments[2] === 'stops' && isJourneyId(segments[3]);
  const filename = segments.at(-1) || '';
  const legacy = !!ext && filename.endsWith('.'+ext) && isJourneyId(filename.slice(0,-ext.length-1));
  const full = storedThumbnailsEnabled() && thumbnailObjectName(objectName) !== null && !!ext && filename.endsWith('.full-v1.'+ext);
  const thumbnail = storedThumbnailsEnabled() && isThumbnailObjectName(objectName) && photo.mime === 'image/jpeg'
    && [photo.width,photo.height].every(n => Number.isInteger(n) && n > 0 && n <= 512)
    && Number.isSafeInteger(photo.size) && photo.size > 0 && photo.size <= 1024*1024;
  if (segments[0] !== owner || !isJourneyId(segments[1]) || !(cover || memory) || !(legacy || full || thumbnail)) throw new SaveFailure('Invalid photo Storage object name.');
  let bytes: ArrayBuffer;
  try { bytes = await readPreparedPhoto(photo); }
  catch (error) { throw new SaveFailure(error instanceof Error ? error.message : 'The prepared photo could not be read. Select it again.'); }
  if (thumbnail && (bytes.byteLength <= 0 || bytes.byteLength > 1024*1024)) throw new SaveFailure('Invalid thumbnail upload size.');
  if (signal.aborted) throw new SaveFailure('Upload cancelled before submission.');
  // The installed upload API does not accept AbortSignal. The client's longer Storage
  // upload timeout (request-timeout.ts) applies; do not claim cancelling the editor
  // cancels a server write.
  try {
    const { data, error } = await client.storage.from('journey-media').upload(objectName,bytes,{ contentType: photo.mime, cacheControl: '3600', upsert: false });
    if (error) {
      const code = Number(error.statusCode);
      const certain = code >= 400 && code < 500 && ![408,409].includes(code) && !/duplicate|already exists/i.test(error.message || '');
      throw new SaveFailure(certain ? 'Photo upload was rejected. Your selected photo and saved photos are preserved. Check connection, session, size and Storage permissions before trying again.' : 'Photo upload result unconfirmed. Check/reload your saved draft before continuing; this upload will not be repeated automatically.',!certain);
    }
    if (data?.path !== objectName || signal.aborted) throw new SaveFailure('Photo upload result unconfirmed. Check your saved draft before continuing.',true);
  } catch (error) {
    if (error instanceof SaveFailure) throw error;
    throw new SaveFailure('Photo upload result unconfirmed. Check your saved draft before continuing; this upload will not be repeated automatically.',true);
  }
}
