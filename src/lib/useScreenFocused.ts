import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';

/** True while the screen is the one in view. Mascot motion uses it to stop when the screen is covered. */
export function useScreenFocused() {
  const [focused, setFocused] = useState(true);
  useFocusEffect(useCallback(() => {
    setFocused(true);
    return () => setFocused(false);
  }, []));
  return focused;
}
