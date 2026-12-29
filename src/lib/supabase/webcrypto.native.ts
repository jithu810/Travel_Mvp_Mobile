import { requireOptionalNativeModule } from 'expo';

// React Native has no global `crypto`. Without it, supabase-js builds the PKCE sign-in secret with
// Math.random and sends it unhashed ("plain"). This supplies only the two calls PKCE needs.
// It is not full WebCrypto: supabase.auth.getClaims() would throw for asymmetric tokens (it needs importKey
// and verify). Use getUser() instead.
type NativeCrypto = {
  getRandomValues(values: ArrayBufferView): void;
  digest(algorithm: 'SHA-256', output: Uint8Array, data: Uint8Array): void;
};
// Called directly, as in create/id.native.ts: older development clients must keep opening, and importing
// the expo-crypto package would also need its separate AES module.
const native = requireOptionalNativeModule<NativeCrypto>('ExpoCrypto');

if (native && typeof native.getRandomValues === 'function' && typeof native.digest === 'function' && typeof globalThis.crypto === 'undefined') {
  const webcrypto = {
    getRandomValues<T extends ArrayBufferView>(values: T): T { native.getRandomValues(values); return values; },
    subtle: {
      async digest(algorithm: string, data: BufferSource): Promise<ArrayBuffer> {
        if (algorithm !== 'SHA-256') throw new Error('Only SHA-256 is available.');
        const bytes = ArrayBuffer.isView(data) ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength) : new Uint8Array(data);
        const output = new Uint8Array(32);
        native.digest('SHA-256', output, bytes);
        return output.buffer;
      },
    },
  };
  Object.defineProperty(globalThis, 'crypto', { value: webcrypto, configurable: true, writable: true });
}
