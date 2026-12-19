import { useState, type ReactNode } from "react";
import { TextInput, View, type TextInputProps } from "react-native";
import { useAppTheme } from "@/theme";
import { fontFamilyForWeight } from "@/theme/fonts";
import { isDevanagariLocale, useEffectiveLocale } from "@/lib/i18n";
import { Text } from "./text";

export type InputProps = TextInputProps & {
  label?: string;
  error?: string;
  /** Rendered inside the field, right-aligned (e.g. a password reveal button). */
  rightAccessory?: ReactNode;
};

export function Input({ label, error, style, onFocus, onBlur, rightAccessory, ...rest }: InputProps) {
  const t = useAppTheme();
  const devanagari = isDevanagariLocale(useEffectiveLocale());
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ gap: t.spacing.xs }}>
      {label && <Text variant="label">{label}</Text>}
      <View style={{ justifyContent: "center" }}>
        <TextInput
          placeholderTextColor={t.colors.fieldPlaceholder}
          selectionColor={t.colors.accent}
          onFocus={(e) => (setFocused(true), onFocus?.(e))}
          onBlur={(e) => (setFocused(false), onBlur?.(e))}
          style={[
            t.typography.body,
            {
              minHeight: 44,
              paddingHorizontal: t.spacing.md,
              paddingRight: rightAccessory ? 44 : t.spacing.md,
              paddingVertical: t.spacing.sm,
              borderRadius: t.radius.md,
              backgroundColor: t.colors.fieldBackground,
              color: t.colors.fieldForeground,
              borderWidth: 1.5,
              borderColor: error ? t.colors.danger : focused ? t.colors.accent : t.colors.fieldBorder,
              fontFamily: fontFamilyForWeight("400", devanagari),
            },
            style,
          ]}
          {...rest}
        />
        {rightAccessory ? (
          <View style={{ position: "absolute", right: 4, top: 0, bottom: 0, justifyContent: "center" }}>{rightAccessory}</View>
        ) : null}
      </View>
      {error && (
        <Text variant="caption" color="danger">
          {error}
        </Text>
      )}
    </View>
  );
}
