import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  type LayoutChangeEvent,
  Modal,
  Platform,
  Pressable,
  type PressableProps,
  ScrollView,
  type StyleProp,
  Switch,
  Text,
  TextInput,
  type TextInputProps,
  type TextStyle,
  View,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { font, type Palette, radius, SCREEN_MARGIN, softShadow, spacing, type, usePalette } from './theme';

export type IconName = React.ComponentProps<typeof Ionicons>['name'];

const NATIVE_DRIVER = Platform.OS !== 'web';
const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

// ---------- Motion ----------

/**
 * Pressable with a gentle scale-down on press. Used by every tappable
 * surface so press feedback feels the same everywhere.
 */
export function PressableScale({
  children,
  style,
  scaleTo = 0.97,
  disabled,
  onPressIn,
  onPressOut,
  ...rest
}: Omit<PressableProps, 'style' | 'children'> & { children: React.ReactNode; style?: StyleProp<ViewStyle>; scaleTo?: number }) {
  const scale = useRef(new Animated.Value(1)).current;
  const to = (v: number) => Animated.spring(scale, { toValue: v, useNativeDriver: NATIVE_DRIVER, speed: 40, bounciness: 0 }).start();
  return (
    <AnimatedPressable
      {...rest}
      disabled={disabled}
      onPressIn={(e) => {
        if (!disabled) to(scaleTo);
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        to(1);
        onPressOut?.(e);
      }}
      style={[style, { transform: [{ scale }] }]}
    >
      {children}
    </AnimatedPressable>
  );
}

/** Fades and lifts its children in once, for soft screen and card entrances. */
export function FadeIn({ children, delay = 0, style }: { children: React.ReactNode; delay?: number; style?: StyleProp<ViewStyle> }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(v, { toValue: 1, duration: 320, delay, easing: Easing.out(Easing.cubic), useNativeDriver: NATIVE_DRIVER }).start();
  }, [v, delay]);
  return (
    <Animated.View style={[style, { opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }] }]}>{children}</Animated.View>
  );
}

// ---------- Layout ----------

export function Screen({
  children,
  scroll = true,
  padded = true,
  edges = ['top'],
  footer,
  contentStyle,
}: {
  children: React.ReactNode;
  scroll?: boolean;
  padded?: boolean;
  edges?: ('top' | 'bottom')[];
  footer?: React.ReactNode;
  contentStyle?: ViewStyle;
}) {
  const p = usePalette();
  const insets = useSafeAreaInsets();
  const content: ViewStyle = padded ? { paddingHorizontal: SCREEN_MARGIN, paddingTop: spacing.xl, paddingBottom: footer ? spacing.xl : spacing.xxxl } : {};
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: p.bg }} edges={edges}>
      {scroll ? (
        <ScrollView contentContainerStyle={[content, contentStyle]} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          {children}
        </ScrollView>
      ) : (
        <View style={[{ flex: 1 }, content, contentStyle]}>{children}</View>
      )}
      {footer ? (
        <View
          style={{
            paddingHorizontal: SCREEN_MARGIN,
            paddingTop: spacing.md,
            paddingBottom: edges.includes('bottom') ? spacing.lg : Math.max(insets.bottom, spacing.lg),
            backgroundColor: p.bg,
          }}
        >
          {footer}
        </View>
      ) : null}
    </SafeAreaView>
  );
}

/** Large, centred screen heading with an optional supporting line. */
export function Title({ children, subtitle, align = 'center', size = 'title' }: { children: React.ReactNode; subtitle?: string; align?: 'center' | 'left'; size?: 'display' | 'title' | 'h2' }) {
  const p = usePalette();
  return (
    <View style={{ marginBottom: spacing.xl, alignItems: align === 'center' ? 'center' : 'flex-start' }}>
      <Text accessibilityRole="header" style={[type[size], { color: p.text, textAlign: align }]}>
        {children}
      </Text>
      {subtitle ? <Text style={[type.body, { fontFamily: font.bold, color: p.textSecondary, marginTop: spacing.sm, textAlign: align, lineHeight: 24 }]}>{subtitle}</Text> : null}
    </View>
  );
}

export function SectionHeader({ title, action }: { title: string; action?: React.ReactNode }) {
  const p = usePalette();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.xl, marginBottom: spacing.md, minHeight: 28 }}>
      <Text accessibilityRole="header" style={[type.label, { color: p.text }]}>
        {title}
      </Text>
      {action}
    </View>
  );
}

