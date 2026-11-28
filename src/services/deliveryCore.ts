export type DeliveryFeeOption = {
  method: string;
  service?: string;
  fee: number;
};

export type DeliveryFeeGroup = {
  seller_id: string;
  options: DeliveryFeeOption[];
};

const optionKey = (option: DeliveryFeeOption) => `${option.method}|${option.service || ""}`;

/**
 * Returns null until every Seller has a selected, server-provided option.
 * A real zero-fee pickup remains the numeric value 0.
 */
export const selectedDeliveryFeeTotal = (
  groups: DeliveryFeeGroup[] | null | undefined,
  selections: Record<string, string>,
): number | null => {
  if (!groups?.length) return null;

  let total = 0;
  for (const group of groups) {
    const selected = group.options.find((option) => optionKey(option) === selections[group.seller_id]);
    if (!selected || !Number.isFinite(selected.fee) || selected.fee < 0) return null;
    total += selected.fee;
  }

  return total;
};
