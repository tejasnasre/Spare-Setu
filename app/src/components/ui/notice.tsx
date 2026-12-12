import type { ReactNode } from "react";
import { Alert } from "@/shared/components/alert";
import type { TAlertVariant } from "@/shared/components/alert/types";

/** Inline status message (themed Reacticx Alert). Not to be confused with RN's Alert.alert popup. */
export function Notice({ tone = "default", title, children }: { tone?: TAlertVariant; title: string; children?: ReactNode }) {
  return (
    <Alert variant={tone}>
      <Alert.Icon />
      <Alert.Content>
        <Alert.Title>{title}</Alert.Title>
        {children ? <Alert.Description>{children}</Alert.Description> : null}
      </Alert.Content>
    </Alert>
  );
}