/** Small uppercase overline, e.g. "THIS WEEK". */
export function Overline({ children, style }: { children: React.ReactNode; style?: StyleProp<TextStyle> }) {
  const p = usePalette();
  return <Text style={[type.caption, { color: p.textSecondary, textTransform: 'uppercase' }, style]}>{children}</Text>;
}

export function Card({ children, style, onPress, accessibilityLabel }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void; accessibilityLabel?: string }) {
  const p = usePalette();
  const base: ViewStyle = { backgroundColor: p.surface, borderRadius: radius.lg, padding: spacing.xl - 4, ...softShadow(p) };
  if (!onPress) return <View style={[base, style]}>{children}</View>;
  return (
    <PressableScale accessibilityRole="button" accessibilityLabel={accessibilityLabel} onPress={onPress} scaleTo={0.985} style={[base, style]}>
      {children}
    </PressableScale>
  );
}

/** A card of rows separated by hairline dividers (settings-style list). */
export function ListGroup({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const p = usePalette();
  const items = React.Children.toArray(children).filter(Boolean);
  return (
    <Card style={[{ paddingVertical: spacing.xs, paddingHorizontal: spacing.xl - 4 }, style]}>
      {items.map((child, i) => (
        <View key={i} style={i > 0 ? { borderTopWidth: 1, borderColor: p.divider } : undefined}>
          {child}
        </View>
      ))}
    </Card>
  );
}

export function Row({ children, style, gap = spacing.sm }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; gap?: number }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, style]}>{children}</View>;
}

export function Divider() {
  const p = usePalette();
  return <View style={{ height: 1, backgroundColor: p.divider, marginVertical: spacing.md }} />;
}

// ---------- Text ----------

export function Body({ children, muted, small, style, numberOfLines }: { children: React.ReactNode; muted?: boolean; small?: boolean; style?: StyleProp<TextStyle>; numberOfLines?: number }) {
  const p = usePalette();
  return (
    <Text numberOfLines={numberOfLines} style={[small ? type.small : type.body, { color: muted ? p.textSecondary : p.text }, style]}>
      {children}
    </Text>
  );
}

// ---------- Controls ----------

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

export function Button({
  label,
  onPress,
  variant = 'primary',
  icon,
  disabled,
  loading,
  style,
  size = 'lg',
  accessibilityHint,
}: {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  icon?: IconName;
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
  size?: 'lg' | 'sm';
  accessibilityHint?: string;
}) {
  const p = usePalette();
  const off = !!disabled || !!loading;
  const c = buttonColours(p, variant, !!disabled);
  const small = size === 'sm';
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: off, busy: !!loading }}
      disabled={off}
      onPress={onPress}
      style={[
        {
          minHeight: small ? 40 : 58,
          paddingHorizontal: small ? spacing.lg : spacing.xl,
          borderRadius: radius.pill,
          alignItems: 'center',
          justifyContent: 'center',
          flexDirection: 'row',
          gap: spacing.sm,
          backgroundColor: c.bg,
          borderWidth: c.border ? 1.5 : 0,
          borderColor: c.border ?? 'transparent',
        },
        style,
      ]}
    >
      {loading ? <ActivityIndicator color={c.fg} /> : icon ? <Ionicons name={icon} size={small ? 16 : 19} color={c.fg} /> : null}
      <Text numberOfLines={1} style={[small ? { ...type.small, fontFamily: font.extrabold } : type.button, { color: c.fg }]}>
        {label}
      </Text>
    </PressableScale>
  );
}

function buttonColours(p: Palette, v: ButtonVariant, disabled: boolean): { bg: string; fg: string; border?: string } {
  if (disabled && (v === 'primary' || v === 'danger')) return { bg: p.disabledBg, fg: p.disabledText };
  if (disabled) return { bg: 'transparent', fg: p.disabledText, border: v === 'secondary' ? p.border : undefined };
  switch (v) {
    case 'primary':
      return { bg: p.accent, fg: p.accentText };
    case 'danger':
      return { bg: p.danger, fg: '#FFFFFF' };
    case 'secondary':
      return { bg: p.surface, fg: p.text, border: p.border };
    default:
      return { bg: 'transparent', fg: p.text };
  }
}

