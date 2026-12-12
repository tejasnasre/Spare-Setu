import { useCallback, useEffect, useState } from "react";
import * as Location from "expo-location";

export type LocationStatus = "idle" | "requesting" | "granted" | "denied" | "error";

/** Foreground ("while using the app") permission. Returns true when granted. */
export async function requestLocationPermission(): Promise<boolean> {
  const current = await Location.getForegroundPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  return (await Location.requestForegroundPermissionsAsync()).granted;
}

/** Current position. Uses the last known fix if it's under 5 minutes old, which is faster. */
export async function getCurrentLocation(): Promise<Location.LocationObject> {
  const last = await Location.getLastKnownPositionAsync({ maxAge: 5 * 60_000 });
  return last ?? Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
}

type Result = { status: LocationStatus; location: Location.LocationObject | null; error: string | null };

async function resolveLocation(): Promise<Result> {
  try {
    if (!(await requestLocationPermission())) return { status: "denied", location: null, error: null };
    return { status: "granted", location: await getCurrentLocation(), error: null };
  } catch (e) {
    return { status: "error", location: null, error: e instanceof Error ? e.message : String(e) };
  }
}

/** Asks for permission on mount (when `askOnMount`), then fetches the position. */
export function useLocation({ askOnMount = true } = {}) {
  const [state, setState] = useState<Result>({
    status: askOnMount ? "requesting" : "idle",
    location: null,
    error: null,
  });

  const request = useCallback(async () => {
    setState((s) => ({ ...s, status: "requesting", error: null }));
    setState(await resolveLocation());
  }, []);

  useEffect(() => {
    if (!askOnMount) return;
    let active = true;
    resolveLocation().then((r) => active && setState(r));
    return () => {
      active = false;
    };
  }, [askOnMount]);

  return { ...state, request };
}
