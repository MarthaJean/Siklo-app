import { supabase } from "@/lib/supabase";
import type { AnalyticsListing, AnalyticsOrder } from "@/services/sellerAnalyticsCore";

export const fetchSellerListingsAllPages = async (sellerId: string): Promise<AnalyticsListing[]> => {
  const pageSize = 1000;
  const rows: AnalyticsListing[] = [];
  for (let start = 0; ; start += pageSize) {
    const { data, error } = await supabase
      .from("listings")
      .select("id,title,type,status,image_url,price,stock_on_hand,stock_reserved,stock_sold,measurement_unit,archived_at")
      .eq("seller_id", sellerId)
      .order("id", { ascending: true })
      .range(start, start + pageSize - 1);
    if (error) throw error;
    const page = (data || []) as AnalyticsListing[];
    rows.push(...page);
    if (page.length < pageSize) break;
  }
  return rows.filter((listing) => !listing.archived_at);
};

export const fetchSellerAnalyticsOrders = async (sellerId: string): Promise<AnalyticsOrder[]> => {
  const pageSize = 1000;
  const rows: AnalyticsOrder[] = [];
  const select =
    "id,buyer_id,seller_id,request_id,fulfillment_method,fulfillment_status,goods_subtotal,delivery_fee,total_amount,created_at,completed_at,fulfillment_order_items(listing_id,quantity,unit_price,listings(id,title,image_url,measurement_unit))";

  for (let start = 0; ; start += pageSize) {
    const { data, error } = await supabase
      .from("fulfillment_orders")
      .select(select)
      .eq("seller_id", sellerId)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(start, start + pageSize - 1);
    if (error) throw error;
    const page: AnalyticsOrder[] = (data || []).map((order) => ({
      ...order,
      fulfillment_order_items: (order.fulfillment_order_items || []).map((item) => ({
        ...item,
        listings: Array.isArray(item.listings) ? item.listings[0] || null : item.listings,
      })),
    }));
    rows.push(...page);
    if (page.length < pageSize) break;
  }
  return rows;
};
