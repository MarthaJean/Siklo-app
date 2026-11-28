import { computed, ref, watch } from "vue";
import type { Ref } from "vue";
import { defineStore } from "pinia";
import { clampQuantityToStock } from "@/services/inventoryCore";

export type CartItem = {
  id: string;
  /** Server listing identifier. Required before a cart can be checked out. */
  listingId?: number;
  /** Display-only grouping aid; the server derives and validates ownership. */
  sellerId?: string;
  title: string;
  subtitle: string;
  tag: string;
  price: number;
  quantity: number;
  image_url: string;
  availableStock?: number | null;
  measurementUnit?: string | null;
};

const CART_CACHE_KEY = "siklo.cart.items";

const normalizeCartItem = (item: CartItem): CartItem => {
  if (Number.isInteger(item.listingId)) return item;

  // Older cart entries stored only the presentation id. Recover the server
  // listing id when it is unambiguous; never invent one for other legacy ids.
  const match = /^listing-(\d+)$/.exec(item.id);
  const listingId = match ? Number(match[1]) : undefined;
  return listingId ? { ...item, listingId } : item;
};

const loadCache = (): CartItem[] => {
  try {
    const raw = localStorage.getItem(CART_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as CartItem[];
    if (!Array.isArray(parsed)) return [];
    return parsed.map(normalizeCartItem);
  } catch {
    return [];
  }
};

const saveCache = (items: CartItem[]) => {
  try {
    localStorage.setItem(CART_CACHE_KEY, JSON.stringify(items));
  } catch {
    // Ignore cache write errors to keep UI responsive.
  }
};

export const useCartDataStore = defineStore("cartData", () => {
  const items: Ref<CartItem[]> = ref(loadCache());

  const itemCount = computed(() =>
    items.value.reduce((sum, item) => sum + item.quantity, 0),
  );

  const subtotal = computed(() =>
    items.value.reduce((sum, item) => sum + item.price * item.quantity, 0),
  );

  const getItemById = (id: string) => {
    return items.value.find((item) => item.id === id);
  };

  const addItem = (item: CartItem) => {
    const normalizedItem = normalizeCartItem(item);
    const existing = items.value.find((entry) => entry.id === normalizedItem.id);
    if (existing) {
      const next = existing.quantity + normalizedItem.quantity;
      existing.quantity = clampQuantityToStock(next, existing.availableStock);
      return existing.quantity === next;
    }
    items.value.push({
      ...normalizedItem,
      quantity: clampQuantityToStock(normalizedItem.quantity, normalizedItem.availableStock),
    });
    return true;
  };

  const updateQuantity = (id: string, quantity: number) => {
    const existing = items.value.find((item) => item.id === id);
    if (!existing) return;
    existing.quantity = clampQuantityToStock(quantity, existing.availableStock);
  };

  const updateAvailability = (
    id: string,
    available: number | null,
    measurementUnit: string | null,
  ) => {
    const existing = items.value.find((item) => item.id === id);
    if (!existing) return;
    existing.availableStock = available;
    existing.measurementUnit = measurementUnit;
    if (available !== null && available > 0) {
      existing.quantity = clampQuantityToStock(existing.quantity, available);
    }
  };

  const removeItem = (id: string) => {
    items.value = items.value.filter((item) => item.id !== id);
  };

  const removeItems = (ids: string[]) => {
    const removedIds = new Set(ids);
    items.value = items.value.filter((item) => !removedIds.has(item.id));
  };

  const clearCart = () => {
    items.value = [];
  };

  watch(
    items,
    (value) => {
      saveCache(value);
    },
    { deep: true },
  );

  return {
    items,
    itemCount,
    subtotal,
    getItemById,
    addItem,
    updateQuantity,
    updateAvailability,
    removeItem,
    removeItems,
    clearCart,
  };
});
