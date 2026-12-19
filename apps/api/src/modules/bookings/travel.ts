// Travel time between two villages. Straight-line distance at an average road speed, rounded up to 5 minutes.
// ASSUMPTION: 30 km/h on village roads, no depot location is modelled, so a machine's first job of the day, or a
// job after a day off, has no travel. Replace with a distance table when the owner supplies real road times.

export interface Place {
  latitude: number;
  longitude: number;
}

export const AVERAGE_SPEED_KMH = 30;
export const ROUNDING_MINUTES = 5;
export const MAX_TRAVEL_MINUTES = 600; // machine_schedule.travel_minutes allows up to 10 hours

const EARTH_RADIUS_KM = 6371;
const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

export function distanceKm(a: Place, b: Place): number {
  const dLat = toRadians(b.latitude - a.latitude);
  const dLon = toRadians(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(a.latitude)) * Math.cos(toRadians(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h));
}

export function travelMinutes(from: Place | null, to: Place): number {
  if (!from) return 0;
  const minutes = (distanceKm(from, to) / AVERAGE_SPEED_KMH) * 60;
  const rounded = Math.ceil(minutes / ROUNDING_MINUTES) * ROUNDING_MINUTES;
  return Math.min(rounded, MAX_TRAVEL_MINUTES);
}
