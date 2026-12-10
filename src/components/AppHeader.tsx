import type { ReactNode } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { QTopBar, qTopBarHeight } from 'quiete';
import { S } from '../lib/theme';

/** What the stack and the tabs pass to a custom `header`, as far as the top bar needs it. */
type HeaderProps = {
  navigation: { goBack: () => void };
  route: { name: string };
  options: {
    title?: string;
    headerRight?: (props: { tintColor?: string; canGoBack: boolean }) => ReactNode;
  };
  /** Set by the stack when there is a screen to go back to; the tabs never set it. */
  back?: unknown;
};

/** The top padding of a screen's scroll content: the room under the floating top bar plus the
 *  usual page margin. The bar has no background, so the content scrolls on under its blocks. */
export function useTopBarSpace() {
  return qTopBarHeight(useSafeAreaInsets().top) + S[4];
}

/** The one header of the app: the Quiete top bar, fed from the screen's options. Used as the
 *  `header` of the root stack and of the tabs, so every screen has the same bar; a screen sets
 *  only its `title` and, for an action, a `headerRight` that returns a QTopBarAction. */
export function AppHeader({ navigation, route, options, back }: HeaderProps) {
  const insets = useSafeAreaInsets();
  return (
    <QTopBar
      title={options.title ?? route.name}
      onBack={back ? navigation.goBack : undefined}
      right={options.headerRight?.({ canGoBack: !!back })}
      topInset={insets.top}
    />
  );
}
