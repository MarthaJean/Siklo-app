<template>
  <InnerLayoutWrapper>
    <template #content>
      <v-container fluid class="pa-0">
        <section class="cart-section">
          <v-container class="cart-container">
            <header class="cart-heading">
              <div>
                <p class="section-kicker">{{ $tx('THE CIRCULAR MARKET / CHECKOUT') }}</p>
                <h1>{{ $tx('Your cart') }}</h1>
                <p v-if="cartItems.length" class="heading-subtitle">{{ itemCount }} {{ itemCount === 1 ? "item" : "items" }} {{ $tx('ready to review') }}</p>
              </div>
              <v-btn v-if="cartItems.length" variant="text" prepend-icon="mdi-arrow-left" class="continue-link" @click="router.push('/search')">{{ $tx('Continue shopping') }}</v-btn>
            </header>

            <div v-if="!cartItems.length" class="empty-cart" role="status">
              <v-icon icon="mdi-basket-outline" size="42" aria-hidden="true" />
              <h2>{{ $tx('Your cart is empty') }}</h2>
              <p>{{ $tx('Explore the marketplace and choose goods to begin an order.') }}</p>
              <v-btn color="primary" variant="flat" prepend-icon="mdi-storefront" @click="router.push('/search')">{{ $tx('Continue shopping') }}</v-btn>
            </div>

            <div v-else class="checkout-layout">
              <div class="checkout-main">
                <section class="cart-goods" aria-labelledby="cart-goods-heading">
                  <div class="section-heading">
                    <h2 id="cart-goods-heading">{{ $tx('Goods in your cart') }}</h2>
                    <span>{{ cartItems.length }} {{ cartItems.length === 1 ? "product" : "products" }}</span>
                  </div>
                  <div class="cart-lines">
                    <article v-for="item in cartItems" :key="item.id" class="cart-line">
                      <div class="line-media">
                        <v-img v-if="item.image_url" :src="item.image_url" :alt="item.title" cover />
                        <v-icon v-else icon="mdi-leaf" size="28" aria-hidden="true" />
                      </div>
                      <div class="line-copy">
                        <span v-if="isRepresentativeDemoImage(item.image_url)" class="line-demo-photo-label">{{ $tx('Representative demo photo') }}</span>
                        <span class="line-category">{{ item.tag }}</span>
                        <h3>{{ item.title }}</h3>
                        <p v-if="sellerNameForItem(item)" class="line-seller">{{ $tx('Seller:') }} {{ sellerNameForItem(item) }}</p>
                        <p class="line-unit">{{ formatPricePhp(item.price) }}<span v-if="item.measurementUnit"> / {{ item.measurementUnit }}</span></p>
                        <p v-if="item.availableStock != null" class="line-stock">{{ $tx('{stock} available', { stock: txQuantity(item.availableStock, item.measurementUnit) }) }}</p>
                        <p v-else class="line-stock">{{ $tx('Availability being verified') }}</p>
                        <p v-if="itemEligibilityMessage(item)" class="line-warning">{{ $tx(itemEligibilityMessage(item)) }}</p>
                      </div>
                      <div class="line-controls">
                        <div class="quantity-control" :aria-label="'Quantity for ' + item.title">
                          <button type="button" :aria-label="$tx('Decrease quantity of {name}', { name: item.title })" :disabled="item.quantity <= 1" @click="decreaseQuantity(item.id, item.quantity)"><v-icon icon="mdi-minus" size="17" /></button>
                          <span aria-live="polite">{{ item.quantity }}</span>
                          <button type="button" :aria-label="$tx('Increase quantity of {name}', { name: item.title })" :disabled="item.availableStock != null && item.quantity >= item.availableStock" @click="increaseQuantity(item.id, item.quantity)"><v-icon icon="mdi-plus" size="17" /></button>
                        </div>
                        <strong class="line-total">{{ formatPricePhp(item.price * item.quantity) }}</strong>
                        <button type="button" class="remove-line" :aria-label="$tx('Remove {name} from cart', { name: item.title })" @click="removeItem(item.id)"><v-icon icon="mdi-delete-outline" size="18" /></button>
                      </div>
                    </article>
                  </div>
                </section>

                <div v-if="eligibilityLoading" class="checkout-status" role="status"><v-progress-circular indeterminate size="17" width="2" />{{ $tx('Checking product availability.') }}</div>
                <div v-else-if="unavailableCartItems.length" class="checkout-status checkout-status--warning">
                  <strong>{{ unavailableCartItems.length }} {{ unavailableCartItems.length === 1 ? $tx('product needs') : $tx('products need') }} {{ $tx('review.') }}</strong>
                  <span>{{ $tx('See each product\'s availability above.') }}</span>
                  <v-checkbox v-if="eligibleCartItems.length" v-model="continueWithEligibleItems" :label="$tx('Continue with eligible goods only')" density="compact" hide-details />
                  <small v-if="continueWithEligibleItems">{{ $tx('Other goods remain in your cart.') }}</small>
                </div>

                <section class="checkout-panel address-panel" aria-labelledby="address-heading">
                  <div class="section-heading"><h2 id="address-heading">{{ t("cart.deliveryAddress") }}</h2><v-icon icon="mdi-map-marker" size="21" aria-hidden="true" /></div>
                  <div class="address-intro">
                    <p>{{ barangayCode ? $tx('Delivery point selected. Add a landmark if it helps the Seller find you.') : $tx('Choose your delivery location. You can also enter it manually.') }}</p>
                    <v-btn variant="outlined" color="primary" prepend-icon="mdi-crosshairs-gps" :loading="locationStatus === 'locating' || locationStatus === 'resolving'" @click="useCurrentLocation">{{ $tx('Use my current location') }}</v-btn>
                  </div>
                  <p v-if="locationMessage" class="location-message" role="status">{{ barangayCode && locationStatus === 'ready' ? $tx('Location detected in {city}, {province}. Your selected barangay is the delivery address.', { city: selectedCity?.name, province: provinceName }) : $tx(locationMessage) }}</p>
                  <p v-if="prefilledFromProfile" class="address-note">{{ t("cart.prefilledNote") }}</p>
                  <div class="address-fields">
                    <v-select v-model="provinceCode" :label="$tx('Province')" :items="provinceItems" variant="outlined" density="compact" hide-details :menu-props="{ maxHeight: 320 }">
                      <template #item="{ props, item }"><v-list-item v-bind="props" :subtitle="item.raw?.regionShort" /></template>
                    </v-select>
                    <v-select v-model="cityCode" :label="$tx('City or municipality')" :items="cityItems" :disabled="!provinceCode" variant="outlined" density="compact" hide-details :menu-props="{ maxHeight: 320 }">
                      <template #item="{ props, item }"><v-list-item v-bind="props" :subtitle="item.raw?.citySubtitle" /></template>
                    </v-select>
                    <v-autocomplete v-model="barangayCode" :label="$tx('Barangay')" :items="barangayItems" :disabled="!cityCode" :loading="barangaysLoading" variant="outlined" density="compact" hide-details :menu-props="{ maxHeight: 320 }" :no-data-text="$tx('No barangays found for this city')" />
                    <v-text-field v-model="landmark" :label="$tx('Specific landmark (optional)')" variant="outlined" density="compact" hide-details />
                  </div>
                  <p v-if="selectedCity?.independent" class="address-note">{{ selectedCity.name }} {{ $tx('is an independent city in') }} {{ provinceName }}.</p>
                </section>

                <div v-if="phase !== 'ready' && phase !== 'calculating' && phase !== 'unavailable_items' && phase !== 'no_eligible_items'" class="checkout-status" :class="{ 'checkout-status--warning': phase === 'failed' }" role="status">
                  <span>{{ $tx(phaseMessage) }}</span>
                  <v-btn v-if="phase === 'failed'" size="small" variant="text" color="primary" @click="retryQuote">{{ $tx('Retry quote') }}</v-btn>
                </div>
                <div v-else-if="phase === 'calculating'" class="checkout-status" role="status"><v-progress-circular indeterminate size="17" width="2" />{{ $tx('Calculating transportation options.') }}</div>
                <p v-if="quote?.routing_status === 'coordinates_required'" class="address-note">{{ $tx('A road route could not be resolved for this address. Pickup remains available.') }}</p>

                <section v-for="group in quote?.seller_groups || []" :key="group.seller_id" class="checkout-panel delivery-panel" :aria-label="$tx('Transportation and delivery')">
                  <div class="section-heading"><h2>{{ $tx('Transportation') }}</h2><span>{{ sellerNames[group.seller_id] || $tx('Seller') }}</span></div>
                  <p class="route-address"><v-icon icon="mdi-map-marker" size="17" aria-hidden="true" />{{ pickupFor(group.seller_id)?.label || $tx('Public pickup locality not shared') }} <span aria-hidden="true">→</span> {{ formatAddressLine(addressSelection) }}</p>
                  <div class="route-visual">
                    <DeliveryRouteMap :destination="{ latitude: resolvedPoint?.latitude ?? null, longitude: resolvedPoint?.longitude ?? null }" :pickup="pickupFor(group.seller_id)" :distance-km="group.distance_km" :preview="previewsBySeller[group.seller_id] ?? null" />
                    <div v-if="roadOption(group)" class="route-metrics">
                      <div><span>{{ $tx('Quoted road distance') }}</span><strong>{{ Number(group.distance_km).toFixed(1) }} km</strong></div>
                      <div v-if="roadDuration(group) != null"><span>{{ $tx('Estimated drive') }}</span><strong>{{ formatDuration(roadDuration(group)) }}</strong></div>
                      <div v-if="roadVehicle(group)"><span>{{ $tx('Delivery vehicle') }}</span><strong>{{ $tx(vehicleLabel(roadVehicle(group))) }}</strong></div>
                    </div>
                    <p v-else class="route-unavailable">{{ $tx('Road delivery is unavailable for this destination. Check the available pickup option.') }}</p>
                    <p class="route-privacy">{{ $tx('Where available, the map uses a public pickup area. The quoted fee uses the private Seller dispatch route; the exact dispatch point is never shown.') }}</p>
                  </div>
                  <h3 class="options-heading">{{ t("cart.chooseDeliveryMethod") }}</h3>
                  <v-radio-group v-model="selections[group.seller_id]" density="compact" hide-details class="delivery-options">
                    <div v-for="option in group.options" :key="optionKey(option)" class="delivery-option" :class="{ 'delivery-option--selected': selections[group.seller_id] === optionKey(option) }" @click="selections[group.seller_id] = optionKey(option)">
                      <v-radio :value="optionKey(option)" color="primary" />
                      <span class="option-copy">
                        <strong><v-icon :icon="optionIcon(option)" size="18" aria-hidden="true" />{{ $tx(optionLabel(option)) }}</strong>
                        <small v-if="option.vehicle_type">{{ $tx(vehicleLabel(option.vehicle_type)) }}<template v-if="option.capacity_kg != null"> {{ $tx('· up to') }} {{ option.capacity_kg }} kg</template></small>
                        <small v-if="option.simulation">{{ $tx('Simulated estimate. No courier is booked.') }}</small>
                        <small v-if="option.method === 'buyer_pickup'">{{ $tx('Arrange pickup with the Seller before visiting.') }}</small>
                      </span>
                      <strong class="option-fee">{{ formatPricePhp(option.fee) }}</strong>
                    </div>
                  </v-radio-group>
                </section>

                <section class="checkout-panel payment-panel" aria-labelledby="payment-heading">
                  <div class="section-heading"><h2 id="payment-heading">{{ t("cart.paymentMethod") }}</h2><v-icon icon="mdi-wallet" size="21" aria-hidden="true" /></div>
                  <v-radio-group v-model="paymentMethod" density="compact" hide-details class="payment-options">
                    <div class="payment-option" :class="{ 'payment-option--selected': paymentMethod === 'ewallet' }" @click="paymentMethod = 'ewallet'">
                      <v-radio value="ewallet" color="primary" />
                      <v-icon icon="mdi-qrcode" size="23" aria-hidden="true" />
                      <span><strong>{{ t("cart.ewallet") }}</strong><small>{{ $tx('Full simulated payment') }}{{ totalAmount !== null ? ': ' + formatPricePhp(totalAmount) : ' after quotation' }}.</small></span>
                    </div>
                    <div class="payment-option" :class="{ 'payment-option--selected': paymentMethod === 'cod' }" @click="paymentMethod = 'cod'">
                      <v-radio value="cod" color="primary" />
                      <v-icon icon="mdi-cash" size="23" aria-hidden="true" />
                      <span><strong>{{ t("cart.cod") }}</strong><small>{{ $tx('20% simulated down payment') }}{{ totalAmount !== null ? ': ' + formatPricePhp(codSplit.deposit) : '' }}; {{ totalAmount !== null ? formatPricePhp(codSplit.balance) : $tx('remaining balance') }} {{ $tx('on delivery or pickup.') }}</small></span>
                    </div>
                  </v-radio-group>
                  <p class="simulation-note">{{ t("cart.paymentSimulatedNote") }}</p>
                </section>
                <div v-if="checkoutError" class="checkout-status checkout-status--warning" role="alert"><strong>{{ $tx('Order was not placed.') }}</strong><span>{{ $tx('Check your selection and try again.') }}</span><v-btn size="small" variant="text" color="primary" :loading="submitting" @click="confirmOrder">{{ $tx('Retry') }}</v-btn></div>
              </div>

              <aside class="order-summary" aria-labelledby="summary-heading">
                <div class="summary-inner">
                  <p class="section-kicker">{{ $tx('YOUR PURCHASE') }}</p>
                  <h2 id="summary-heading">{{ t("cart.orderSummary") }}</h2>
                  <div class="summary-row"><span>{{ t("cart.goodsSubtotal") }}</span><strong>{{ formatPricePhp(checkoutSubtotal) }}</strong></div>
                  <div class="summary-row"><span>{{ t("cart.transportation") }}</span><strong>{{ deliveryTotal === null ? t('cart.awaitingQuotation') : formatPricePhp(deliveryTotal) }}</strong></div>
                  <div class="summary-row summary-total"><span>{{ t("cart.orderTotal") }}</span><strong>{{ totalAmount === null ? t('cart.awaitingQuotation') : formatPricePhp(totalAmount) }}</strong></div>
                  <div class="summary-row"><span>{{ t("orders.payment") }}</span><strong>{{ paymentMethod === 'cod' ? t('cart.cod') : t('cart.ewallet') }}</strong></div>
                  <template v-if="totalAmount !== null">
                    <div class="summary-row summary-due"><span>{{ t("cart.payableNow") }}</span><strong>{{ formatPricePhp(paymentMethod === 'cod' ? codSplit.deposit : totalAmount) }}</strong></div>
                    <div v-if="paymentMethod === 'cod'" class="summary-row"><span>{{ $tx('Balance on delivery / pickup') }}</span><strong>{{ formatPricePhp(codSplit.balance) }}</strong></div>
                  </template>
                  <v-btn color="primary" variant="flat" class="text-white" block prepend-icon="mdi-qrcode-scan" :loading="submitting" :disabled="!canSubmit" @click="confirmOrder">{{ t("cart.proceedToPayment") }}</v-btn>
                  <p v-if="confirmHint" class="summary-hint" role="status">{{ $tx(confirmHint) }}</p>
                  <p class="summary-disclosure">{{ $tx('Final amounts and eligibility are confirmed by the server.') }}</p>
                </div>
              </aside>
            </div>
          </v-container>
        </section>
      </v-container>
      <SimulatedPaymentDialog v-model="paymentDialogOpen" :session="paymentSession" @paid="onPaymentSimulated" />
    </template>
  </InnerLayoutWrapper>
