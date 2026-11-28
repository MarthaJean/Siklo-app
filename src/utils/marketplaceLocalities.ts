export type MarketplaceLocality = {
  locality: string;
  localityType: "city" | "municipality";
  province: string;
  coordinates: [number, number];
};

const mappedLocalities: MarketplaceLocality[] = [
  {
    locality: "Butuan City",
    localityType: "city",
    province: "Agusan del Norte",
    coordinates: [8.95, 125.54],
  },
  {
    locality: "Cabadbaran City",
    localityType: "city",
    province: "Agusan del Norte",
    coordinates: [9.12, 125.54],
  },
  {
    locality: "Bayugan City",
    localityType: "city",
    province: "Agusan del Sur",
    coordinates: [8.76, 125.77],
  },
];

const normalize = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\b(city|municipality)\b/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

export const getMarketplaceLocality = (
  locality: string,
  province: string,
): MarketplaceLocality | undefined => {
  const normalizedLocality = normalize(locality);
  const normalizedProvince = normalize(province);

  return mappedLocalities.find(
    (entry) =>
      normalize(entry.locality) === normalizedLocality &&
      normalize(entry.province) === normalizedProvince,
  );
};

export const getMappedMarketplaceLocalities = () => mappedLocalities;
