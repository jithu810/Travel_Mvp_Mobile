// Main pages live in one native stack. A plain navigate always adds a page, so every tab tap left the
// previous ones (each Home with its own globe) mounted underneath. Go back to the page that is already open.
type StackState = { routes: readonly { name: string; state?: unknown }[] };
export type TabMove = { method: 'navigate' | 'dismissTo'; href: string };

/** Names of the open pages. Expo Router may wrap the app's stack in its own "__root" route. */
export function openPages(state: unknown): string[] {
  const routes = (state as StackState | undefined)?.routes;
  if (!routes) return [];
  return routes.length === 1 && routes[0].name === '__root' ? openPages(routes[0].state) : routes.map(route => route.name);
}

/** `fresh` marks a new Create form: a reused one could still hold the journey published from it. */
export function tabMove(href: string, pages: readonly string[], unsaved: boolean, fresh: string): TabMove {
  // Going back would remove the unsaved page (or ask to discard it). Open on top and keep it, as before.
  if (unsaved) return { method: 'navigate', href };
  const name = href.slice(1).split('?')[0];
  if (name === 'discover' && pages.includes('index')) return { method: 'dismissTo', href: '/' };
  if (!pages.includes(name)) return { method: 'navigate', href };
  return { method: 'dismissTo', href: name === 'create' ? '/create?fresh=' + fresh : href };
}

const unsavedPages = new Set<object>();
export const hasUnsavedPage = () => unsavedPages.size > 0;
export function holdUnsavedPage() {
  const token = {};
  unsavedPages.add(token);
  return () => { unsavedPages.delete(token); };
}