/** Bold text link with an optional trailing chevron, e.g. "Manage modes ›". */
export function LinkButton({ label, onPress, chevron, muted, icon, style }: { label: string; onPress: () => void; chevron?: boolean; muted?: boolean; icon?: IconName; style?: StyleProp<ViewStyle> }) {
  const p = usePalette();
  const colour = muted ? p.textSecondary : p.text;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} hitSlop={10} onPress={onPress} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'center', paddingVertical: spacing.sm, opacity: pressed ? 0.55 : 1 }, style]}>
      {icon ? <Ionicons name={icon} size={16} color={colour} /> : null}
      <Text style={[type.label, { color: colour, fontSize: 16 }]}>{label}</Text>
      {chevron ? <Ionicons name="chevron-forward" size={15} color={colour} /> : null}
    </Pressable>
  );
}

export function IconButton({ icon, onPress, label, colour, size = 20 }: { icon: IconName; onPress: () => void; label: string; colour?: string; size?: number }) {
  const p = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={10}
      onPress={onPress}
      style={({ pressed }) => ({ padding: 8, borderRadius: radius.pill, opacity: pressed ? 0.5 : 1 })}
    >
      <Ionicons name={icon} size={size} color={colour ?? p.textSecondary} />
    </Pressable>
  );
}

/** Round back button used in every stack header. */
export function BackButton({ onPress }: { onPress?: () => void }) {
  const p = usePalette();
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel="Back"
      hitSlop={8}
      onPress={onPress ?? (() => router.back())}
      style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: p.surfaceAlt, alignItems: 'center', justifyContent: 'center' }}
    >
      <Ionicons name="arrow-back" size={22} color={p.text} />
    </PressableScale>
  );
}

/**
 * Press-and-hold control for activating or ending a mode. The action fires
 * only after the full hold, with haptic confirmation, so a stray tap never
 * starts or stops a session.
 */
export function HoldButton({
  label,
  holdingLabel = 'Keep holding…',
  onComplete,
  variant = 'soft',
  durationMs = 1500,
  disabled,
  accessibilityHint,
}: {
  label: string;
  holdingLabel?: string;
  onComplete: () => void;
  /** soft: light pill with a white hairline (start). solid: dark pill (end). */
  variant?: 'soft' | 'solid';
  /** @deprecated Mode colours are no longer used for controls. */
  colour?: string;
  durationMs?: number;
  disabled?: boolean;
  accessibilityHint?: string;
}) {
  const p = usePalette();
  const progress = useRef(new Animated.Value(0)).current;
  const [holding, setHolding] = useState(false);
  const solid = variant === 'solid';
  const bg = solid ? p.accent : p.surface;
  const fg = solid ? p.accentText : p.text;
  const fill = solid ? 'rgba(255,255,255,0.16)' : p.scheme === 'dark' ? 'rgba(240,235,234,0.12)' : 'rgba(36,35,35,0.10)';

  const start = () => {
    if (disabled) return;
    setHolding(true);
    void Haptics.selectionAsync().catch(() => undefined);
    Animated.timing(progress, { toValue: 1, duration: durationMs, easing: Easing.linear, useNativeDriver: false }).start(({ finished }) => {
      setHolding(false);
      progress.setValue(0);
      if (finished) {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
        onComplete();
      }
    });
  };
  const cancel = () => {
    progress.stopAnimation();
    Animated.timing(progress, { toValue: 0, duration: 180, useNativeDriver: false }).start();
    setHolding(false);
  };

  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint ?? 'Press and hold to confirm. Screen reader users can double-tap and hold, or use the alternative action.'}
      accessibilityActions={[{ name: 'activate', label }]}
      onAccessibilityAction={() => onComplete()}
      accessibilityState={{ disabled: !!disabled }}
      onPressIn={start}
      onPressOut={cancel}
      disabled={disabled}
      scaleTo={0.98}
      style={{
        borderRadius: radius.pill,
        overflow: 'hidden',
        backgroundColor: disabled ? p.disabledBg : bg,
        borderWidth: solid ? 0 : 1.5,
        borderColor: p.border,
        ...(solid ? null : softShadow(p)),
      }}
    >
      <Animated.View
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          bottom: 0,
          backgroundColor: fill,
          width: progress.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }),
        }}
      />
      <View style={{ minHeight: 64, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.xl }}>
        <Text style={[type.button, { fontSize: 18, color: disabled ? p.disabledText : fg }]}>{holding ? holdingLabel : label}</Text>
      </View>
    </PressableScale>
  );
}

