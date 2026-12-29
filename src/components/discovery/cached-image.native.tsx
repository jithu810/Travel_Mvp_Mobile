import { requireOptionalNativeModule } from 'expo';
import { Image } from 'react-native';
import { imageCacheKey } from '@/lib/media/image-cache-key';
import type { CachedImageProps } from './cached-image';

export { photoIdentity } from '@/lib/media/image-cache-key';

// Loaded only when the build contains it, so older development clients keep opening with the standard image.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const expoImage = requireOptionalNativeModule('ExpoImage') ? (require('expo-image') as typeof import('expo-image')) : null;

export function CachedImage({ source, resizeMode = 'cover', style, ...rest }: CachedImageProps) {
  if (!expoImage) return <Image source={source} resizeMode={resizeMode} style={style} {...rest} />;
  const cacheKey = imageCacheKey(source.uri);
  return <expoImage.Image source={cacheKey ? { uri: source.uri, cacheKey } : source} contentFit={resizeMode} cachePolicy="memory-disk"
    style={style as import('expo-image').ImageProps['style']} {...rest} />;
}
