import { useNavigationContainerRef, useRouter, type Href } from 'expo-router';
import { useCallback, useEffect } from 'react';
import { hasUnsavedPage, holdUnsavedPage, openPages, tabMove } from '@/lib/tab-navigation';

/** Opens a main page from the bottom bar without piling up copies of pages. */
export function useOpenTab() {
  const router = useRouter(), container = useNavigationContainerRef();
  return useCallback((href: string) => {
    const move = tabMove(href, openPages(container.getRootState()), hasUnsavedPage(), String(Date.now()));
    router[move.method](move.href as Href);
  }, [router, container]);
}

/** While active, tab taps keep this page open underneath instead of removing it. */
export function useUnsavedPage(active: boolean) {
  useEffect(() => active ? holdUnsavedPage() : undefined, [active]);
}
