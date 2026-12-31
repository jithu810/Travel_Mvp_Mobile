import { supabase } from '../supabase/client';
import { clearOwnProfileCache } from '../profile/edit-queries';
import { emailConfirmedUrl } from '../social/sharing';
import { beforeSignOut, signOutFailed } from '../notifications/sign-out';
import { validateEmail, type AuthMode, type AuthValues } from './model';
export async function checkRegistrationEmail(email: string): Promise<boolean> {
  const invalid = validateEmail(email);
  if (invalid) throw new Error(invalid);
  const unavailable = 'We could not check this email. Check your connection and try again.';
  if (!supabase) throw new Error(unavailable);
  let result;
  try {
    result = await supabase.functions.invoke('registration-email-check', { body: { email: email.trim() } });
  } catch {
    throw new Error(unavailable);
  }
  if (!result || typeof result !== 'object') throw new Error(unavailable);
  if (result.error) {
    const status = typeof Response !== 'undefined' && result.error.context instanceof Response ? result.error.context.status : undefined;
    if (status === 429) throw new Error('Too many email checks. Please wait a little before trying again.');
    if (status === 400) throw new Error('Enter a valid email address.');
    throw new Error(unavailable);
  }
  const data: unknown = result.data;
  if (!data || typeof data !== 'object' || !('exists' in data) || typeof data.exists !== 'boolean') throw new Error(unavailable);
  return data.exists;
}
export async function authenticate(mode: AuthMode, values: AuthValues): Promise<'signed-in' | 'confirmation'> {
  if (!supabase) throw new Error('Authentication unavailable.');
  if (mode === 'register') {
    // Confirm in the browser, then sign in here. The page must be on Supabase's redirect allow list;
    // otherwise, or without a site address in this build, the link opens the website's home page.
    const confirmed = emailConfirmedUrl(process.env.EXPO_PUBLIC_SITE_URL);
    const { data, error } = await supabase.auth.signUp({
      email: values.email, password: values.password, options: { data: { display_name: values.name }, ...(confirmed ? { emailRedirectTo: confirmed } : {}) },
    });
    if (error) throw error;
    return data.session ? 'signed-in' : 'confirmation';
  }
  const { data, error } = await supabase.auth.signInWithPassword({ email: values.email, password: values.password });
  if (error) throw error;
  if (!data.session) throw new Error('No authenticated session.');
  return 'signed-in';
}
export async function signOutAccount() {
  if (!supabase) throw new Error('Authentication unavailable.');
  // Pushes for this account stop while its session is still valid.
  await beforeSignOut();
  let error: unknown;
  try { ({ error } = await supabase.auth.signOut({ scope: 'local' })); }
  catch (reason) { signOutFailed(); throw reason; }
  if (error) signOutFailed();
  if (error) throw new Error('We couldn’t sign you out. Check your connection and retry.');
  // The next user must never see the previous user's cached avatar/profile.
  clearOwnProfileCache();
}
