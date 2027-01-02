import { useMemo } from 'react';
import { safePhoto } from '@/lib/discovery/model';
import { thumbnailStoragePath } from '@/lib/media/image-variants';
import { useEditorPhotos } from './use-editor-photos';

/** Signed cover links for a list of the owner's drafts, asked for in one request. null: no cover, or not ready yet. */
export function useDraftCovers(drafts: readonly { coverPath?: string }[] | null | undefined, ownerId: string | null | undefined) {
  // The same covers keep the same key, so coming back to the screen does not sign them again.
  const key = useMemo(() => JSON.stringify(ownerId ? [...new Set((drafts ?? []).flatMap(draft => draft.coverPath ? [draft.coverPath] : []))].sort() : []), [drafts, ownerId]);
  const { data } = useEditorPhotos(key, ownerId ?? '');
  return (draft: { coverPath?: string }): string | null => {
    const path = draft.coverPath;
    if (!path) return null;
    if (!path.startsWith('journey-media/')) return safePhoto(path);
    return data?.[thumbnailStoragePath(path) ?? ''] ?? data?.[path] ?? null;
  };
}
