import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  type TextInputProps,
  View,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { onColour, type Palette, radius, spacing, type, usePalette, withAlpha } from './theme';

export type IconName = React.ComponentProps<typeof Ionicons>['name'];

// ---------- Layout ----------

export function Screen({
  children,
  scroll = true,
  padded = true,
  edges = ['top'],
  footer,
}: {
  children: React.ReactNode;
  scroll?: boolean;
  padded?: boolean;
  edges?: ('top' | 'bottom')[];
  footer?: React.ReactNode;
}) {
  const p = usePalette();
  const content = padded ? { padding: spacing.lg, paddingBottom: spacing.xxl * 2 } : undefined;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: p.bg }} edges={edges}>
      {scroll ? (
        <ScrollView contentContainerStyle={content} keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
      ) : (
        <View style={[{ flex: 1 }, content]}>{children}</View>
      )}
      {footer ? (
        <View style={{ padding: spacing.lg, borderTopWidth: StyleSheet.hairlineWidth, borderColor: p.border, backgroundColor: p.surface }}>
          {footer}
        </View>
      ) : null}
    </SafeAreaView>
  );
}

export function Title({ children, subtitle }: { children: React.ReactNode; subtitle?: string }) {
  const p = usePalette();
  return (
    <View style={{ marginBottom: spacing.lg }}>
      <Text accessibilityRole="header" style={[type.title, { color: p.text }]}>
        {children}
      </Text>
      {subtitle ? <Text style={[type.body, { color: p.textSecondary, marginTop: 4 }]}>{subtitle}</Text> : null}
    </View>
  );
}

export function SectionHeader({ title, action }: { title: string; action?: React.ReactNode }) {
  const p = usePalette();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.xl, marginBottom: spacing.sm }}>
      <Text accessibilityRole="header" style={[type.caption, { color: p.textMuted, textTransform: 'uppercase' }]}>
        {title}
      </Text>
      {action}
    </View>
  );
}

export function Card({ children, style, onPress, accessibilityLabel }: { children: React.ReactNode; style?: ViewStyle; onPress?: () => void; accessibilityLabel?: string }) {
  const p = usePalette();
  const base: ViewStyle = {
    backgroundColor: p.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: p.border,
  };
  if (!onPress) return <View style={[base, style]}>{children}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={({ pressed }) => [base, style, pressed && { opacity: 0.85, transform: [{ scale: 0.99 }] }]}
    >
      {children}
    </Pressable>
  );
}

export function Row({ children, style, gap = spacing.sm }: { children: React.ReactNode; style?: ViewStyle; gap?: number }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, style]}>{children}</View>;
}

export function Divider() {
  const p = usePalette();
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: p.border, marginVertical: spacing.md }} />;
}

// ---------- Text ----------

export function Body({ children, muted, small, style, numberOfLines }: { children: React.ReactNode; muted?: boolean; small?: boolean; style?: object; numberOfLines?: number }) {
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
  accessibilityHint,
}: {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  icon?: IconName;
  disabled?: boolean;
  loading?: boolean;
  style?: ViewStyle;
  accessibilityHint?: string;
}) {
  const p = usePalette();
  const colours = buttonColours(p, variant);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!disabled || !!loading, busy: !!loading }}
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => [
        {
          minHeight: 48,
          paddingHorizontal: spacing.lg,
          borderRadius: radius.md,
          alignItems: 'center',
          justifyContent: 'center',
          flexDirection: 'row',
          gap: spacing.sm,
          backgroundColor: colours.bg,
          borderWidth: variant === 'secondary' ? 1 : 0,
          borderColor: p.border,
          opacity: disabled ? 0.45 : pressed ? 0.8 : 1,
        },
        style,
      ]}
    >
      {loading ? <ActivityIndicator color={colours.fg} /> : icon ? <Ionicons name={icon} size={18} color={colours.fg} /> : null}
      <Text style={[type.h3, { color: colours.fg }]}>{label}</Text>
    </Pressable>
  );
}

function buttonColours(p: Palette, v: ButtonVariant) {
  switch (v) {
    case 'primary':
      return { bg: p.accent, fg: p.accentText };
    case 'danger':
      return { bg: p.danger, fg: '#FFFFFF' };
    case 'secondary':
      return { bg: p.surface, fg: p.text };
    default:
      return { bg: 'transparent', fg: p.text };
  }
}