</template><script setup lang="ts">
import { tx, txQuantity } from "@/stores/locale";
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import InnerLayoutWrapper from "@/layouts/InnerLayoutWrapper.vue";
import { formatPricePhp } from "@/pages/hometab/utils/helpers";
import { recommendations } from "@/pages/hometab/data/recommendationsData";
import { useCartDataStore } from "@/stores/cartData";
import type { CartItem } from "@/stores/cartData";
import { useAuthUserStore } from "@/stores/authUser";
import { useI18n } from "@/stores/locale";
const { t } = useI18n();
import { matchBarangayByName } from "@/utils/userLocation";
import {
  isRepresentativeDemoImage,
  resolveDemoProductImageUrl,
} from "@/utils/demoProductImages";
import { confirmDeliveryCheckout, geocodeAddress, getDeliveryQuote, resolveRoutes, reverseGeocode } from "@/services/deliveryService";
import type { DeliveryDestination, DeliveryOption, DeliveryQuote, RoutePreview } from "@/services/deliveryService";
import { selectedDeliveryFeeTotal } from "@/services/deliveryCore";
import {
  getListingPurchaseEligibility,
  messageFromUnknownError,
  type ListingPurchaseEligibility,
} from "@/services/listingEligibilityService";
import {
  partitionItemsByEligibility,
  unavailableEligibility,
} from "@/services/listingEligibilityCore";
import { confirmPersistedCheckout } from "@/services/checkoutWorkflow";
import { fetchOrdersByIds, fetchOrdersByRequestId } from "@/services/ordersService";
import type { FulfillmentOrder } from "@/services/ordersService";
import DeliveryRouteMap from "@/pages/hometab/components/DeliveryRouteMap.vue";
import SimulatedPaymentDialog from "@/pages/hometab/components/SimulatedPaymentDialog.vue";
import { computeCodSplit, createCheckoutPayment } from "@/services/paymentService";
import type { CheckoutPaymentSession, PaymentMethod } from "@/services/paymentService";
import { getMarketplaceLocality } from "@/utils/marketplaceLocalities";
import { buildAddressQuery, formatAddressLine, getPsgcCitiesForProvince, getPsgcProvinces, loadPsgcBarangays, resolvePsgcAddress } from "@/utils/philippineAddress";
import type { PhilippineAddressSelection, PsgcBarangay } from "@/utils/philippineAddress";
import type { PsgcCity, PsgcProvince } from "@/data/philippineAddressIndex";
import { supabase } from "@/lib/supabase";

