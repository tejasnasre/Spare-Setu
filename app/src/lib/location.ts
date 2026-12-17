import { useCallback, useEffect, useRef, useState } from "react";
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

const clean = (v: string | null | undefined) => v?.trim() || null;

/**
 * Short "area, city" name from a reverse-geocoded address, e.g. "Hingna, Nagpur".
 * Prefers the neighbourhood (district/subregion/placemark name) over the city and
 * drops duplicates, so a city-only result reads "Nagpur" rather than "Nagpur, Nagpur".
 */
export function areaLabel(address: Location.LocationGeocodedAddress): string | null {
  const city = clean(address.city);
  const area = [address.district, address.subregion, address.name]
    .map(clean)
    .find((v): v is string => v != null && (city == null || v.toLowerCase() !== city.toLowerCase()));
  if (area && city) return `${area}, ${city}`;
  return area ?? city ?? clean(address.region);
}

/** Successful lookups keyed by a ~100 m cell; failures aren't cached so a retry can succeed. */
const areaCache = new Map<string, string>();
const inflight = new Map<string, Promise<string | null>>();
const areaKey = (lat: number, lng: number) => `${lat.toFixed(3)},${lng.toFixed(3)}`;

/**
 * Best-effort area name for a coordinate (needs foreground permission on Android).
 * Never throws: callers fall back to "Current location" when geocoding is unavailable.
 */
export function getAreaLabel(lat: number, lng: number): Promise<string | null> {
  const key = areaKey(lat, lng);
  const cached = areaCache.get(key);
  if (cached) return Promise.resolve(cached);
  const pending = inflight.get(key);
  if (pending) return pending;

  const promise = Location.reverseGeocodeAsync({ latitude: lat, longitude: lng })
    .then(([address]) => {
      const label = address ? areaLabel(address) : null;
      if (label) areaCache.set(key, label);
      return label;
    })
    .catch(() => null)
    .finally(() => inflight.delete(key));
  inflight.set(key, promise);
  return promise;
}

type Result = { status: LocationStatus; location: Location.LocationObject | null; area: string | null; error: string | null };

async function resolveLocation(): Promise<Result> {
  try {
    if (!(await requestLocationPermission())) return { status: "denied", location: null, area: null, error: null };
    return { status: "granted", location: await getCurrentLocation(), area: null, error: null };
  } catch (e) {
    return { status: "error", location: null, area: null, error: e instanceof Error ? e.message : String(e) };
  }
}

/**
 * Asks for permission on mount (when `askOnMount`), then fetches the position and
 * upgrades it with a human area name (`area`, e.g. "Hingna, Nagpur") once geocoded.
 */
export function useLocation({ askOnMount = true } = {}) {
  const [state, setState] = useState<Result>({
    status: askOnMount ? "requesting" : "idle",
    location: null,
    area: null,
    error: null,
  });
  // Latest request wins: a slow geocode for an old fix must not overwrite a newer one.
  const seq = useRef(0);

  const load = useCallback(async () => {
    const id = ++seq.current;
    const r = await resolveLocation();
    if (id !== seq.current) return;
    setState(r);
    if (!r.location) return;
    const area = await getAreaLabel(r.location.coords.latitude, r.location.coords.longitude);
    if (area && id === seq.current) setState((s) => ({ ...s, area }));
  }, []);

  const request = useCallback(async () => {
    setState((s) => ({ ...s, status: "requesting", error: null }));
    await load();
  }, [load]);

  useEffect(() => {
    if (!askOnMount) return;
    void load();
  }, [askOnMount, load]);

  return { ...state, request };
}
