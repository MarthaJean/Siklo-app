import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const readMigration = (name: string) => readFileSync(
  new URL(`../supabase/migrations/${name}`, import.meta.url),
  "utf8",
);

test("Seller metadata grant remains bounded by ownership and trusted role RLS", () => {
  const grant = readMigration("20261128180000_restore_seller_listing_column_grants.sql");
  const policies = readMigration("20261125090000_seller_rbac_terms_and_listings_rls.sql");
  const insert = policies.slice(policies.indexOf("CREATE POLICY listings_seller_insert_own"), policies.indexOf("DROP POLICY IF EXISTS listings_seller_update_own"));
  const update = policies.slice(policies.indexOf("CREATE POLICY listings_seller_update_own"), policies.indexOf("DROP POLICY IF EXISTS listings_seller_delete_own"));

  assert.match(grant, /GRANT INSERT \(seller_id, title, type, description, price, quality, status, image_url\)/);
  assert.match(grant, /GRANT UPDATE \(title, type, description, price, quality, status, image_url\)/);
  assert.doesNotMatch(grant, /GRANT (?:ALL|UPDATE\s+ON|INSERT\s+ON)/i);
  for (const clause of [insert, update]) {
    assert.match(clause, /seller_id = auth\.uid\(\)/);
    assert.match(clause, /auth\.jwt\(\) -> 'app_metadata' ->> 'role'\) = '2'/);
    assert.match(clause, /public\.seller_terms_acceptances/);
  }
  assert.match(update, /USING\s*\([\s\S]*WITH CHECK\s*\(/);
  assert.match(grant, /policyname = 'listings_seller_insert_own'/);
  assert.match(grant, /policyname = 'listings_seller_update_own'/);
  assert.match(grant, /policyname = 'listings_admin_all' AND cmd = 'ALL'/);
  assert.match(grant, /cmd IN \('INSERT', 'UPDATE', 'ALL'\)[\s\S]*policyname NOT IN/);
});

test("grant rejects direct ownership, protected stock, and anonymous listing writes", () => {
  const grant = readMigration("20261128180000_restore_seller_listing_column_grants.sql");
  for (const field of ["seller_id", "stock_on_hand", "stock_reserved", "stock_sold", "measurement_unit", "estimated_weight_kg"]) {
    assert.match(grant, new RegExp(`has_column_privilege\\('authenticated', 'public.listings', '${field}', 'UPDATE'\\)`));
  }
  assert.match(grant, /has_table_privilege\('authenticated', 'public\.listings', 'UPDATE'\)/);
  assert.match(grant, /has_column_privilege\('anon', 'public\.listings', 'status', 'UPDATE'\)/);
  assert.match(grant, /has_column_privilege\('anon', 'public\.listings', 'seller_id', 'INSERT'\)/);
});

test("listing removal preserves protected order references and rejects direct archive writes", () => {
  const sql = readMigration("20261128200000_safe_seller_listing_removal.sql");
  assert.match(sql, /SELECT \* INTO v_listing FROM public\.listings WHERE id = p_listing_id FOR UPDATE/);
  assert.match(sql, /auth\.jwt\(\) -> 'app_metadata' ->> 'role'\) IS DISTINCT FROM '2'/);
  assert.match(sql, /v_listing\.seller_id IS DISTINCT FROM auth\.uid\(\)/);
  assert.match(sql, /seller_terms_acceptances/);
  assert.match(sql, /EXISTS \(SELECT 1 FROM public\.fulfillment_order_items WHERE listing_id = p_listing_id\)/);
  assert.match(sql, /IF v_protected THEN[\s\S]*SET status = 'inactive', archived_at = now\(\)/);
  assert.match(sql, /EXCEPTION WHEN foreign_key_violation THEN[\s\S]*RETURN 'archived'/);
  assert.match(sql, /NEW\.archived_at IS NOT NULL AND NEW\.status IS DISTINCT FROM 'inactive'/);
  assert.match(sql, /REVOKE DELETE ON TABLE public\.listings FROM authenticated/);
  assert.doesNotMatch(sql, /ON DELETE CASCADE|DROP CONSTRAINT|DISABLE ROW LEVEL SECURITY|GRANT ALL/i);
});