const route = useRoute();
const router = useRouter();
const cartStore = useCartDataStore();
const authStore = useAuthUserStore();
const prefilledFromProfile = ref(false);

const defaultPrice = 150;
const createCheckoutRequestId = () =>
  typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `${Date.now().toString(16).padStart(8, "0")}-0000-4000-8000-${Math.random().toString(16).slice(2, 14).padEnd(12, "0")}`;
const address = ref<{ provinceCode: string | null; cityCode: string | null; barangayCode: string | null; landmark: string }>({
  provinceCode: null,
  cityCode: null,
  barangayCode: null,
  landmark: "",
});
const provinces = ref<PsgcProvince[]>([]);
const cities = ref<PsgcCity[]>([]);
const barangays = ref<PsgcBarangay[]>([]);
const barangaysLoading = ref(false);
const gpsPoint = ref<{ latitude: number; longitude: number } | null>(null);
const resolvedPoint = ref<{ latitude: number; longitude: number; source: "gps" | "geocoded" } | null>(null);
const quote = ref<DeliveryQuote | null>(null);
const previewsBySeller = ref<Record<string, RoutePreview>>({});
const selections = ref<Record<string, string>>({});
const quoting = ref(false);
const submitting = ref(false);
const quoteError = ref("");
const checkoutError = ref("");
const checkoutRequestId = ref(createCheckoutRequestId());
const paymentMethod = ref<PaymentMethod>("ewallet");
const paymentSession = ref<CheckoutPaymentSession | null>(null);
const paymentDialogOpen = ref(false);
const locationStatus = ref<"idle" | "locating" | "resolving" | "ready" | "manual">("idle");
const locationMessage = ref("");
const sellerPickupAreas = ref<Record<string, { latitude: number; longitude: number; label: string } | null>>({});
const sellerNames = ref<Record<string, string>>({});
const eligibilityByListingId = ref<Record<number, ListingPurchaseEligibility>>({});
const eligibilityLoading = ref(false);
const eligibilityError = ref("");
const continueWithEligibleItems = ref(false);

const loadSellerNames = async (deliveryQuote: DeliveryQuote) => {
  const ids = deliveryQuote.seller_groups
    .map((group) => group.seller_id)
    .filter((id) => !sellerNames.value[id]);
  if (!ids.length) return;
  const { data, error } = await supabase.rpc("get_seller_display_names", { p_seller_ids: ids });
  if (!error && Array.isArray(data)) {
    for (const row of data as Array<{ seller_id: string; display_name: string | null }>) {
      if (row.display_name) sellerNames.value[row.seller_id] = row.display_name;
    }
  }
};
let suppressingAddressWatch = false;
let previewsKey = "";
let refreshToken = 0;
let eligibilityToken = 0;
let unavailableSignature = "";
let quoteTimer: ReturnType<typeof setTimeout> | null = null;

