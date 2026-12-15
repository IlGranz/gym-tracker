import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs, type BottomTabBarProps } from 'expo-router/js-tabs';
import { ComponentProps, Fragment } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppHeader } from '../../components/AppHeader';
import { C, useAppTheme } from '../../lib/theme';
import { QFloatingTabBar, useQTransitions, type QTabItem } from 'quiete';

type IconName = ComponentProps<typeof Ionicons>['name'];

/** Tab icons, by route name: the same Ionicons the app has always used. */
const ICONS: Record<string, IconName> = {
  index: 'barbell-outline',
  storico: 'calendar-outline',
  record: 'trophy-outline',
  misure: 'body-outline',
  altro: 'settings-outline',
};

/** The Quiete fluid tab bar, floating over the page: the screens scroll behind and around the
 *  oval, and leave qTabBarSpace() at their bottom so their last row clears it. */
function QuieteTabBar({ state, descriptors, emitter, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const items: QTabItem[] = state.routes.map((route) => ({
    label: descriptors[route.key].options.title ?? route.name,
    icon: (color, size) => <Ionicons name={ICONS[route.name] ?? 'ellipse-outline'} color={color} size={size} />,
  }));
  return (
    <QFloatingTabBar
      iconOnly
      bottomInset={insets.bottom}
      items={items}
      index={state.index}
      onChange={(i) => {
        const route = state.routes[i];
        const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
        if (!event.defaultPrevented) navigateToTab(route.key);
      }}
    />
  );
}

export default function TabsLayout() {
  const themeName = useAppTheme();
  const { tabs } = useQTransitions();
  // Quiete's tab move cross-fades the two pages, so for half a second the cards of both show on
  // top of each other. Here the old page is gone by the halfway point and the new one only
  // appears after it: same move and timing, no overlap.
  const sceneStyleInterpolator = (props: Parameters<typeof tabs.sceneStyleInterpolator>[0]) => {
    const base = tabs.sceneStyleInterpolator(props);
    const progress = props.current.progress;
    return {
      sceneStyle: {
        ...base.sceneStyle,
        opacity: progress.interpolate({ inputRange: [-1, -0.5, 0, 0.5, 1], outputRange: [0, 0, 1, 0, 0] }),
      },
    };
  };
  return (
    <Tabs
      tabBar={(props) => <QuieteTabBar {...props} />}
      // A new theme remounts the tabs so their styles are read again, all but Altro: the theme
      // is picked there, and the screen redraws itself without losing its scroll position.
      screenLayout={({ route, children }) =>
        route.name === 'altro' ? children : <Fragment key={themeName}>{children}</Fragment>
      }
      screenOptions={{
        ...tabs,
        sceneStyleInterpolator,
        // The same Quiete top bar as the stack screens, without the back circle.
        header: (props) => <AppHeader {...props} />,
        headerTransparent: true,
        sceneStyle: { backgroundColor: C.bg },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Allenamento' }} />
      <Tabs.Screen name="storico" options={{ title: 'Storico' }} />
      <Tabs.Screen name="record" options={{ title: 'Record' }} />
      <Tabs.Screen name="misure" options={{ title: 'Misure' }} />
      <Tabs.Screen name="altro" options={{ title: 'Altro' }} />
    </Tabs>
  );
}
