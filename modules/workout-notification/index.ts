import { NativeModule, requireOptionalNativeModule } from 'expo';

/** Button in the workout notification. */
export type WorkoutAction = 'complete' | 'skip' | 'minus' | 'plus';

export type WorkoutNotificationState = {
  /** Next set to do; null when every set is done. */
  setTitle: string | null;
  setText: string | null;
  /** Shows "Completa la serie" (weight and reps are known). */
  canComplete: boolean;
  /** Shown while resting, i.e. until restEndAt. */
  restTitle: string | null;
  restText: string | null;
  /** Epoch milliseconds; 0 = not resting. */
  restEndAt: number;
  /** Full rest length in seconds, for the progress bar. */
  restDuration: number;
};

type Events = {
  onAction(event: { action: WorkoutAction }): void;
};

declare class WorkoutNotificationModule extends NativeModule<Events> {
  show(state: WorkoutNotificationState): void;
  hide(): void;
  consumePendingActions(): WorkoutAction[];
}

/** Android only; null on the web and in Expo Go. */
export default requireOptionalNativeModule<WorkoutNotificationModule>('WorkoutNotification');