const cartItems = computed(() =>
  cartStore.items.map((item) => {
    const imageUrl = resolveDemoProductImageUrl({
      id: item.listingId ?? 0,
      seller_id: item.sellerId ?? null,
      title: item.title,
      image_url: item.image_url,
    });
    return imageUrl && imageUrl !== item.image_url
      ? { ...item, image_url: imageUrl }
      : item;
  }),
);
const itemCount = computed(() => cartStore.itemCount);
const partitionedCartItems = computed(() =>
  partitionItemsByEligibility(cartItems.value, eligibilityByListingId.value),
);
const eligibleCartItems = computed(() => partitionedCartItems.value.eligible);
const unavailableCartItems = computed(() => partitionedCartItems.value.unavailable);
const eligibilityReady = computed(() =>
  !eligibilityLoading.value && cartItems.value.every((item) =>
    !Number.isInteger(item.listingId) || Boolean(eligibilityByListingId.value[item.listingId as number]),
  ),
);
const unavailableItemsConfirmed = computed(() =>
  unavailableCartItems.value.length === 0 || continueWithEligibleItems.value,
);
const serverItems = computed(() => {
  if (!eligibilityReady.value || !unavailableItemsConfirmed.value) return [];
  return eligibleCartItems.value.map((item) => ({
    listing_id: item.listingId as number,
    quantity: item.quantity,
  }));
});
const checkoutSubtotal = computed(() =>
  eligibleCartItems.value.reduce((sum, item) => sum + item.price * item.quantity, 0),
);
const sellerNameForItem = (item: CartItem) => {
  const sellerId = item.sellerId || quote.value?.seller_groups.find((group) =>
    group.items.some((entry) => entry.listing_id === item.listingId),
  )?.seller_id;
  return sellerId ? sellerNames.value[sellerId] || "" : "";
};

const itemEligibilityMessage = (item: CartItem) => {
  if (!Number.isInteger(item.listingId)) {
    return "This cart item is not linked to a valid marketplace listing and cannot be purchased.";
  }
  const result = eligibilityByListingId.value[item.listingId as number];
  return result && !result.isEligible ? result.reasonMessage : null;
};

const provinceItems = computed(() =>
  provinces.value.map((province) => ({
    title: province.name,
    value: province.code,
    regionShort: regionShortName(province.regionName),
  })),
);
const provinceName = computed(() => provinces.value.find((province) => province.code === address.value.provinceCode)?.name ?? "");
const cityItems = computed(() =>
  cities.value.map((city) => ({
    title: city.independent ? `${city.name} (Independent City)` : city.name,
    value: city.code,
    citySubtitle: city.type === "municipality" ? "Municipality" : "City",
  })),
);
const selectedCity = computed(() => cities.value.find((city) => city.code === address.value.cityCode) ?? null);
const barangayItems = computed(() => barangays.value.map((barangay) => ({ title: barangay.name, value: barangay.code })));
const barangayName = computed(() => barangays.value.find((barangay) => barangay.code === address.value.barangayCode)?.name ?? "");
const addressSelection = computed<PhilippineAddressSelection>(() => ({
  provinceCode: address.value.provinceCode,
  provinceName: provinceName.value,
  cityCode: address.value.cityCode,
  cityName: selectedCity.value?.name ?? "",
  cityIndependent: selectedCity.value?.independent ?? false,
  barangayCode: address.value.barangayCode,
  barangayName: barangayName.value,
  landmark: address.value.landmark,
  regionCode: null,
  regionName: "",
}));

const provinceCode = computed({
  get: () => address.value.provinceCode,
  set: (value: string | null) => {
    if (!suppressingAddressWatch && value !== address.value.provinceCode) {
      address.value.cityCode = null;
      address.value.barangayCode = null;
    }
    address.value.provinceCode = value;
    void loadCitiesForProvince(value);
  },
});
const cityCode = computed({
  get: () => address.value.cityCode,
  set: (value: string | null) => {
    if (!suppressingAddressWatch && value !== address.value.cityCode) {
      address.value.barangayCode = null;
    }
    address.value.cityCode = value;
    void loadBarangaysForCity();
  },
});
const barangayCode = computed({
  get: () => address.value.barangayCode,
  set: (value: string | null) => {
    address.value.barangayCode = value;
  },
});
const landmark = computed({
  get: () => address.value.landmark,
  set: (value: string) => {
    address.value.landmark = value;
  },
});

const regionShortName = (regionName: string) => {
  const match = /\(([^)]+)\)\s*$/.exec(regionName);
  return match ? match[1] : regionName;
};

const loadCitiesForProvince = async (provinceCodeValue: string | null) => {
  cities.value = await getPsgcCitiesForProvince(provinceCodeValue);
};

const loadBarangaysForCity = async () => {
  const city = cities.value.find((candidate) => candidate.code === address.value.cityCode) ?? null;
  barangaysLoading.value = true;
  barangays.value = await loadPsgcBarangays(city);
  barangaysLoading.value = false;
};

const optionKey = (option: DeliveryOption) => `${option.method}|${option.service || ""}`;
const optionLabel = (option: DeliveryOption) =>
  option.method === "seller_delivery" ? "Seller Delivery" : option.method === "buyer_pickup" ? "Buyer Pickup" : option.label.replace(/_/g, " ");
const optionIcon = (option: DeliveryOption) =>
  option.method === "seller_delivery" ? "mdi-truck-delivery-outline" : option.method === "buyer_pickup" ? "mdi-map-marker-outline" : "mdi-package-variant-closed";
const vehicleLabel = (vehicle?: string) => {
  const labels: Record<string, string> = {
    motorcycle: "Motorcycle",
    car: "Car",
    pickup: "Pickup truck",
    van: "Van",
    truck: "Truck",
    cargo_vehicle: "Cargo vehicle",
    none: "None",
  };
  return labels[vehicle ?? ""] ?? (vehicle ?? "");
};
const formatDuration = (minutes: number | null | undefined) =>
  minutes == null ? "" : minutes >= 60 ? `${Math.floor(minutes / 60)} hr ${minutes % 60} min` : `${minutes} min`;

const roadOption = (group: NonNullable<DeliveryQuote["seller_groups"]>[number]) =>
  group.options.find((option) => option.distance_km != null);
const roadDuration = (group: NonNullable<DeliveryQuote["seller_groups"]>[number]) => roadOption(group)?.estimated_duration_minutes ?? null;
const roadVehicle = (group: NonNullable<DeliveryQuote["seller_groups"]>[number]) => roadOption(group)?.vehicle_type ?? undefined;

const deliveryTotal = computed(() =>
  selectedDeliveryFeeTotal(quote.value?.seller_groups, selections.value),
);
const totalAmount = computed(() =>
  deliveryTotal.value === null ? null : checkoutSubtotal.value + deliveryTotal.value,
);
const codSplit = computed(() => computeCodSplit(totalAmount.value ?? 0));

const phase = computed(() => {
  if (!cartItems.value.length) return "empty";
  if (!eligibilityReady.value) return "checking_items";
  if (unavailableCartItems.value.length && !continueWithEligibleItems.value) return "unavailable_items";
  if (!eligibleCartItems.value.length) return "no_eligible_items";
  if (locationStatus.value === "locating" || locationStatus.value === "resolving") return "resolving";
  if (!provinceName.value || !selectedCity.value) return "address_required";
  if (!address.value.barangayCode) return "barangay_required";
  if (quoteError.value) return "failed";
  if (quoting.value || !quote.value) return "calculating";
  return "ready";
});
const phaseMessage = computed(() => {
  switch (phase.value) {
    case "empty":
      return "Your cart is empty. Add items from the marketplace to see delivery options.";
    case "checking_items":
      return "Checking whether each product can be purchased.";
    case "unavailable_items":
      return "Confirm that checkout should continue with eligible products only, or remove the unavailable products.";
    case "no_eligible_items":
      return "No products in this cart are eligible for checkout. Remove unavailable products and choose a verified Seller listing.";
    case "address_required":
      return "Enter your province and city to see delivery options.";
    case "barangay_required":
      return tx("Select your barangay in {city} to confirm the delivery point.", { city: selectedCity.value?.name });
    case "resolving":
      return locationStatus.value === "locating" ? "Detecting your location…" : "Resolving your address…";
    case "failed":
      return "Delivery options could not be loaded. Check the address and retry.";
    default:
      return "";
  }
});

