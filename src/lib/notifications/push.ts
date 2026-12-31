import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../supabase/client';
import { pushAdapter } from './adapter';
import { createPushController } from './controller';
import { setSignOutHooks } from './sign-out';

async function call(name: 'register_push_device' | 'unregister_push_device', args: Record<string, string>) {
  if (!supabase) throw new Error('Notifications are unavailable.');
  const { error } = await supabase.rpc(name, args);
  // No details: they could hold the token.
  if (error) throw new Error('Notification registration failed.');
}

export { pushAdapter };
export const push = createPushController({
  adapter: pushAdapter, storage: AsyncStorage,
  port: {
    register: token => call('register_push_device', { token, platform: 'android' }),
    unregister: token => call('unregister_push_device', { token }),
    // A failed refresh reports no session together with an error: that is not the end of one.
    sessionEnded: async () => {
      if (!supabase) return false;
      const { data, error } = await supabase.auth.getSession();
      return !error && !data.session;
    },
  },
});
setSignOutHooks({ before: push.release, failed: push.restore });
