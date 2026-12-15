import React, { useMemo } from "react";
import { Platform, StyleSheet, Text, View } from "react-native";
import { Icon } from "@/components/ui/icon";

import { createCompoundComponent } from "@/shared/utils/create-compound-component";
import { AlertContext, useAlert } from "./context";
import { ALERT_VARIANT_ICON } from "./const";
import { alertPalette, useScheme } from "@/theme/reacticx";
import { fontFamilies, fontFamilyForWeight } from "@/theme/fonts";
import { isDevanagariLocale, useEffectiveLocale } from "@/lib/i18n";

import type {
  IAlertContent,
  IAlertContextValue,
  IAlertDescription,
  IAlertIcon,
  IAlertRoot,
  IAlertTitle,
} from "./types";

const AlertRoot: React.FC<IAlertRoot> = ({
  children,
  variant = "default",
  theme,
  style,
}): React.JSX.Element => {
  const scheme = useScheme(theme);
  const palette = useMemo(() => alertPalette(scheme, variant), [scheme, variant]);

  const ctx = useMemo<IAlertContextValue>(
    () => ({ variant, palette }),
    [variant, palette],
  );

  return (
    <AlertContext.Provider value={ctx}>
      <View
        style={[
          styles.root,
          { backgroundColor: palette.bg, borderColor: palette.border },
          style,
        ]}
      >
        {children}
      </View>
    </AlertContext.Provider>
  );
};

const AlertIcon: React.FC<IAlertIcon> = ({ children }): React.JSX.Element => {
  const { variant, palette } = useAlert("Alert.Icon");

  return (
    <View style={[styles.icon, { backgroundColor: palette.iconBg }]}>
      {children ?? (
        <Icon name={ALERT_VARIANT_ICON[variant]} size={16} tint={palette.icon} />
      )}
    </View>
  );
};

const AlertContent: React.FC<IAlertContent> = ({
  children,
  style,
}): React.JSX.Element => {
  useAlert("Alert.Content");
  return <View style={[styles.content, style]}>{children}</View>;
};

const AlertTitle: React.FC<IAlertTitle> = ({
  children,
  style,
}): React.JSX.Element => {
  const { palette } = useAlert("Alert.Title");
  const devanagari = isDevanagariLocale(useEffectiveLocale());
  return (
    <Text style={[styles.title, { color: palette.title }, { fontFamily: fontFamilyForWeight("600", devanagari) }, style]}>
      {children}
    </Text>
  );
};

const AlertDescription: React.FC<IAlertDescription> = ({
  children,
  style,
}): React.JSX.Element => {
  const { palette } = useAlert("Alert.Description");
  const devanagari = isDevanagariLocale(useEffectiveLocale());
  return (
    <Text style={[styles.description, { color: palette.description }, { fontFamily: fontFamilyForWeight("400", devanagari) }, style]}>
      {children}
    </Text>
  );
};

const styles = StyleSheet.create({
  root: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 16,
    padding: 14,
    ...Platform.select({
      ios: {
        shadowColor: "#000",
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.25,
        shadowRadius: 16,
      },
      android: { elevation: 3 },
    }),
  },
  icon: {
    width: 28,
    height: 28,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
  },
  content: {
    flex: 1,
    gap: 3,
    paddingTop: 3,
  },
  title: {
    fontSize: 14.5,
    fontFamily: fontFamilies["600"],
    letterSpacing: -0.1,
  },
  description: {
    fontFamily: fontFamilies["400"],
    fontSize: 13,
    lineHeight: 18,
  },
});

const Alert = createCompoundComponent("Alert", AlertRoot, {
  Root: AlertRoot,
  Icon: AlertIcon,
  Content: AlertContent,
  Title: AlertTitle,
  Description: AlertDescription,
});

export {
  Alert,
  AlertRoot,
  AlertIcon,
  AlertContent,
  AlertTitle,
  AlertDescription,
};
export default Alert;
export type {
  IAlertRoot,
  IAlertIcon,
  IAlertContent,
  IAlertTitle,
  IAlertDescription,
  TAlertVariant,
  TAlertTheme,
} from "./types";