const canSubmit = computed(
  () =>
    quote.value !== null &&
    deliveryTotal.value !== null &&
    totalAmount.value !== null &&
    !quoting.value &&
    !quoteError.value &&
    eligibilityReady.value &&
    unavailableItemsConfirmed.value &&
    serverItems.value.length > 0 &&
    Boolean(address.value.provinceCode && address.value.cityCode && address.value.barangayCode) &&
    quote.value.seller_groups.every((group) => Boolean(selections.value[group.seller_id])) &&
    !submitting.value,
);
const confirmHint = computed(() => {
  if (!cartItems.value.length) return "Your cart is empty.";
  if (!eligibilityReady.value) return "Product availability is being checked.";
  if (unavailableCartItems.value.length && !continueWithEligibleItems.value) {
    return "Confirm checkout with eligible products only, or remove unavailable products.";
  }
  if (!eligibleCartItems.value.length) return "No eligible products are available for checkout.";
  if (!provinceName.value || !selectedCity.value) return "Select a province and city.";
  if (!address.value.barangayCode) return "Select a barangay.";
  if (quoteError.value) return "Delivery quotation failed. Check the address and retry.";
  if (!quote.value || quoting.value || deliveryTotal.value === null) return "Delivery options are being calculated.";
  if (quote.value.seller_groups.some((group) => !selections.value[group.seller_id])) return "Choose a delivery method for each Seller.";
  return "";
});

const refreshCartEligibility = async () => {
  const token = ++eligibilityToken;
  if (!cartItems.value.length) {
    eligibilityByListingId.value = {};
    eligibilityLoading.value = false;
    return;
  }
  const listingIds = cartItems.value
    .map((item) => item.listingId)
    .filter((id): id is number => Number.isInteger(id));

  eligibilityLoading.value = true;
  eligibilityError.value = "";
  let result: Record<number, ListingPurchaseEligibility> = {};

  try {
    result = await getListingPurchaseEligibility(listingIds);
  } catch {
    const message = "Purchase availability could not be verified. Please retry before checking out.";
    eligibilityError.value = message;
    result = Object.fromEntries(
      listingIds.map((listingId) => [listingId, unavailableEligibility(listingId, message)]),
    );
  } finally {
    if (token === eligibilityToken) eligibilityLoading.value = false;
  }

  if (token !== eligibilityToken) return;
  eligibilityByListingId.value = result;
  for (const item of cartItems.value) {
    if (!Number.isInteger(item.listingId)) continue;
    const eligibility = result[item.listingId as number];
    if (!eligibility) continue;
    cartStore.updateAvailability(
      item.id,
      eligibility.availableQuantity,
      eligibility.measurementUnit,
    );
  }

  const nextUnavailable = partitionItemsByEligibility(cartItems.value, result).unavailable;
  const nextSignature = nextUnavailable
    .map((item) => item.id)
    .sort()
    .join("|");
  if (nextSignature !== unavailableSignature) {
    continueWithEligibleItems.value = nextUnavailable.length === 0;
    unavailableSignature = nextSignature;
  }
};

const deriveSelections = (next: DeliveryQuote) => {
  const previous = selections.value;
  selections.value = Object.fromEntries(
    next.seller_groups.map((group) => {
      const prior = previous[group.seller_id];
      const stillAvailable = prior && group.options.some((option) => optionKey(option) === prior);
      return [group.seller_id, stillAvailable ? prior : group.options[0] ? optionKey(group.options[0]) : ""];
    }),
  );
};

const scheduleQuoteRefresh = (destinationChanged: boolean, delay = 600) => {
  if (quoteTimer) clearTimeout(quoteTimer);
  quoteTimer = setTimeout(() => void refreshQuote(destinationChanged), delay);
};

const refreshQuote = async (destinationChanged: boolean) => {
  const token = ++refreshToken;
  const items = serverItems.value;
  if (!items.length) {
    quote.value = null;
    quoteError.value = "";
    quoting.value = false;
    previewsBySeller.value = {};
    return;
  }
  const locality = selectedCity.value?.name ?? "";
  const province = provinceName.value;
  if (!locality || !province || !address.value.barangayCode) {
    quote.value = null;
    quoteError.value = "";
    quoting.value = false;
    return;
  }
  quoting.value = true;
  quoteError.value = "";
  try {
    let point = gpsPoint.value;
    if (!point) point = await resolveDestinationPoint();
    if (token !== refreshToken) return;
    resolvedPoint.value = point ? { ...point, source: gpsPoint.value ? "gps" : "geocoded" } : null;
    const destinationPayload: DeliveryDestination = point
      ? { locality, province, latitude: point.latitude, longitude: point.longitude }
      : { locality, province };
    let next = await getDeliveryQuote(destinationPayload, items);
    if (token !== refreshToken) return;
    if (point) {
      const sellerIds = next.seller_groups.map((group) => group.seller_id);
      const key = `${point.latitude},${point.longitude}`;
      const needRoutes = destinationChanged || previewsKey !== key || !Object.keys(previewsBySeller.value).length;
      if (sellerIds.length && needRoutes) {
        try {
          const resolution = await resolveRoutes(point, sellerIds);
          if (token !== refreshToken) return;
          previewsBySeller.value = Object.fromEntries(resolution.previews.map((preview) => [preview.seller_id, preview]));
          previewsKey = key;
          next = await getDeliveryQuote(destinationPayload, items);
          if (token !== refreshToken) return;
        } catch {
          // The preview map is optional; the quote stays safe and usable for pickup.
        }
      }
    }
    quote.value = next;
    deriveSelections(next);
    await loadSellerPickupAreas(next);
    void loadSellerNames(next);
  } catch (error) {
    if (token !== refreshToken) return;
    quote.value = null;
    quoteError.value = messageFromUnknownError(error, "Delivery quotation failed.");
  } finally {
    if (token === refreshToken) quoting.value = false;
  }
};

const retryQuote = () => {
  quoteError.value = "";
  scheduleQuoteRefresh(true, 0);
};

const resolveDestinationPoint = async (): Promise<{ latitude: number; longitude: number } | null> => {
  const selection = addressSelection.value;
  // The landmark is a note for the Seller; geocoding it can move the point to an
  // unrelated place with the same name.
  const candidates = [
    buildAddressQuery({ ...selection, landmark: "" }),
    [selection.cityName, selection.provinceName, "Philippines"].filter(Boolean).join(", "),
  ].filter((candidate, index, all) => candidate && all.indexOf(candidate) === index);
  for (const query of candidates) {
    try {
      const result = await geocodeAddress(query);
      if (Number.isFinite(result.latitude) && Number.isFinite(result.longitude)) {
        return { latitude: result.latitude, longitude: result.longitude };
      }
    } catch {
      // Try the next, more general candidate.
    }
  }
  return null;
};

