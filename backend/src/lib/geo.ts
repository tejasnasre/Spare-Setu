import { sql, type SQL, type AnyColumn } from "drizzle-orm";

const EARTH_KM = 6371;

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number) {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.sqrt(a));
}

/** Lat/lng bounding box: a cheap, index-friendly prefilter before exact distance. */
export function boundingBox(lat: number, lng: number, radiusKm: number) {
  const dLat = radiusKm / 111.32;
  const dLng = radiusKm / (111.32 * Math.max(Math.cos((lat * Math.PI) / 180), 0.01));
  return { minLat: lat - dLat, maxLat: lat + dLat, minLng: lng - dLng, maxLng: lng + dLng };
}

export function withinBox(latCol: AnyColumn, lngCol: AnyColumn, lat: number, lng: number, radiusKm: number): SQL {
  const b = boundingBox(lat, lng, radiusKm);
  return sql`(${latCol} between ${b.minLat} and ${b.maxLat} and ${lngCol} between ${b.minLng} and ${b.maxLng})`;
}

/** SQL expression for great-circle distance in km. */
export function distanceKmSql(latCol: AnyColumn | SQL, lngCol: AnyColumn | SQL, lat: number, lng: number): SQL<number> {
  return sql<number>`(2 * ${EARTH_KM} * asin(sqrt(
    power(sin(radians(${latCol} - ${lat}) / 2), 2) +
    cos(radians(${lat})) * cos(radians(${latCol})) * power(sin(radians(${lngCol} - ${lng}) / 2), 2)
  )))`;
}

// ---------------------------------------------------------------- hidden businesses
/**
 * No distance to a hidden business (lib/privacy.ts) is ever shown, but matching still has to use one, and
 * a yes/no at a chosen radius is enough to find a factory: move the search centre around until the answer
 * flips and the circles cross at its gate. So for matching, a hidden business sits at the centre of a
 * ~5 km grid cell. However many times someone asks, they find the cell and nothing closer.
 */
const CELL_DEG = 0.045;
/** Furthest a business can be from the centre of its cell (half the diagonal). */
export const CELL_ERROR_KM = 3.6;

type Point = { lat: number; lng: number };

export const cellCentre = (deg: number) => (Math.floor(deg / CELL_DEG) + 0.5) * CELL_DEG;
const cellCentreSql = (col: AnyColumn): SQL => sql`((floor(${col} / ${CELL_DEG}::float8) + 0.5) * ${CELL_DEG}::float8)`;

export const cellDistanceKmSql = (latCol: AnyColumn, lngCol: AnyColumn, lat: number, lng: number) =>
  distanceKmSql(cellCentreSql(latCol), cellCentreSql(lngCol), lat, lng);

/** Could a hidden business be within `radiusKm`? Gives the benefit of the doubt for the cell's size. */
export const mayBeWithin = (hidden: Point, from: Point, radiusKm: number) =>
  haversineKm(cellCentre(hidden.lat), cellCentre(hidden.lng), from.lat, from.lng) - CELL_ERROR_KM <= radiusKm;