export function Chip({ label, selected, onPress, icon }: { label: string; selected?: boolean; onPress?: () => void; icon?: IconName; colour?: string }) {
  const p = usePalette();
  const bg = selected ? p.accent : p.surface;
  const fg = selected ? p.accentText : p.text;
  return (
    <PressableScale
      accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityState={{ selected: !!selected }}
      onPress={onPress}
      scaleTo={0.95}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16, minHeight: 40, borderRadius: radius.pill, backgroundColor: bg }}
    >
      {icon ? <Ionicons name={icon} size={14} color={fg} /> : null}
      <Text style={[type.small, { color: fg, fontFamily: font.extrabold }]}>{label}</Text>
    </PressableScale>
  );
}

export function Badge({ label, tone = 'neutral', icon }: { label: string; tone?: 'neutral' | 'success' | 'warning' | 'danger' | 'simulated' | 'info'; icon?: IconName }) {
  const p = usePalette();
  const fg = { neutral: p.textSecondary, success: p.success, warning: p.warning, danger: p.danger, simulated: p.simulated, info: p.text }[tone];
  const bg = p.scheme === 'dark' ? 'rgba(240,235,234,0.07)' : 'rgba(36,35,35,0.06)';
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill, backgroundColor: bg, alignSelf: 'flex-start' }}>
      {icon ? <Ionicons name={icon} size={12} color={fg} /> : null}
      <Text style={[type.small, { fontSize: 12, lineHeight: 16, fontFamily: font.extrabold, color: fg }]}>{label}</Text>
    </View>
  );
}

/** Always-visible label for anything driven by the development simulator. */
export function SimulatedBanner({ text }: { text?: string }) {
  const p = usePalette();
  return (
    <View accessibilityRole="alert" style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start', backgroundColor: p.surface, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderRadius: radius.md, marginBottom: spacing.lg }}>
      <Ionicons name="flask-outline" size={16} color={p.textSecondary} style={{ marginTop: 2 }} />
      <Text style={[type.small, { color: p.textSecondary, flex: 1 }]}>{text ?? 'Development simulator: nothing is actually blocked on this device.'}</Text>
    </View>
  );
}

/** Small pill that labels simulated behaviour without shouting. */
export function SimulatedPill({ text = 'Simulator · nothing is blocked' }: { text?: string }) {
  const p = usePalette();
  return (
    <View accessibilityRole="text" style={{ flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'center', paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.pill, backgroundColor: p.scheme === 'dark' ? 'rgba(240,235,234,0.06)' : 'rgba(36,35,35,0.05)' }}>
      <Ionicons name="flask-outline" size={13} color={p.textSecondary} />
      <Text style={[type.small, { fontSize: 13, lineHeight: 17, color: p.textSecondary }]}>{text}</Text>
    </View>
  );
}

export function Banner({ tone, text, icon, action }: { tone: 'warning' | 'danger' | 'success' | 'info'; text: string; icon?: IconName; action?: React.ReactNode }) {
  const p = usePalette();
  const map = {
    warning: [p.warning, 'alert-circle-outline'],
    danger: [p.danger, 'alert-circle-outline'],
    success: [p.success, 'checkmark-circle-outline'],
    info: [p.textSecondary, 'information-circle-outline'],
  } as const;
  const [fg, defIcon] = map[tone];
  return (
    <View
      accessibilityRole={tone === 'danger' ? 'alert' : undefined}
      style={{ backgroundColor: p.surface, paddingHorizontal: spacing.lg, paddingVertical: spacing.lg - 2, borderRadius: radius.lg, marginBottom: spacing.lg, gap: spacing.md, ...softShadow(p) }}
    >
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
        <Ionicons name={icon ?? (defIcon as IconName)} size={18} color={fg} style={{ marginTop: 1 }} />
        <Text style={[type.small, { color: tone === 'info' ? p.textSecondary : fg, flex: 1 }]}>{text}</Text>
      </View>
      {action}
    </View>
  );
}