const loadSellerPickupAreas = async (deliveryQuote: DeliveryQuote) => {
  const listingIds = deliveryQuote.seller_groups.flatMap((group) => group.items.map((item) => item.listing_id));
  if (!listingIds.length) return;
  const { data } = await supabase
    .from("listing_public_localities")
    .select("listing_id,pickup_locality,pickup_province")
    .in("listing_id", listingIds)
    .eq("publicly_confirmed", true);
  const next: Record<string, { latitude: number; longitude: number; label: string } | null> = {};
  for (const group of deliveryQuote.seller_groups) {
    const locality = (data || []).find((row) => group.items.some((item) => item.listing_id === row.listing_id));
    const mapped = locality ? getMarketplaceLocality(locality.pickup_locality, locality.pickup_province) : undefined;
    next[group.seller_id] =
      mapped && locality
        ? { latitude: mapped.coordinates[0], longitude: mapped.coordinates[1], label: `${locality.pickup_locality}, ${locality.pickup_province}` }
        : null;
  }
  sellerPickupAreas.value = next;
};

const pickupFor = (sellerId: string) => {
  const preview = previewsBySeller.value[sellerId];
  if (preview) {
    return { latitude: preview.origin_latitude, longitude: preview.origin_longitude, label: preview.origin_label };
  }
  return sellerPickupAreas.value[sellerId] ?? null;
};

const applyLocation = async (position: GeolocationPosition) => {
  const latitude = position.coords.latitude;
  const longitude = position.coords.longitude;
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
    throw new Error("Your browser returned an invalid location.");
  }
  locationStatus.value = "resolving";
  const result = await reverseGeocode(latitude, longitude);
  const resolved = await resolvePsgcAddress(result.locality, result.province);
  if (!resolved?.city) {
    gpsPoint.value = { latitude, longitude };
    resolvedPoint.value = { latitude, longitude, source: "gps" };
    locationStatus.value = "manual";
    locationMessage.value = "Your location was detected, but it could not be matched to the Philippine geographic registry. Select your province and city below.";
    return;
  }
  suppressingAddressWatch = true;
  address.value.provinceCode = resolved.provinceCode;
  address.value.cityCode = resolved.city.code;
  address.value.barangayCode = null;
  address.value.landmark = "";
  suppressingAddressWatch = false;
  await loadCitiesForProvince(resolved.provinceCode);
  await loadBarangaysForCity();
  gpsPoint.value = { latitude, longitude };
  resolvedPoint.value = { latitude, longitude, source: "gps" };
  locationStatus.value = "ready";
  locationMessage.value = tx("Detected: {city}, {province}. Select your barangay to confirm the delivery point.", { city: resolved.city.name, province: resolved.provinceName });
  scheduleQuoteRefresh(true, 0);
};

const useCurrentLocation = () => {
  quoteError.value = "";
  locationStatus.value = "locating";
  if (!navigator.geolocation) {
    locationStatus.value = "manual";
    locationMessage.value = "Location is not available in this browser. Enter your destination manually.";
    return;
  }
  navigator.geolocation.getCurrentPosition(
    (position) => {
      void applyLocation(position).catch(() => {
        locationStatus.value = "manual";
        locationMessage.value = "Location lookup could not be completed. Enter your destination manually.";
      });
    },
    (error) => {
      locationStatus.value = "manual";
      locationMessage.value =
        error.code === error.PERMISSION_DENIED
          ? "Location permission was denied. Enter your destination manually."
          : "Your location could not be determined. Enter your destination manually.";
    },
    { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 },
  );
};

const checkoutDestination = (): DeliveryDestination => ({
  locality: selectedCity.value?.name ?? "",
  province: provinceName.value,
  latitude: resolvedPoint.value?.latitude ?? null,
  longitude: resolvedPoint.value?.longitude ?? null,
  barangay: barangayName.value || null,
  landmark: address.value.landmark.trim() || null,
});

const checkoutSelections = () =>
  (quote.value?.seller_groups || []).map((group) => {
    const [method, service] = selections.value[group.seller_id].split("|");
    return { seller_id: group.seller_id, method: method as DeliveryOption["method"], ...(service ? { service } : {}) };
  });

const confirmOrder = async () => {
  if (submitting.value || !quote.value || !canSubmit.value) return;
  submitting.value = true;
  checkoutError.value = "";
  try {
    paymentSession.value = await createCheckoutPayment(
      checkoutDestination(),
      serverItems.value,
      checkoutSelections(),
      checkoutRequestId.value,
      paymentMethod.value,
    );
    paymentDialogOpen.value = true;
  } catch (error) {
    checkoutError.value = messageFromUnknownError(error, "Payment session could not be created.");
  } finally {
    submitting.value = false;
  }
};

const onPaymentSimulated = async () => {
  if (submitting.value || !paymentSession.value) return;
  submitting.value = true;
  checkoutError.value = "";
  try {
    const purchasedCartItemIds = eligibleCartItems.value.map((item) => item.id);
    const persisted = await confirmPersistedCheckout<FulfillmentOrder>({
      executeCheckout: () =>
        confirmDeliveryCheckout(
          checkoutDestination(),
          serverItems.value,
          checkoutSelections(),
          checkoutRequestId.value,
          paymentSession.value?.payment_reference ?? "",
        ),
      readByRequestId: () => fetchOrdersByRequestId(checkoutRequestId.value),
      readByIds: fetchOrdersByIds,
    });
    // Success is committed locally only after the server-authoritative
    // persisted read above has succeeded. Keep this as the final mutation so
    // any failure before it leaves the cart and request id intact.
    const orderId = persisted[0].id;
    cartStore.removeItems(purchasedCartItemIds);
    quote.value = null;
    selections.value = {};
    checkoutRequestId.value = createCheckoutRequestId();
    paymentDialogOpen.value = false;
    paymentSession.value = null;
    void router.push({ path: "/orders", query: { order: orderId, placed: "1" } });
  } catch (error) {
    paymentDialogOpen.value = false;
    checkoutError.value = messageFromUnknownError(error, "Order confirmation failed.");
  } finally {
    submitting.value = false;
  }
};

watch(
  () => [address.value.provinceCode, address.value.cityCode, address.value.barangayCode, address.value.landmark] as const,
  ([province, city], previous) => {
    if (suppressingAddressWatch) return;
    // Barangay and landmark refine the address without moving a confirmed GPS point.
    if (previous && (province !== previous[0] || city !== previous[1])) gpsPoint.value = null;
    quote.value = null;
    ++refreshToken;
    quoting.value = false;
    if (!submitting.value) {
      checkoutRequestId.value = createCheckoutRequestId();
      paymentSession.value = null;
    }
    scheduleQuoteRefresh(true);
  },
);

watch(
  () => cartItems.value.map((item) => `${item.listingId}:${item.quantity}`).join("|"),
  () => {
    quote.value = null;
    ++refreshToken;
    quoting.value = false;
    if (!cartItems.value.length) {
      eligibilityByListingId.value = {};
      previewsBySeller.value = {};
      selections.value = {};
      quoteError.value = "";
      return;
    }
    if (!submitting.value) {
      checkoutRequestId.value = createCheckoutRequestId();
      paymentSession.value = null;
    }
    void refreshCartEligibility().then(() => scheduleQuoteRefresh(false, 400));
  },
);

