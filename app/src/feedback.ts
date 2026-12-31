import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';

const native = Platform.OS !== 'web';

/** Toque leve (ao tocar num modo). */
export function tapLight(): void {
  if (native) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
}

/** Tique da seleção (um item passa por outro ao arrastar). */
export function tick(): void {
  if (native) Haptics.selectionAsync().catch(() => {});
}

export function success(): void {
  if (native) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
}

export function error(): void {
  if (native) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
}

export function warning(): void {
  if (native) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
}

/** "Reduzir movimento" do iPhone: sem escala, só opacidade. */
export function useReduceMotion(): boolean {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled().then(
      (v) => alive && setReduce(v),
      () => {},
    );
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);
  return reduce;
}
