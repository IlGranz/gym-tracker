import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { dbChangeCount } from './repo';

/**
 * Data read from the database for a screen. It is read again when the screen
 * comes back into focus, but only if something was written since the last read;
 * otherwise the screen just renders again (relative dates like "2 giorni fa"
 * stay current). `load` must not change between renders.
 */
export function useFreshData<T>(load: () => T): T {
  const [state, setState] = useState(() => ({ value: load(), changes: dbChangeCount() }));
  useFocusEffect(
    useCallback(() => {
      const changes = dbChangeCount();
      setState((s) => (s.changes === changes ? { ...s } : { value: load(), changes }));
    }, [load]),
  );
  return state.value;
}
