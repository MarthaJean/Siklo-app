import type { PsgcCity, PsgcProvince } from "@/data/philippineAddressIndex";

export type PsgcBarangay = { code: string; name: string };

export type PhilippineAddressSelection = {
  provinceCode: string | null;
  provinceName: string;
  cityCode: string | null;
  cityName: string;
  cityIndependent: boolean;
  barangayCode: string | null;
  barangayName: string;
  landmark: string;
  regionCode: string | null;
  regionName: string;
};

// The PSGC index is lazily loaded so it never weighs down the initial bundle.
let indexPromise: Promise<{ provinces: PsgcProvince[]; cities: PsgcCity[] }> | null = null;
const loadIndex = () => {
  indexPromise ??= import("@/data/philippineAddressIndex").then((module) => ({
    provinces: module.PSGC_PROVINCES,
    cities: module.PSGC_CITIES,
  }));
  return indexPromise;
};

const normalize = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\bcity of\b/g, "")
    .replace(/\bcity\b/g, "")
    .replace(/\bmunicipality\b/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const regionShortName = (regionName: string) => {
  const match = /\(([^)]+)\)\s*$/.exec(regionName);
  return match ? match[1] : regionName;
};

export const getPsgcProvinces = async (): Promise<PsgcProvince[]> => (await loadIndex()).provinces;

export const getPsgcCitiesForProvince = async (provinceCode: string | null): Promise<PsgcCity[]> => {
  if (!provinceCode) return [];
  const { cities } = await loadIndex();
  return cities.filter((city) => city.provinceCode === provinceCode);
};

export const getPsgcCityByCode = async (code: string | null): Promise<PsgcCity | null> => {
  if (!code) return null;
  const { cities } = await loadIndex();
  return cities.find((city) => city.code === code) ?? null;
};

const barangayCache = new Map<string, PsgcBarangay[]>();

/** Loads the barangays of a city/municipality from the bundled PSGC area file. */
export const loadPsgcBarangays = async (city: PsgcCity | null): Promise<PsgcBarangay[]> => {
  if (!city) return [];
  const cacheKey = `${city.areaCode}|${city.code}`;
  const cached = barangayCache.get(cacheKey);
  if (cached) return cached;
  const response = await fetch(`${import.meta.env.BASE_URL}data/psgc/areas/${city.areaCode}.json`);
  if (!response.ok) return [];
  const area = (await response.json()) as { cities?: Array<{ code: string; barangays?: Array<[string, string]> }> };
  const entry = (area.cities ?? []).find((candidate) => candidate.code === city.code);
  const barangays = (entry?.barangays ?? []).map(([code, name]) => ({ code, name }));
  barangayCache.set(cacheKey, barangays);
  return barangays;
};

export type PsgcResolution = {
  provinceCode: string;
  provinceName: string;
  city: PsgcCity | null;
  regionCode: string;
  regionName: string;
};

/**
 * Normalizes a reverse-geocoder response (city/province names) against the PSGC.
 * A geocoder may report a region (e.g. "Caraga") as the province; this resolves
 * the true geographic province, including independent-city handling (e.g.
 * "Butuan City" resolves to Agusan del Norte, not Caraga).
 */
export const resolvePsgcAddress = async (locality: string, province: string): Promise<PsgcResolution | null> => {
  const { cities, provinces } = await loadIndex();
  const matches = cities.filter((city) => normalize(city.name) === normalize(locality));
  const build = (city: PsgcCity | null, provinceEntry: PsgcProvince | null): PsgcResolution | null => {
    const selectedProvince = provinceEntry ?? (city ? provinces.find((entry) => entry.code === city.provinceCode) ?? null : null);
    if (!selectedProvince) return null;
    return {
      provinceCode: selectedProvince.code,
      provinceName: selectedProvince.name,
      city,
      regionCode: selectedProvince.regionCode,
      regionName: selectedProvince.regionName,
    };
  };
  if (matches.length === 1) {
    const resolved = build(matches[0], null);
    if (resolved) return resolved;
  }
  if (matches.length > 1) {
    const provinceHint = normalize(province);
    const byProvince = matches.filter((city) => city.provinceName && normalize(city.provinceName) === provinceHint);
    const byRegion = matches.filter((city) =>
      normalize(city.regionName) === provinceHint || normalize(regionShortName(city.regionName)) === provinceHint,
    );
    const city = byProvince[0] ?? byRegion[0] ?? matches.find((entry) => entry.type === "city") ?? matches[0];
    const resolved = build(city, null);
    if (resolved) return resolved;
  }
  const provinceEntry = provinces.find((entry) => normalize(entry.name) === normalize(province)) ?? null;
  if (provinceEntry) return build(matches[0] && matches[0].provinceCode === provinceEntry.code ? matches[0] : null, provinceEntry);
  const regionEntries = provinces.filter((entry) =>
    normalize(entry.regionName) === normalize(province) || normalize(regionShortName(entry.regionName)) === normalize(province),
  );
  if (regionEntries.length === 1) return build(matches[0] ?? null, regionEntries[0]);
  return null;
};

/** Builds the forward-geocoding query for a manual address selection. */
export const buildAddressQuery = (selection: PhilippineAddressSelection): string => {
  const parts = [selection.landmark, selection.barangayName, selection.cityName, selection.provinceName]
    .map((part) => part?.trim())
    .filter(Boolean);
  return parts.length ? `${parts.join(", ")}, Philippines` : "";
};

export const formatAddressLine = (selection: PhilippineAddressSelection): string =>
  [selection.barangayName, selection.cityName, selection.provinceName].filter(Boolean).join(", ");
