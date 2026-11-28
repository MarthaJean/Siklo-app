export const matchesMarketplaceQuery = (query: string, values: Array<string | null | undefined>) => {
  const term = query.trim();
  if (!term) return true;
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const expression = new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}`, "iu");
  return values.some((value) => expression.test(value || ""));
};