export function TextField({ label, error, hint, ...props }: TextInputProps & { label: string; error?: string | null; hint?: string }) {
  const p = usePalette();
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ marginBottom: spacing.lg }}>
      <Text style={[type.label, { fontSize: 15, color: p.text, marginBottom: spacing.sm }]}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={p.textMuted}
        {...props}
        onFocus={(e) => {
          setFocused(true);
          props.onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          props.onBlur?.(e);
        }}
        style={[
          type.body,
          {
            color: p.text,
            backgroundColor: p.surface,
            borderWidth: 1.5,
            borderColor: error ? p.danger : focused ? p.border : 'transparent',
            borderRadius: radius.md + 4,
            paddingHorizontal: spacing.lg + 2,
            minHeight: 56,
            paddingVertical: props.multiline ? spacing.md + 2 : 0,
          },
          Platform.OS === 'web' ? ({ outlineWidth: 0 } as TextStyle) : null,
          props.style,
        ]}
      />
      {error ? <Text style={[type.small, { color: p.danger, marginTop: 6 }]}>{error}</Text> : hint ? <Text style={[type.small, { color: p.textSecondary, marginTop: 6 }]}>{hint}</Text> : null}
    </View>
  );
}

/** Pill search input with a leading magnifier. */
export function SearchField({ value, onChange, placeholder, style }: { value: string; onChange: (v: string) => void; placeholder: string; style?: StyleProp<ViewStyle> }) {
  const p = usePalette();
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: p.surface, borderRadius: radius.pill, paddingHorizontal: spacing.lg + 4, minHeight: 56 }, style]}>
      <Ionicons name="search" size={20} color={p.textSecondary} />
      <TextInput
        accessibilityLabel={placeholder}
        placeholder={placeholder}
        placeholderTextColor={p.textSecondary}
        value={value}
        onChangeText={onChange}
        autoCapitalize="none"
        style={[type.body, { flex: 1, color: p.text, fontFamily: font.bold, minHeight: 52 }, Platform.OS === 'web' ? ({ outlineWidth: 0 } as TextStyle) : null]}
      />
      {value ? <IconButton icon="close-circle" label="Clear search" onPress={() => onChange('')} size={18} /> : null}
    </View>
  );
}

export function Toggle({ value, onValueChange, disabled, label }: { value: boolean; onValueChange: (v: boolean) => void; disabled?: boolean; label: string }) {
  const p = usePalette();
  return (
    <Switch
      accessibilityLabel={label}
      value={value}
      onValueChange={onValueChange}
      disabled={disabled}
      trackColor={{ true: p.accent, false: p.disabledBg }}
      thumbColor={p.scheme === 'dark' && value ? p.bg : '#FFFFFF'}
      {...(Platform.OS === 'web' ? ({ activeThumbColor: p.scheme === 'dark' ? p.bg : '#FFFFFF' } as object) : null)}
      ios_backgroundColor={p.disabledBg}
    />
  );
}

export function ToggleRow({ label, description, value, onValueChange, disabled }: { label: string; description?: string; value: boolean; onValueChange: (v: boolean) => void; disabled?: boolean }) {
  const p = usePalette();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.lg, paddingVertical: spacing.sm, opacity: disabled ? 0.55 : 1 }}>
      <View style={{ flex: 1 }}>
        <Text style={[type.h3, { color: p.text }]}>{label}</Text>
        {description ? <Text style={[type.small, { color: p.textSecondary, marginTop: 4 }]}>{description}</Text> : null}
      </View>
      <Toggle label={label} value={value} onValueChange={onValueChange} disabled={disabled} />
    </View>
  );
}

/** Square check indicator (permissions, app picker). */
export function Checkbox({ checked, locked }: { checked: boolean; locked?: boolean }) {
  const p = usePalette();
  if (locked) return <Ionicons name="lock-closed" size={18} color={p.textMuted} />;
  return (
    <View
      style={{
        width: 26,
        height: 26,
        borderRadius: 6,
        borderWidth: checked ? 0 : 1.5,
        borderColor: p.textMuted,
        backgroundColor: checked ? p.accent : 'transparent',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {checked ? <Ionicons name="checkmark" size={18} color={p.accentText} /> : null}
    </View>
  );
}

/** Round radio indicator. */
export function Radio({ checked }: { checked: boolean }) {
  const p = usePalette();
  return (
    <View style={{ width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, borderColor: checked ? p.text : p.textSecondary, alignItems: 'center', justifyContent: 'center' }}>
      {checked ? <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: p.text }} /> : null}
    </View>
  );
}

