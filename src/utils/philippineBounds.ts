/** Rough bounding box of the Philippines, including the Kalayaan islands. */
export const isInPhilippines = (latitude: unknown, longitude: unknown): boolean =>
  typeof latitude === "number" &&
  typeof longitude === "number" &&
  latitude >= 4.2 &&
  latitude <= 21.5 &&
  longitude >= 114 &&
  longitude <= 127.5;