export function IconButton({ icon, onPress, label, colour }: { icon: IconName; onPress: () => void; label: string; colour?: string }) {
  const p = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={10}
      onPress={onPress}
      style={({ pressed }) => ({ padding: 8, borderRadius: radius.pill, opacity: pressed ? 0.6 : 1 })}
    >
      <Ionicons name={icon} size={20} color={colour ?? p.textSecondary} />
    </Pressable>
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
  colour,
  durationMs = 1500,
  disabled,
  accessibilityHint,
}: {
  label: string;
  holdingLabel?: string;
  onComplete: () => void;
  colour: string;
  durationMs?: number;
  disabled?: boolean;
  accessibilityHint?: string;
}) {
  const progress = useRef(new Animated.Value(0)).current;
  const [holding, setHolding] = useState(false);
  const fg = onColour(colour);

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
    progress.setValue(0);
    setHolding(false);
  };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint ?? 'Press and hold to confirm. Screen reader users can double-tap and hold, or use the alternative action.'}
      accessibilityActions={[{ name: 'activate', label }]}
      onAccessibilityAction={() => onComplete()}
      accessibilityState={{ disabled: !!disabled }}
      onPressIn={start}
      onPressOut={cancel}
      disabled={disabled}
      style={{ borderRadius: radius.lg, overflow: 'hidden', backgroundColor: withAlpha(colour, 0.35), opacity: disabled ? 0.45 : 1 }}
    >
      <Animated.View
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          bottom: 0,
          backgroundColor: colour,
          width: progress.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }),
        }}
      />
      <View style={{ minHeight: 60, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 }}>
        <Ionicons name="finger-print" size={20} color={fg} />
        <Text style={[type.h3, { color: fg }]}>{holding ? holdingLabel : label}</Text>
      </View>
    </Pressable>
  );
}

export function Chip({ label, selected, onPress, icon, colour }: { label: string; selected?: boolean; onPress?: () => void; icon?: IconName; colour?: string }) {
  const p = usePalette();
  const bg = selected ? colour ?? p.accent : p.surfaceAlt;
  const fg = selected ? (colour ? onColour(colour) : p.accentText) : p.text;
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityState={{ selected: !!selected }}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingHorizontal: 12,
        minHeight: 34,
        borderRadius: radius.pill,
        backgroundColor: bg,
        opacity: pressed ? 0.8 : 1,
      })}
    >
      {icon ? <Ionicons name={icon} size={14} color={fg} /> : null}
      <Text style={[type.small, { color: fg, fontWeight: '600' }]}>{label}</Text>
    </Pressable>
  );
}

export function Badge({ label, tone = 'neutral', icon }: { label: string; tone?: 'neutral' | 'success' | 'warning' | 'danger' | 'simulated' | 'info'; icon?: IconName }) {
  const p = usePalette();
  const map = {
    neutral: [p.surfaceAlt, p.textSecondary],
    success: [p.successSoft, p.success],
    warning: [p.warningSoft, p.warning],
    danger: [p.dangerSoft, p.danger],
    simulated: [p.simulatedSoft, p.simulated],
    info: [withAlpha(p.chart, 0.15), p.chart],
  } as const;
  const [bg, fg] = map[tone];
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.pill, backgroundColor: bg, alignSelf: 'flex-start' }}>
      {icon ? <Ionicons name={icon} size={12} color={fg} /> : null}
      <Text style={[type.caption, { color: fg }]}>{label}</Text>
    </View>
  );
}

/** Always-visible label for anything driven by the development simulator. */
export function SimulatedBanner({ text }: { text?: string }) {
  const p = usePalette();
  return (
    <View
      accessibilityRole="alert"
      style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start', backgroundColor: p.simulatedSoft, padding: spacing.md, borderRadius: radius.md, marginBottom: spacing.md }}
    >
      <Ionicons name="flask" size={16} color={p.simulated} style={{ marginTop: 2 }} />
      <Text style={[type.small, { color: p.simulated, flex: 1 }]}>
        {text ?? 'Development simulator: nothing is actually blocked on this device.'}
      </Text>
    </View>
  );
}

export function Banner({ tone, text, icon, action }: { tone: 'warning' | 'danger' | 'success' | 'info'; text: string; icon?: IconName; action?: React.ReactNode }) {
  const p = usePalette();
  const map = {
    warning: [p.warningSoft, p.warning, 'warning'],
    danger: [p.dangerSoft, p.danger, 'alert-circle'],
    success: [p.successSoft, p.success, 'checkmark-circle'],
    info: [withAlpha(p.chart, 0.12), p.chart, 'information-circle'],
  } as const;
  const [bg, fg, defIcon] = map[tone];
  return (
    <View accessibilityRole={tone === 'danger' ? 'alert' : undefined} style={{ backgroundColor: bg, padding: spacing.md, borderRadius: radius.md, marginBottom: spacing.md, gap: spacing.sm }}>
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
        <Ionicons name={icon ?? (defIcon as IconName)} size={16} color={fg} style={{ marginTop: 2 }} />
        <Text style={[type.small, { color: fg, flex: 1 }]}>{text}</Text>
      </View>
      {action}
    </View>
  );
}

