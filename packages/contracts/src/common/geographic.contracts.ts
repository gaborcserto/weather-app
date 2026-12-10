export interface GeographicCoordinates {
  latitude: number;
  longitude: number;
}

/**
 * A latitude/longitude box in decimal degrees. `west` greater than `east` means the box crosses
 * the antimeridian.
 */
export interface GeographicExtent {
  south: number;
  west: number;
  north: number;
  east: number;
}