watch(continueWithEligibleItems, () => {
  if (!submitting.value) {
    checkoutRequestId.value = createCheckoutRequestId();
    paymentSession.value = null;
  }
  scheduleQuoteRefresh(false, 0);
});

watch(
  () => route.query.item,
  (value) => {
    const selectedId = typeof value === "string" ? value : "";
    if (!selectedId) return;

    const selected = recommendations.find((item) => item.id === selectedId);
    if (!selected) return;

    const existing = cartStore.getItemById(selected.id);
    if (existing) {
      cartStore.updateQuantity(selected.id, existing.quantity + 1);
      return;
    }

    cartStore.addItem({
      id: selected.id,
      listingId: Number(selected.id.replace(/^listing-/, "")) || undefined,
      title: selected.title,
      subtitle: selected.subtitle,
      tag: selected.tag,
      price: defaultPrice,
      quantity: 1,
      image_url: selected.image_url,
    });
  },
  { immediate: true },
);

const increaseQuantity = (id: string, quantity: number) => {
  cartStore.updateQuantity(id, quantity + 1);
};

const decreaseQuantity = (id: string, quantity: number) => {
  cartStore.updateQuantity(id, quantity - 1);
};

const applySavedProfileLocationDefault = async () => {
  const saved = authStore.savedLocation;
  if (!saved) return false;
  let targetProvinceCode = saved.provinceCode || null;
  let targetCityCode = saved.cityCode || null;
  if (!targetProvinceCode || !targetCityCode) {
    const resolved = await resolvePsgcAddress(saved.cityName, saved.provinceName);
    if (!resolved?.city) return false;
    targetProvinceCode = resolved.provinceCode;
    targetCityCode = resolved.city.code;
  }

  suppressingAddressWatch = true;
  address.value.provinceCode = targetProvinceCode;
  await loadCitiesForProvince(targetProvinceCode);
  address.value.cityCode = targetCityCode;
  await loadBarangaysForCity();
  if (saved.barangayCode && barangays.value.some((b) => b.code === saved.barangayCode)) {
    address.value.barangayCode = saved.barangayCode;
  } else if (saved.barangayName) {
    address.value.barangayCode = matchBarangayByName(barangays.value, saved.barangayName)?.code ?? null;
  }
  address.value.landmark = saved.addressDetails || "";
  suppressingAddressWatch = false;

  if (saved.precision === "gps" || saved.precision === "pin") {
    gpsPoint.value = { latitude: saved.latitude, longitude: saved.longitude };
    resolvedPoint.value = { latitude: saved.latitude, longitude: saved.longitude, source: "gps" };
  } else {
    resolvedPoint.value = { latitude: saved.latitude, longitude: saved.longitude, source: "geocoded" };
  }

  prefilledFromProfile.value = true;
  locationStatus.value = "ready";
  if (address.value.barangayCode) {
    scheduleQuoteRefresh(true, 0);
  }
  return true;
};

const initCheckoutLocation = async () => {
  const usedSaved = await applySavedProfileLocationDefault();
  if (!usedSaved) {
    useCurrentLocation();
  }
};

const removeItem = (id: string) => {
  cartStore.removeItem(id);
};

onMounted(async () => {
  if (!cartItems.value.length) return;
  await refreshCartEligibility();
  provinces.value = await getPsgcProvinces();
  void initCheckoutLocation();
});
onUnmounted(() => {
  if (quoteTimer) clearTimeout(quoteTimer);
});
</script>