export function ListRow({ icon, label, value, onPress, danger, description }: { icon?: IconName; label: string; value?: string; onPress?: () => void; danger?: boolean; description?: string }) {
  const p = usePalette();
  const fg = danger ? p.danger : p.text;
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : 'text'}
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: spacing.lg, minHeight: 64, paddingVertical: spacing.md, opacity: pressed ? 0.6 : 1 })}
    >
      {icon ? <Ionicons name={icon} size={21} color={fg} /> : null}
      <View style={{ flex: 1 }}>
        <Text style={[type.h3, { fontSize: 17, color: fg }]}>{label}</Text>
        {description ? <Text style={[type.small, { color: p.textSecondary, marginTop: 2 }]}>{description}</Text> : null}
      </View>
      {value ? <Text style={[type.small, { fontSize: 16, fontFamily: font.extrabold, color: p.textSecondary }]}>{value}</Text> : null}
      {onPress ? (
        <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: p.surfaceAlt, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="chevron-forward" size={15} color={p.text} />
        </View>
      ) : null}
    </Pressable>
  );
}

/** Underlined segmented tabs, e.g. SCHEDULES / MODES. */
export function SegmentedTabs<K extends string>({ tabs, value, onChange }: { tabs: { key: K; label: string }[]; value: K; onChange: (k: K) => void }) {
  const p = usePalette();
  const [w, setW] = useState(0);
  const index = Math.max(0, tabs.findIndex((t) => t.key === value));
  const x = useRef(new Animated.Value(index)).current;
  useEffect(() => {
    Animated.spring(x, { toValue: index, useNativeDriver: NATIVE_DRIVER, speed: 18, bounciness: 0 }).start();
  }, [index, x]);
  const seg = w / tabs.length;
  return (
    <View accessibilityRole="tablist" onLayout={(e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width)} style={{ borderBottomWidth: 1, borderColor: p.divider, marginBottom: spacing.xl }}>
      <View style={{ flexDirection: 'row' }}>
        {tabs.map((t) => {
          const on = t.key === value;
          return (
            <Pressable key={t.key} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => onChange(t.key)} style={{ flex: 1, alignItems: 'center', paddingVertical: spacing.lg }}>
              <Text style={[type.label, { letterSpacing: 0.4, textTransform: 'uppercase', color: on ? p.text : p.textSecondary }]}>{t.label}</Text>
            </Pressable>
          );
        })}
      </View>
      {w > 0 ? (
        <Animated.View
          style={{
            position: 'absolute',
            bottom: -1.5,
            left: 0,
            width: seg,
            height: 3,
            borderRadius: 2,
            backgroundColor: p.text,
            transform: [{ translateX: x.interpolate({ inputRange: [0, Math.max(1, tabs.length - 1)], outputRange: [0, seg * Math.max(1, tabs.length - 1)] }) }],
          }}
        />
      ) : null}
    </View>
  );
}

// ---------- Mode visuals ----------

/**
 * Monochrome mode glyph. The mode's own colour survives as a small dot so
 * users can still tell modes apart without colourful tiles everywhere.
 */
export function ModeIcon({ icon, colour, size = 44 }: { icon: string; colour: string; size?: number }) {
  const p = usePalette();
  const dot = Math.max(8, Math.round(size * 0.2));
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no"
      style={{ width: size, height: size, borderRadius: size * 0.34, backgroundColor: p.scheme === 'dark' ? 'rgba(240,235,234,0.07)' : 'rgba(36,35,35,0.06)', alignItems: 'center', justifyContent: 'center' }}
    >
      <Ionicons name={icon as IconName} size={size * 0.46} color={p.text} />
      <View style={{ position: 'absolute', right: size * 0.1, top: size * 0.1, width: dot, height: dot, borderRadius: dot / 2, backgroundColor: colour, borderWidth: 2, borderColor: p.surface }} />
    </View>
  );
}

// ---------- States ----------

export function LoadingView({ label = 'Loading…' }: { label?: string }) {
  const p = usePalette();
  return (
    <View accessibilityLabel={label} style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl, gap: spacing.md, backgroundColor: p.bg }}>
      <ActivityIndicator color={p.text} />
      <Text style={[type.small, { color: p.textSecondary }]}>{label}</Text>
    </View>
  );
}

