import { Animated, Platform, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import type { GestureResponderEvent } from 'react-native';
import type { ComponentProps } from 'react';
import type { Tabs } from 'expo-router';

type TabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

/**
 * The shell's tab bar (#738): the navigator's own, rebuilt as what it is on the web, the site's
 * navigation, a link to each destination with the live one marked as the current page. The
 * navigator's bar draws a `tablist` of `tab`s, which a screen reader announces as tabs with
 * panels that are not there, and the role of its container can't be changed.
 *
 * It is laid out as the navigator's bar was, so nothing on screen moves: each item takes an equal
 * share with 5dp of padding, the mark sits in a 31×28 box, and the label is under the mark on a
 * phone and beside it from 768dp, or on a phone on its side. Pressing goes where the navigator's
 * press went: a `tabPress` the screens can listen for, then a move to that destination if it is
 * not the live one. On the live one the press is all there is, and Settings' stack pops on it.
 *
 * Native keeps the navigator's semantics: a tab on Android; on iOS, a button that says its place,
 * as the system's own tab bars do.
 */
export function TabBar({ state, descriptors, navigation, insets }: TabBarProps) {
  const { width, height } = useWindowDimensions();
  const live = state.routes[state.index];
  const liveOptions = live === undefined ? undefined : descriptors[live.key]?.options;
  // A route registered without an entry (`href: null`, Search) is one expo-router hides this way.
  const shown = state.routes.filter(
    (route) =>
      StyleSheet.flatten(descriptors[route.key]?.options.tabBarItemStyle)?.display !== 'none',
  );
  // The navigator's rule: beside on a tablet-wide screen with room for every route at 125dp, or
  // on a phone on its side (which the app's portrait lock leaves to the web).
  const beside = width >= 768 ? state.routes.length * MAX_TAB_WIDTH <= width : width > height;

  return (
    <Animated.View
      role={Platform.OS === 'web' ? 'navigation' : undefined}
      style={[
        styles.bar,
        { paddingHorizontal: Math.max(insets.left, insets.right) },
        liveOptions?.tabBarStyle,
      ]}
    >
      <View style={styles.row}>
        {shown.map((route, index) => {
          const options = descriptors[route.key]?.options ?? {};
          const focused = route.key === live?.key;
          const title = options.title ?? route.name;
          const colour = focused ? options.tabBarActiveTintColor : options.tabBarInactiveTintColor;
          const go = () => {
            const event = navigation.emit({
              type: 'tabPress',
              target: route.key,
              canPreventDefault: true,
            });
            if (!focused && !event.defaultPrevented) {
              navigation.dispatch({
                type: 'NAVIGATE',
                payload: { name: route.name, params: route.params },
                target: state.key,
              });
            }
          };
          return (
            <View key={route.key} style={[styles.item, options.tabBarItemStyle]}>
              <Pressable
                {...semantics(focused, title, index, shown.length, route.name)}
                onPress={(event) => {
                  if (Platform.OS === 'web' && leftToBrowser(event)) return;
                  if (Platform.OS === 'web') event.preventDefault();
                  go();
                }}
                onLongPress={() => navigation.emit({ type: 'tabLongPress', target: route.key })}
                testID={options.tabBarButtonTestID}
                style={[styles.tab, beside ? styles.besideTab : styles.underTab]}
              >
                <View style={styles.mark}>
                  {options.tabBarIcon?.({ focused, color: colour ?? '', size: ICON_SIZE })}
                </View>
                {typeof options.tabBarLabel === 'function'
                  ? options.tabBarLabel({
                      focused,
                      color: colour ?? '',
                      position: beside ? 'beside-icon' : 'below-icon',
                      children: title,
                    })
                  : null}
              </Pressable>
            </View>
          );
        })}
      </View>
    </Animated.View>
  );
}

/** Each platform's own way of saying "this is a destination, and this one is live". */
function semantics(
  focused: boolean,
  title: string,
  index: number,
  count: number,
  name: string,
): object {
  if (Platform.OS === 'web') {
    return {
      role: 'link',
      href: name === 'index' ? '/' : `/${name}`,
      'aria-current': focused ? 'page' : undefined,
    };
  }
  if (Platform.OS === 'ios') {
    return {
      role: 'button',
      'aria-label': `${title}, tab, ${index + 1} of ${count}`,
      'aria-selected': focused,
    };
  }
  return { role: 'tab', 'aria-selected': focused };
}

/** A press the browser keeps: with a modifier key, or not the main button. A new tab, say. */
function leftToBrowser(event: GestureResponderEvent): boolean {
  const click = event as unknown as {
    metaKey?: boolean;
    ctrlKey?: boolean;
    altKey?: boolean;
    shiftKey?: boolean;
    button?: number;
  };
  return (
    click.metaKey === true ||
    click.ctrlKey === true ||
    click.altKey === true ||
    click.shiftKey === true ||
    (click.button !== undefined && click.button !== 0)
  );
}

/** The navigator's measure of a tab on a wide screen. */
const MAX_TAB_WIDTH = 125;
/** The size the navigator hands a tab's mark. */
const ICON_SIZE = 25;

const styles = StyleSheet.create({
  // The navigator's own: a raised bar on Android, which the shell's `tabBarStyle` then dresses.
  bar: { elevation: 8 },
  row: { flex: 1, flexDirection: 'row' },
  item: { flex: 1 },
  tab: {
    flex: 1,
    alignItems: 'center',
    padding: 5,
    ...(Platform.OS === 'web' ? { cursor: 'pointer' } : null),
  },
  underTab: { justifyContent: 'flex-start', flexDirection: 'column' },
  besideTab: { justifyContent: 'center', flexDirection: 'row' },
  mark: { width: 31, height: 28, alignItems: 'center', justifyContent: 'center' },
});
