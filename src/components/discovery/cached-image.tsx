import { Image, type ImageStyle, type StyleProp } from 'react-native';

export { photoIdentity } from '@/lib/media/image-cache-key';
export type CachedImageProps = {
  source: { uri: string }; accessibilityLabel?: string; style?: StyleProp<ImageStyle>;
  resizeMode?: 'cover' | 'contain'; onLoad?: () => void; onError?: () => void;
};

// Browsers manage their own image cache. See cached-image.native.tsx for phones.
export function CachedImage(props: CachedImageProps) { return <Image {...props} />; }
