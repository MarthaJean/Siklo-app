export const INVENTORY_UNITS = [
  "piece",
  "set",
  "pack",
  "kilogram",
  "sack",
  "bundle",
  "liter",
  "container",
  "plant",
] as const;

export type InventoryUnit = (typeof INVENTORY_UNITS)[number];

export const availableStock = (
  stockOnHand: number | null | undefined,
  stockReserved: number | null | undefined,
) => {
  if (stockOnHand === null || stockOnHand === undefined || !Number.isFinite(Number(stockOnHand))) {
    return null;
  }

  return Math.max(0, Number(stockOnHand) - Number(stockReserved || 0));
};

export const clampQuantityToStock = (
  requested: number,
  available: number | null | undefined,
) => {
  const normalized = Math.max(1, Math.floor(Number(requested) || 1));
  if (available === null || available === undefined || !Number.isFinite(Number(available))) {
    return normalized;
  }
  return Math.max(1, Math.min(normalized, Math.floor(Number(available))));
};

export const formatStockUnit = (quantity: number, unit: string | null | undefined) => {
  const normalized = unit || "unit";
  return `${quantity} ${quantity === 1 ? normalized : `${normalized}s`}`;
};

export const canManageListingInventory = (
  actorId: string | null | undefined,
  actorRole: number | null | undefined,
  sellerId: string | null | undefined,
) => Boolean(actorId && sellerId && actorId === sellerId && actorRole === 2);

export const INVENTORY_UNIT_OPTIONS = [
  { title: "Piece", value: "piece" },
  { title: "Set", value: "set" },
  { title: "Pack", value: "pack" },
  { title: "Kilogram", value: "kilogram" },
  { title: "Sack", value: "sack" },
  { title: "Bundle", value: "bundle" },
  { title: "Liter", value: "liter" },
  { title: "Container", value: "container" },
  { title: "Plant", value: "plant" },
] as const;
