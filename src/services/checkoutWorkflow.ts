export type PersistedOrder = { id: string };

export type ConfirmPersistedCheckoutOptions<TOrder extends PersistedOrder> = {
  executeCheckout: () => Promise<TOrder[] | TOrder | null>;
  readByRequestId: () => Promise<TOrder[]>;
  readByIds: (ids: string[]) => Promise<TOrder[]>;
};

/**
 * Executes the idempotent checkout RPC and requires a participant-visible
 * persisted read before the caller is allowed to clear any local cart state.
 */
export const confirmPersistedCheckout = async <TOrder extends PersistedOrder>({
  executeCheckout,
  readByRequestId,
  readByIds,
}: ConfirmPersistedCheckoutOptions<TOrder>): Promise<TOrder[]> => {
  const response = await executeCheckout();
  const responseOrders = Array.isArray(response)
    ? response
    : response
      ? [response]
      : [];

  let persisted = await readByRequestId();
  if (!persisted.length && responseOrders.length) {
    persisted = await readByIds(responseOrders.map((order) => order.id));
  }

  if (!persisted.length) {
    throw new Error(
      "Checkout did not return a confirmed order. Your cart has been preserved; please retry.",
    );
  }

  return persisted;
};
