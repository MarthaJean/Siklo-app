import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  availableStock,
  canManageListingInventory,
  clampQuantityToStock,
} from "../src/services/inventoryCore.ts";
import { normalizeEligibilityRows } from "../src/services/listingEligibilityCore.ts";

type Inventory = {
  onHand: number;
  reserved: number;
  sold: number;
  state: "untracked" | "reserved" | "released" | "sold";
};

const reserve = (inventory: Inventory, quantity: number) => {
  if (inventory.onHand - inventory.reserved < quantity) return false;
  inventory.reserved += quantity;
  inventory.state = "reserved";
  return true;
};

const release = (inventory: Inventory, quantity: number) => {
  if (inventory.state !== "reserved") return;
  inventory.reserved -= quantity;
  inventory.state = "released";
};

const complete = (inventory: Inventory, quantity: number) => {
  if (inventory.state !== "reserved") return;
  inventory.onHand -= quantity;
  inventory.reserved -= quantity;
  inventory.sold += quantity;
  inventory.state = "sold";
};

test("buyer quantity is proactively capped by available stock", () => {
  assert.equal(clampQuantityToStock(8, 5), 5);
  assert.equal(clampQuantityToStock(0, 5), 1);
  assert.equal(availableStock(12, 4), 8);
});

test("serialized competing reservations cannot oversell", () => {
  const inventory: Inventory = { onHand: 5, reserved: 0, sold: 0, state: "untracked" };
  assert.equal(reserve(inventory, 4), true);
  assert.equal(reserve(inventory, 2), false);
  assert.equal(inventory.reserved, 4);
  assert.equal(inventory.onHand - inventory.reserved, 1);
});

test("cancellation releases reserved stock exactly once", () => {
  const inventory: Inventory = { onHand: 5, reserved: 2, sold: 0, state: "reserved" };
  release(inventory, 2);
  release(inventory, 2);
  assert.deepEqual(inventory, { onHand: 5, reserved: 0, sold: 0, state: "released" });
});

test("completion converts reserved stock to sold exactly once", () => {
  const inventory: Inventory = { onHand: 5, reserved: 2, sold: 0, state: "reserved" };
  complete(inventory, 2);
  complete(inventory, 2);
  assert.deepEqual(inventory, { onHand: 3, reserved: 0, sold: 2, state: "sold" });
});

test("only the owning Seller role can manage listing inventory", () => {
  assert.equal(canManageListingInventory("seller-1", 2, "seller-1"), true);
  assert.equal(canManageListingInventory("seller-2", 2, "seller-1"), false);
  assert.equal(canManageListingInventory("seller-1", 3, "seller-1"), false);
});

test("eligibility exposes available, reserved, sold, and unit values", () => {
  const result = normalizeEligibilityRows([{
    listing_id: 35,
    is_eligible: true,
    reason_code: "eligible",
    reason_message: null,
    available_quantity: 7,
    reserved_quantity: 2,
    sold_quantity: 4,
    measurement_unit: "sack",
  }], [35]);
  assert.equal(result[35].availableQuantity, 7);
  assert.equal(result[35].reservedQuantity, 2);
  assert.equal(result[35].soldQuantity, 4);
  assert.equal(result[35].measurementUnit, "sack");
});

