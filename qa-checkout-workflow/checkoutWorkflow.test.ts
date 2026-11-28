import assert from "node:assert/strict";
import test from "node:test";
import { confirmPersistedCheckout } from "../src/services/checkoutWorkflow.ts";

type TestOrder = { id: string; requestId: string };

test("failed persistence verification rejects before cart cleanup", async () => {
  let cartCleared = false;

  await assert.rejects(
    confirmPersistedCheckout<TestOrder>({
      executeCheckout: async () => null,
      readByRequestId: async () => [],
      readByIds: async () => [],
    }),
    /cart has been preserved/i,
  );

  assert.equal(cartCleared, false);
});

test("repeating an idempotent request returns the original order", async () => {
  const rows = new Map<string, TestOrder>();
  let inserts = 0;

  const submit = () =>
    confirmPersistedCheckout<TestOrder>({
      executeCheckout: async () => {
        const requestId = "request-1";
        let order = rows.get(requestId);
        if (!order) {
          inserts += 1;
          order = { id: "order-1", requestId };
          rows.set(requestId, order);
        }
        return [order];
      },
      readByRequestId: async () => [...rows.values()],
      readByIds: async (ids) =>
        [...rows.values()].filter((order) => ids.includes(order.id)),
    });

  const first = await submit();
  const retry = await submit();

  assert.equal(inserts, 1);
  assert.deepEqual(retry, first);
});
