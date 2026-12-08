import { NativeModule, requireOptionalNativeModule } from 'expo';

declare class RestSoundModule extends NativeModule {
  /** Plays the "rest finished" sound at `atMillis` (epoch ms), on the media stream. */
  schedule(atMillis: number): void;
  cancel(): void;
}

/** Android only; null on the web and in Expo Go. */
export default requireOptionalNativeModule<RestSoundModule>('RestSound');
