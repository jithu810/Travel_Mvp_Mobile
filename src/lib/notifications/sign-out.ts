// Lets sign-out release this phone's push registration without loading the push code (no imports here).
type Hooks = { before: () => Promise<void>; failed: () => void };
let hooks: Hooks | null = null;

export function setSignOutHooks(next: Hooks) { hooks = next; }
/** While the session is still valid. Never fails the sign-out. */
export async function beforeSignOut() { try { await hooks?.before(); } catch { /* Signing out matters more. */ } }
export function signOutFailed() { hooks?.failed(); }
