// Motion helpers: gentle press feedback, staggered list entrances, count-up numbers,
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
  withTiming,
} from 'react-native-reanimated';

export { Animated, FadeIn, FadeOut, FadeInDown, LinearTransition };

// Calm by design: smooth timed easing, no springs or overshoot.
const PRESS_IN = { duration: 90 };
const PRESS_OUT = { duration: 180 };
export const EASE = Easing.bezier(0.22, 1, 0.36, 1); // smooth "ease-out-quint"

// Rows glide in one after another the first time a list appears.
// Build each animation once: re-creating them on every render makes some platforms restart them.
const ROW_ENTER = Array.from({ length: 13 }, (_, i) =>
  FadeInDown.delay(i * 22)
    .duration(280)
    .easing(EASE)
    .withInitialValues({ transform: [{ translateY: 6 }] })
);
export const enterRow = (i = 0) => ROW_ENTER[Math.min(Math.max(i, 0), 12)];
export const rowLayout = LinearTransition.duration(220).easing(EASE);

// Pressable that dims and shrinks a touch while held — quiet feedback on every tap.
const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
export function PressScale({ style, children, scaleTo = 0.97, onPressIn, onPressOut, ...rest }) {
  // whatever a caller asks for, keep the shrink small (0.85 → 0.955, 0.95 → 0.985)
  const target = 1 - (1 - scaleTo) * 0.3;
  const s = useSharedValue(1);
  const [pressed, setPressed] = useState(false);
  const a = useAnimatedStyle(() => ({ transform: [{ scale: s.value }], opacity: interpolate(s.value, [target, 1], [0.85, 1]) }));
  const st = typeof style === 'function' ? style({ pressed }) : style;
  return (
    <AnimatedPressable
      {...rest}
      onPressIn={(e) => {
        setPressed(true);
        s.value = withTiming(target, PRESS_IN);
        onPressIn && onPressIn(e);
      }}
      onPressOut={(e) => {
        setPressed(false);
        s.value = withTiming(1, PRESS_OUT);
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
export function usePop(trigger, amount = 1.02) {
  const s = useSharedValue(1);
  useEffect(() => {
    s.value = withTiming(amount, { duration: 60 }, () => {
      s.value = withTiming(1, { duration: 140 });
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
    x.value = withTiming(idx, { duration: 220, easing: EASE });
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
    v.value = withTiming(active ? 1 : 0, { duration: 200, easing: EASE });
  }, [active]);
  return {
    icon: useAnimatedStyle(() => ({ transform: [{ translateY: interpolate(v.value, [0, 1], [0, -1]) }, { scale: interpolate(v.value, [0, 1], [1, 1.03]) }] })),
    dot: useAnimatedStyle(() => ({ opacity: v.value, transform: [{ scale: interpolate(v.value, [0, 1], [0.6, 1]) }] })),
  };
}