export function SkeletonCard() {
  const p = usePalette();
  const pulse = useRef(new Animated.Value(0.4)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 700, useNativeDriver: NATIVE_DRIVER }),
        Animated.timing(pulse, { toValue: 0.4, duration: 700, useNativeDriver: NATIVE_DRIVER }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);
  return <Animated.View style={{ height: 76, borderRadius: radius.lg, backgroundColor: p.surface, marginBottom: spacing.md, opacity: pulse }} />;
}

export function EmptyState({ icon, title, body, action }: { icon: IconName; title: string; body: string; action?: React.ReactNode }) {
  const p = usePalette();
  return (
    <FadeIn style={{ alignItems: 'center', paddingVertical: spacing.xxl, paddingHorizontal: spacing.md, gap: spacing.sm }}>
      <View style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: p.surface, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.md, ...softShadow(p) }}>
        <Ionicons name={icon} size={28} color={p.text} />
      </View>
      <Text style={[type.h2, { color: p.text, textAlign: 'center' }]}>{title}</Text>
      <Text style={[type.body, { fontFamily: font.bold, color: p.textSecondary, textAlign: 'center', lineHeight: 23 }]}>{body}</Text>
      {action ? <View style={{ marginTop: spacing.lg, alignSelf: 'stretch' }}>{action}</View> : null}
    </FadeIn>
  );
}

export function ErrorView({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <EmptyState
      icon="cloud-offline-outline"
      title="Something went wrong"
      body={message}
      action={onRetry ? <Button label="Try again" onPress={onRetry} variant="secondary" /> : undefined}
    />
  );
}

// ---------- Confirmation ----------

export interface ConfirmOptions {
  title: string;
  body: string;
  confirmLabel: string;
  destructive?: boolean;
  bullets?: string[];
}

/** Cross-platform confirmation sheet (works on iOS, Android and web). */
export function useConfirm(): [React.ReactNode, (o: ConfirmOptions) => Promise<boolean>] {
  const p = usePalette();
  const insets = useSafeAreaInsets();
  const [opts, setOpts] = useState<ConfirmOptions | null>(null);
  const resolver = useRef<((v: boolean) => void) | null>(null);
  const ask = (o: ConfirmOptions) =>
    new Promise<boolean>((resolve) => {
      resolver.current = resolve;
      setOpts(o);
    });
  const close = (v: boolean) => {
    resolver.current?.(v);
    resolver.current = null;
    setOpts(null);
  };
  const node = (
    <Modal visible={!!opts} transparent animationType="fade" onRequestClose={() => close(false)}>
      <Pressable accessibilityLabel="Dismiss" onPress={() => close(false)} style={{ flex: 1, backgroundColor: p.backdrop, justifyContent: 'flex-end' }}>
        <Pressable
          onPress={() => undefined}
          style={{
            backgroundColor: p.bg,
            borderTopLeftRadius: radius.sheet,
            borderTopRightRadius: radius.sheet,
            paddingHorizontal: SCREEN_MARGIN,
            paddingTop: spacing.md,
            paddingBottom: Math.max(insets.bottom, spacing.lg),
            gap: spacing.md,
            ...softShadow(p, 2),
          }}
        >
          <View style={{ alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: p.disabledBg, marginBottom: spacing.md }} />
          <Text accessibilityRole="header" style={[type.h2, { color: p.text, textAlign: 'center' }]}>
            {opts?.title}
          </Text>
          <Text style={[type.body, { fontFamily: font.bold, color: p.textSecondary, textAlign: 'center', lineHeight: 23 }]}>{opts?.body}</Text>
          {opts?.bullets?.length ? (
            <View style={{ backgroundColor: p.surface, borderRadius: radius.lg, padding: spacing.lg, gap: spacing.sm, marginTop: spacing.xs }}>
              {opts.bullets.map((b) => (
                <View key={b} style={{ flexDirection: 'row', gap: 10 }}>
                  <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: p.textSecondary, marginTop: 8 }} />
                  <Text style={[type.small, { color: p.text, flex: 1 }]}>{b}</Text>
                </View>
              ))}
            </View>
          ) : null}
          <View style={{ height: spacing.sm }} />
          <Button label={opts?.confirmLabel ?? 'Confirm'} variant={opts?.destructive ? 'danger' : 'primary'} onPress={() => close(true)} />
          <Button label="Cancel" variant="ghost" onPress={() => close(false)} />
        </Pressable>
      </Pressable>
    </Modal>
  );
  return [node, ask];
}