<style scoped>
.cart-section { padding: 22px 0 58px; }
.cart-container { max-width: 1512px; }
.cart-heading { display: flex; align-items: end; justify-content: space-between; gap: 16px; margin-bottom: 22px; }
.section-kicker { margin: 0 0 5px; color: rgb(var(--v-theme-primary)); font-size: 10px; font-weight: 800; letter-spacing: .12em; }
.cart-heading h1, .empty-cart h2, .order-summary h2, .section-heading h2 { color: rgb(var(--v-theme-on-surface)); font-family: Georgia, serif; font-weight: 500; }
.cart-heading h1 { margin: 0; font-size: clamp(30px, 3vw, 38px); line-height: 1.15; }
.heading-subtitle { margin: 6px 0 0; color: rgb(var(--v-theme-on-surface-variant)); font-size: 13px; }
.continue-link { min-height: 42px; border-radius: 3px; }
.empty-cart { display: flex; flex-direction: column; align-items: center; max-width: 680px; margin: 32px auto 80px; padding: clamp(38px, 7vw, 75px) 20px; border: 1px solid rgba(var(--v-theme-on-surface), .13); background: rgb(var(--v-theme-surface)); text-align: center; }
.empty-cart .v-icon { color: rgb(var(--v-theme-primary)); }
.empty-cart h2 { margin: 17px 0 7px; font-size: 29px; }
.empty-cart p { margin: 0 0 23px; color: rgb(var(--v-theme-on-surface-variant)); font-size: 14px; }
.empty-cart :deep(.v-btn) { min-height: 44px; border-radius: 3px; }
.checkout-layout { display: grid; grid-template-columns: minmax(0, 1.85fr) minmax(290px, .85fr); align-items: start; gap: 24px; }
.checkout-main { display: flex; flex-direction: column; gap: 18px; min-width: 0; }
.cart-goods, .checkout-panel, .order-summary { min-width: 0; border: 1px solid rgba(var(--v-theme-on-surface), .13); background: rgb(var(--v-theme-surface)); }
.cart-goods, .checkout-panel { padding: 18px 20px 20px; }
.section-heading { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; margin-bottom: 14px; }
.section-heading h2 { margin: 0; font-size: 23px; line-height: 1.25; }
.section-heading > span { color: rgb(var(--v-theme-on-surface-variant)); font-size: 12px; }
.section-heading .v-icon { color: rgb(var(--v-theme-primary)); }
.cart-lines { border-top: 1px solid rgba(var(--v-theme-on-surface), .13); }
.cart-line { display: grid; grid-template-columns: 100px minmax(0, 1fr) auto; gap: 15px; padding: 16px 0; border-bottom: 1px solid rgba(var(--v-theme-on-surface), .13); }
.cart-line:last-child { padding-bottom: 0; border-bottom: 0; }
.line-media { display: grid; place-items: center; width: 100px; height: 100px; overflow: hidden; background: rgb(var(--v-theme-surface-variant)); color: rgb(var(--v-theme-on-surface-variant)); }
.line-media .v-img { width: 100%; height: 100%; }
.line-copy { min-width: 0; }
.line-demo-photo-label { display: inline-block; margin-bottom: 4px; padding: 3px 6px; border: 1px solid rgba(var(--v-theme-primary), .3); color: rgb(var(--v-theme-primary)); font-size: 9px; font-weight: 700; letter-spacing: .04em; line-height: 1.2; text-transform: uppercase; }
.line-category { color: rgb(var(--v-theme-primary)); font-size: 10px; font-weight: 800; letter-spacing: .09em; text-transform: uppercase; }
.line-copy h3 { margin: 3px 0 4px; overflow-wrap: anywhere; font-size: 16px; line-height: 1.3; }
.line-copy p { margin: 2px 0; color: rgb(var(--v-theme-on-surface-variant)); font-size: 12px; line-height: 1.4; }
.line-copy .line-unit { color: rgb(var(--v-theme-on-surface)); font-weight: 700; }
.line-unit span { color: rgb(var(--v-theme-on-surface-variant)); font-weight: 400; }
.line-copy .line-warning { margin-top: 6px; color: rgb(var(--v-theme-warning)); }
.line-controls { display: flex; align-items: center; justify-content: flex-end; gap: 15px; align-self: center; }
.quantity-control { display: inline-flex; align-items: center; border: 1px solid rgba(var(--v-theme-on-surface), .22); border-radius: 3px; }
.quantity-control button { display: grid; place-items: center; width: 34px; height: 36px; color: rgb(var(--v-theme-on-surface)); }
.quantity-control button:disabled { opacity: .35; cursor: not-allowed; }
.quantity-control span { min-width: 25px; text-align: center; font-size: 13px; font-weight: 700; }
.line-total { min-width: 78px; font-size: 15px; text-align: right; white-space: nowrap; }
.remove-line { display: grid; place-items: center; width: 36px; height: 36px; color: rgb(var(--v-theme-on-surface-variant)); }
.remove-line:hover { color: rgb(var(--v-theme-error)); }
.quantity-control button:focus-visible, .remove-line:focus-visible { outline: 2px solid rgb(var(--v-theme-primary)); outline-offset: 2px; }
.address-intro { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px 16px; margin-bottom: 16px; }
.address-intro p { margin: 0; color: rgb(var(--v-theme-on-surface-variant)); font-size: 13px; }
.address-intro .v-btn { min-height: 40px; border-radius: 3px; }
.location-message, .address-note { margin: 0 0 13px; color: rgb(var(--v-theme-on-surface-variant)); font-size: 12px; line-height: 1.5; }
.address-fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px 12px; }
.address-fields > * { min-width: 0; }
.address-fields :deep(.v-field) { border-radius: 3px; }
.address-fields :deep(.v-field__input) { min-height: 46px; }
.checkout-status { display: flex; align-items: center; flex-wrap: wrap; gap: 7px; padding: 11px 14px; border-left: 3px solid rgb(var(--v-theme-primary)); background: rgba(var(--v-theme-primary), .06); color: rgb(var(--v-theme-on-surface)); font-size: 12px; line-height: 1.5; }
.checkout-status--warning { border-color: rgb(var(--v-theme-warning)); background: rgba(var(--v-theme-warning), .09); }
.checkout-status .v-checkbox { flex-basis: 100%; }
.checkout-status small { flex-basis: 100%; }
.route-address { display: flex; align-items: center; flex-wrap: wrap; gap: 5px; margin: 0 0 12px; color: rgb(var(--v-theme-on-surface-variant)); font-size: 12px; }
.route-address .v-icon { color: rgb(var(--v-theme-primary)); }
.route-visual { border: 1px solid rgba(var(--v-theme-on-surface), .13); }
.route-visual :deep(.delivery-route-map) { height: clamp(260px, 27vw, 340px); border-radius: 0; }
.route-metrics { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; padding: 13px 15px; }
.route-metrics div { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.route-metrics span { color: rgb(var(--v-theme-on-surface-variant)); font-size: 11px; }
.route-metrics strong { font-size: 17px; line-height: 1.3; }
.route-privacy, .route-unavailable { margin: 0; padding: 8px 15px 12px; color: rgb(var(--v-theme-on-surface-variant)); font-size: 11px; line-height: 1.45; }
.route-unavailable { padding-top: 13px; font-size: 12px; }
.options-heading { margin: 19px 0 9px; font-size: 13px; }
.delivery-options, .payment-options { margin: 0; }
.delivery-option, .payment-option { display: flex; align-items: center; gap: 8px; min-width: 0; margin-bottom: 8px; padding: 9px 11px; border: 1px solid rgba(var(--v-theme-on-surface), .18); cursor: pointer; }
.delivery-option:last-child, .payment-option:last-child { margin-bottom: 0; }
.delivery-option--selected, .payment-option--selected { border-color: rgb(var(--v-theme-primary)); background: rgba(var(--v-theme-primary), .055); }
.delivery-option :deep(.v-selection-control), .payment-option :deep(.v-selection-control) { flex: none; }
.option-copy { display: flex; flex: 1; flex-direction: column; min-width: 0; }
.option-copy strong { display: flex; align-items: center; gap: 6px; font-size: 13px; }
.option-copy small, .payment-option small { color: rgb(var(--v-theme-on-surface-variant)); font-size: 11px; line-height: 1.4; }
.option-fee { flex: none; font-size: 14px; white-space: nowrap; }
.payment-option > .v-icon { flex: none; color: rgb(var(--v-theme-primary)); }
.payment-option > span { display: flex; flex-direction: column; min-width: 0; }
.payment-option strong { font-size: 13px; }
.simulation-note { margin: 10px 0 0; color: rgb(var(--v-theme-on-surface-variant)); font-size: 11px; }
.order-summary { position: sticky; top: 18px; }
.summary-inner { padding: 22px 21px; }
.order-summary h2 { margin: 0 0 21px; font-size: 27px; }
.summary-row { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; margin: 10px 0; color: rgb(var(--v-theme-on-surface-variant)); font-size: 12px; }
.summary-row strong { color: rgb(var(--v-theme-on-surface)); text-align: right; font-size: 13px; }
.summary-total { margin-top: 17px; padding-top: 17px; border-top: 1px solid rgba(var(--v-theme-on-surface), .16); color: rgb(var(--v-theme-on-surface)); font-size: 14px; font-weight: 700; }
.summary-total strong { font-size: 19px; }
.summary-due { margin-top: 15px; padding-top: 15px; border-top: 1px solid rgba(var(--v-theme-on-surface), .16); color: rgb(var(--v-theme-primary)); font-weight: 700; }
.summary-due strong { color: rgb(var(--v-theme-primary)); font-size: 17px; }
.order-summary :deep(.v-btn) { min-height: 46px; height: auto; margin-top: 18px; padding: 8px 10px; border-radius: 3px; }
.order-summary :deep(.v-btn__content) { white-space: normal; text-align: center; }
.summary-hint, .summary-disclosure { margin: 10px 0 0; color: rgb(var(--v-theme-on-surface-variant)); font-size: 11px; line-height: 1.45; }
.summary-disclosure { margin-top: 14px; }
@media (max-width: 1250px) { .cart-line { grid-template-columns: 88px minmax(0, 1fr); } .line-media { width: 88px; height: 88px; } .line-controls { grid-column: 2; justify-content: space-between; } }
@media (max-width: 980px) { .checkout-layout { grid-template-columns: 1fr; } .order-summary { position: static; } }
@media (max-width: 600px) {
  .cart-section { padding-top: 14px; }
  .cart-heading { align-items: start; }
  .continue-link { display: none; }
  .cart-goods, .checkout-panel { padding: 15px 13px; }
  .cart-line { grid-template-columns: 82px minmax(0, 1fr); gap: 10px; }
  .line-media { width: 82px; height: 82px; }
  .line-controls { grid-column: 1 / -1; justify-content: space-between; }
  .address-fields { grid-template-columns: 1fr; }
  .address-intro .v-btn { width: 100%; }
  .route-visual :deep(.delivery-route-map) { height: 270px; }
  .route-metrics { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .payment-option { gap: 5px; padding: 9px 7px; }
}
</style>