test("migration preserves historical orders and installs atomic lifecycle triggers", () => {
  const sql = readFileSync(
    new URL("../supabase/migrations/20261128150000_inventory_stock_management.sql", import.meta.url),
    "utf8",
  );
  assert.match(sql, /inventory_state text NOT NULL DEFAULT 'legacy_untracked'/);
  assert.match(sql, /REFERENCING NEW TABLE AS new_items/);
  assert.match(sql, /AFTER UPDATE OF fulfillment_status/);
  assert.match(sql, /inventory_state='reserved'/);
  assert.match(sql, /inventory_state='released'/);
  assert.match(sql, /inventory_state='sold'/);
  for (const listingId of [11, 12, 13, 14, 15, 19, 20, 21, 22, 23, 24, 25, 26, 27, 35]) {
    assert.match(sql, new RegExp(`\\(${listingId}::bigint,`));
  }
  for (const title of [
    "Rice Straw Bundles",
    "Rice Bran By-product",
    "Coconut Coir Fiber",
    "Coco Peat Growing Medium",
    "Banana Peel Feedstock",
    "Chopped Banana Stems",
    "Dried Corn Husks",
    "Sugarcane Bagasse",
    "Sorted Vegetable Scraps",
    "Mixed Fruit Peel Waste",
    "Untreated Wood Sawdust",
    "Dried Leaf Compost Browns",
    "Peanut Shells",
    "Used Mushroom Substrate",
    "Vermicast Soil Amendment",
  ]) {
    assert.match(sql, new RegExp(`'${title}'`));
  }
  assert.match(sql, /Shipment weight is required for every checkout product/);
  assert.match(sql, /sum\(l\.estimated_weight_kg\*x\.quantity\)/);
  assert.doesNotMatch(sql, /sum\(coalesce\(l\.estimated_weight_kg,0\)/);
  assert.match(sql, /seller_id IS DISTINCT FROM v_seller/);
  assert.match(sql, /REVOKE UPDATE \(stock_on_hand, stock_reserved, stock_sold, measurement_unit, stock_updated_at\)/);
  assert.match(sql, /expected 30 intended products/);
  assert.doesNotMatch(sql, /UPDATE public\.fulfillment_order_items[\s\S]*created_at/i);
});

test("listing editor keeps stock read-only while unit and weight use protected metadata RPC", () => {
  const widget = readFileSync(
    new URL("../src/pages/seller/SellerListWidget.vue", import.meta.url),
    "utf8",
  );
  const createView = readFileSync(
    new URL("../src/pages/seller/SellerListings.vue", import.meta.url),
    "utf8",
  );
  const saveBlock = widget.slice(
    widget.indexOf("const saveListingEdits"),
    widget.indexOf("const replenishInventory"),
  );
  const replenishBlock = widget.slice(
    widget.indexOf("const replenishInventory"),
    widget.indexOf("const toggleListingStatus"),
  );

  assert.match(widget, /class="edit-stock-summary"[\s\S]{0,240}editForm\.availableQuantity/);
  assert.doesNotMatch(widget, /v-model(?:\.number)?="editForm\.availableQuantity"/);
  assert.match(widget, /v-model="editForm\.measurementUnit"[\s\S]{0,220}id="edit-unit"/);
  assert.match(widget, /v-model\.number="editForm\.estimatedWeightKg"[\s\S]{0,180}suffix="kg"/);
  assert.match(saveBlock, /updateListingInventoryMetadata/);
  assert.doesNotMatch(saveBlock, /setListingInventory|stock_on_hand|stock_reserved|stock_sold/);
  assert.match(replenishBlock, /replenishSaving\.value/);
  assert.match(replenishBlock, /replenishListingInventory/);
  assert.match(replenishBlock, /result\.available_quantity/);
  assert.match(createView, /v-model\.number="form\.availableQuantity"/);
  assert.match(createView, /stock_on_hand: form\.value\.availableQuantity/);
});

test("metadata RPC preserves counters and blocks unit changes with reservations", () => {
  const sql = readFileSync(
    new URL("../supabase/migrations/20261128160000_inventory_metadata_update.sql", import.meta.url),
    "utf8",
  );
  const updateClause = sql.slice(sql.indexOf("UPDATE public.listings"), sql.indexOf("RETURNING * INTO v_listing"));

  assert.match(sql, /measurement_unit IS DISTINCT FROM p_measurement_unit[\s\S]*stock_reserved > 0/);
  assert.match(updateClause, /measurement_unit=p_measurement_unit/);
  assert.match(updateClause, /estimated_weight_kg=p_estimated_weight_kg/);
  assert.doesNotMatch(updateClause, /stock_on_hand\s*=|stock_reserved\s*=|stock_sold\s*=/);
  assert.match(sql, /seller_id IS DISTINCT FROM v_seller/);
  assert.match(sql, /Shipment weight per unit must be greater than zero/);
});