export function TextField({ label, error, hint, ...props }: TextInputProps & { label: string; error?: string | null; hint?: string }) {
  const p = usePalette();
  return (
    <View style={{ marginBottom: spacing.lg }}>
      <Text style={[type.caption, { color: p.textSecondary, marginBottom: 6 }]}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={p.textMuted}
        {...props}
        style={[
          type.body,
          {
            color: p.text,
            backgroundColor: p.surface,
            borderWidth: 1,
            borderColor: error ? p.danger : p.border,
            borderRadius: radius.md,
            paddingHorizontal: spacing.md,
            minHeight: 48,
            paddingVertical: props.multiline ? spacing.md : 0,
          },
          props.style,
        ]}
      />
      {error ? <Text style={[type.small, { color: p.danger, marginTop: 4 }]}>{error}</Text> : hint ? <Text style={[type.small, { color: p.textMuted, marginTop: 4 }]}>{hint}</Text> : null}
    </View>
  );
}

export function ToggleRow({ label, description, value, onValueChange, disabled }: { label: string; description?: string; value: boolean; onValueChange: (v: boolean) => void; disabled?: boolean }) {
  const p = usePalette();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm, opacity: disabled ? 0.55 : 1 }}>
      <View style={{ flex: 1 }}>
        <Text style={[type.h3, { color: p.text }]}>{label}</Text>
        {description ? <Text style={[type.small, { color: p.textSecondary, marginTop: 2 }]}>{description}</Text> : null}
      </View>
      <Switch accessibilityLabel={label} value={value} onValueChange={onValueChange} disabled={disabled} />
    </View>
  );
}

export function ListRow({ icon, label, value, onPress, danger }: { icon?: IconName; label: string; value?: string; onPress?: () => void; danger?: boolean }) {
  const p = usePalette();
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : 'text'}
      onPress={onPress}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md, opacity: pressed ? 0.7 : 1 })}
    >
      {icon ? <Ionicons name={icon} size={20} color={danger ? p.danger : p.textSecondary} /> : null}
      <Text style={[type.body, { color: danger ? p.danger : p.text, flex: 1 }]}>{label}</Text>
      {value ? <Text style={[type.body, { color: p.textSecondary }]}>{value}</Text> : null}
      {onPress ? <Ionicons name="chevron-forward" size={18} color={p.textMuted} /> : null}
    </Pressable>
  );
}

// ---------- Mode visuals ----------

export function ModeIcon({ icon, colour, size = 44 }: { icon: string; colour: string; size?: number }) {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no"
      style={{ width: size, height: size, borderRadius: size * 0.32, backgroundColor: colour, alignItems: 'center', justifyContent: 'center' }}
    >
      <Ionicons name={icon as IconName} size={size * 0.5} color={onColour(colour)} />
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
        Animated.timing(pulse, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0.4, duration: 700, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);
  return <Animated.View style={{ height: 88, borderRadius: radius.lg, backgroundColor: p.surfaceAlt, marginBottom: spacing.md, opacity: pulse }} />;
}

export function EmptyState({ icon, title, body, action }: { icon: IconName; title: string; body: string; action?: React.ReactNode }) {
  const p = usePalette();
  return (
    <View style={{ alignItems: 'center', paddingVertical: spacing.xxl, paddingHorizontal: spacing.lg, gap: spacing.sm }}>
      <View style={{ width: 64, height: 64, borderRadius: 20, backgroundColor: p.surfaceAlt, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.sm }}>
        <Ionicons name={icon} size={28} color={p.textSecondary} />
      </View>
      <Text style={[type.h2, { color: p.text, textAlign: 'center' }]}>{title}</Text>
      <Text style={[type.body, { color: p.textSecondary, textAlign: 'center' }]}>{body}</Text>
      {action ? <View style={{ marginTop: spacing.md, alignSelf: 'stretch' }}>{action}</View> : null}
    </View>
  );
}

export function ErrorView({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <EmptyState
      icon="cloud-offline"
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
      <Pressable accessibilityLabel="Dismiss" onPress={() => close(false)} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' }}>
        <Pressable onPress={() => undefined} style={{ backgroundColor: p.surface, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, padding: spacing.xl, gap: spacing.md }}>
          <Text accessibilityRole="header" style={[type.h2, { color: p.text }]}>
            {opts?.title}
          </Text>
          <Text style={[type.body, { color: p.textSecondary }]}>{opts?.body}</Text>
          {opts?.bullets?.map((b) => (
            <View key={b} style={{ flexDirection: 'row', gap: 8 }}>
              <Text style={{ color: p.textSecondary }}>•</Text>
              <Text style={[type.small, { color: p.textSecondary, flex: 1 }]}>{b}</Text>
            </View>
          ))}
          <Button label={opts?.confirmLabel ?? 'Confirm'} variant={opts?.destructive ? 'danger' : 'primary'} onPress={() => close(true)} />
          <Button label="Cancel" variant="ghost" onPress={() => close(false)} />
          <View style={{ height: spacing.md }} />
        </Pressable>
      </Pressable>
    </Modal>
  );
  return [node, ask];
}
