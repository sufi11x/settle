// Motion helpers: spring press feedback, staggered list entrances, count-up numbers,
// a segmented control with a sliding pill. Built on react-native-reanimated.
import { useEffect, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  FadeOut,
  LinearTransition,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

export { Animated, FadeIn, FadeOut, FadeInDown, LinearTransition };

const SPRING = { damping: 16, stiffness: 260, mass: 0.6 };
export const EASE = Easing.bezier(0.22, 1, 0.36, 1); // smooth "ease-out-quint"

// Rows glide in one after another the first time a list appears.
// Build each animation once: re-creating them on every render makes some platforms restart them.
const ROW_ENTER = Array.from({ length: 13 }, (_, i) =>
  FadeInDown.delay(i * 35)
    .duration(380)
    .easing(EASE)
    .withInitialValues({ transform: [{ translateY: 14 }] })
);
export const enterRow = (i = 0) => ROW_ENTER[Math.min(Math.max(i, 0), 12)];
export const rowLayout = LinearTransition.duration(260).easing(EASE);

// Pressable that shrinks slightly and springs back — tactile feedback on every tap.
const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
export function PressScale({ style, children, scaleTo = 0.95, onPressIn, onPressOut, ...rest }) {
  const s = useSharedValue(1);
  const [pressed, setPressed] = useState(false);
  const a = useAnimatedStyle(() => ({ transform: [{ scale: s.value }] }));
  const st = typeof style === 'function' ? style({ pressed }) : style;
  return (
    <AnimatedPressable
      {...rest}
      onPressIn={(e) => {
        setPressed(true);
        s.value = withSpring(scaleTo, SPRING);
        onPressIn && onPressIn(e);
      }}
      onPressOut={(e) => {
        setPressed(false);
        s.value = withSpring(1, SPRING);
        onPressOut && onPressOut(e);
      }}
      style={[st, a]}
    >
      {children}
    </AnimatedPressable>
  );
}

// Numbers roll smoothly to their new value instead of jumping.
export function useCountUp(value, duration = 650) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const start = from.current;
    if (start === value) return;
    let raf;
    const t0 = Date.now();
    const step = () => {
      const p = Math.min(1, (Date.now() - t0) / duration);
      const eased = 1 - Math.pow(1 - p, 4);
      const v = start + (value - start) * eased;
      setShown(v);
      from.current = v;
      if (p < 1) raf = requestAnimationFrame(step);
      else from.current = value;
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return shown;
}

// A small pop each time `trigger` changes (e.g. typing on the keypad).
export function usePop(trigger, amount = 1.06) {
  const s = useSharedValue(1);
  useEffect(() => {
    s.value = withTiming(amount, { duration: 70 }, () => {
      s.value = withSpring(1, SPRING);
    });
  }, [trigger]);
  return useAnimatedStyle(() => ({ transform: [{ scale: s.value }] }));
}

// Segmented control whose highlight slides between options.
export function SlidingSegmented({ options, value, onChange, styles, colors }) {
  const [w, setW] = useState(0);
  const idx = Math.max(0, options.findIndex((o) => o.key === value));
  const x = useSharedValue(idx);
  useEffect(() => {
    x.value = withSpring(idx, { damping: 18, stiffness: 220 });
  }, [idx]);
  const seg = w > 0 ? (w - 8) / options.length : 0;
  const pill = useAnimatedStyle(() => ({ transform: [{ translateX: x.value * seg }], width: seg }));
  return (
    <View style={styles.seg} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      {seg > 0 && <Animated.View style={[styles.segPill, pill]} />}
      {options.map((o) => {
        const on = o.key === value;
        return (
          <Pressable key={o.key} onPress={() => onChange(o.key)} style={styles.segItem}>
            <Text style={[styles.segTxt, on && { color: colors.onAccent }]}>{o.short || o.key}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

// Tab bar dot / icon lift for the active tab.
export function useLift(active) {
  const v = useSharedValue(active ? 1 : 0);
  useEffect(() => {
    v.value = withSpring(active ? 1 : 0, SPRING);
  }, [active]);
  return {
    icon: useAnimatedStyle(() => ({ transform: [{ translateY: interpolate(v.value, [0, 1], [0, -2]) }, { scale: interpolate(v.value, [0, 1], [1, 1.08]) }] })),
    dot: useAnimatedStyle(() => ({ opacity: v.value, transform: [{ scale: v.value }] })),
  };
}
