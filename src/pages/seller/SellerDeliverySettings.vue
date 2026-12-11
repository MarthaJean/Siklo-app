<script setup lang="ts">
import { tx } from "@/stores/locale";
import { computed, nextTick, onMounted, ref, watch } from "vue";
import { useToast } from "vue-toastification";
import { supabase } from "@/lib/supabase";
import { useAuthUserStore } from "@/stores/authUser";
import { geocodeAddress, reverseGeocode } from "@/services/deliveryService";
import DeliveryRouteMap from "@/pages/hometab/components/DeliveryRouteMap.vue";
import {
  buildAddressQuery,
  getPsgcCitiesForProvince,
  getPsgcProvinces,
  loadPsgcBarangays,
  resolvePsgcAddress,
} from "@/utils/philippineAddress";
import type { PhilippineAddressSelection, PsgcBarangay } from "@/utils/philippineAddress";
import type { PsgcCity, PsgcProvince } from "@/data/philippineAddressIndex";

type DeliverySettings = {
  seller_delivery_enabled: boolean;
  buyer_pickup_enabled: boolean;
  vehicle_type: string;
  capacity_kg: number | null;
  base_fee: number;
  rate_per_km: number;
  max_distance_km: number | null;
};

type DispatchLocation = {
  locality: string;
  province: string;
  landmark: string;
  latitude: number | null;
  longitude: number | null;
};

type MapPoint = { latitude: number; longitude: number };

const toast = useToast();
const authStore = useAuthUserStore();

const loading = ref(true);
const saving = ref(false);
const resolvingLocation = ref(false);

// Separate states: an address lookup failure must never hide the form or map.
const loadError = ref("");
const locationMessage = ref("");
const locationTone = ref<"info" | "warning" | "success">("info");
const validationError = ref("");
const saveError = ref("");

const dispatchChanged = ref(false);
const pointSource = ref<"saved" | "gps" | "map" | "address" | null>(null);
let suppressingAddressWatch = false;
let latestLocationRequest = 0;

const form = ref<DeliverySettings>({
  seller_delivery_enabled: false,
  buyer_pickup_enabled: true,
  vehicle_type: "none",
  capacity_kg: null,
  base_fee: 0,
  rate_per_km: 0,
  max_distance_km: null,
});
const dispatch = ref<DispatchLocation>({
  locality: "",
  province: "",
  landmark: "",
  latitude: null,
  longitude: null,
});
const point = ref<MapPoint | null>(null);
const proposedAddressPoint = ref<MapPoint | null>(null);
const addressPointDialog = ref(false);

const provinces = ref<PsgcProvince[]>([]);
const cities = ref<PsgcCity[]>([]);
const barangays = ref<PsgcBarangay[]>([]);
const provinceCode = ref<string | null>(null);
const cityCode = ref<string | null>(null);
const barangayCode = ref<string | null>(null);

const vehicleOptions = [
  { title: "Motorcycle", value: "motorcycle" },
  { title: "Car", value: "car" },
  { title: "Pickup truck", value: "pickup" },
  { title: "Van", value: "van" },
  { title: "Truck", value: "truck" },
  { title: "No vehicle", value: "none" },
];

const selectedProvince = computed(() => provinces.value.find((item) => item.code === provinceCode.value) ?? null);
const selectedCity = computed(() => cities.value.find((item) => item.code === cityCode.value) ?? null);
const selectedBarangay = computed(() => barangays.value.find((item) => item.code === barangayCode.value) ?? null);

const addressSelection = computed<PhilippineAddressSelection>(() => ({
  provinceCode: provinceCode.value,
  provinceName: selectedProvince.value?.name || dispatch.value.province,
  cityCode: cityCode.value,
  cityName: selectedCity.value?.name || dispatch.value.locality,
  cityIndependent: selectedCity.value?.independent ?? false,
  barangayCode: barangayCode.value,
  barangayName: selectedBarangay.value?.name || "",
  landmark: dispatch.value.landmark,
  regionCode: selectedProvince.value?.regionCode ?? null,
  regionName: selectedProvince.value?.regionName ?? "",
}));

const exactPointConfirmed = computed(() =>
  point.value !== null &&
  (pointSource.value === "gps" || pointSource.value === "map" || pointSource.value === "saved" || pointSource.value === "address"),
);

const isExact = (value: number | null | undefined, min: number, max: number) =>
  typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;

const setLocationMessage = (message: string, tone: "info" | "warning" | "success") => {
  locationMessage.value = message;
  locationTone.value = tone;
};

// Only these explicit actions may replace confirmed coordinates. Address
// metadata edits never call this function.
const applyPoint = (next: MapPoint, source: "gps" | "map" | "address") => {
  if (!isExact(next.latitude, -90, 90) || !isExact(next.longitude, -180, 180)) {
    setLocationMessage("That point is outside the supported coordinate range. Choose another point on the map.", "warning");
    return;
  }
  point.value = next;
  dispatch.value.latitude = next.latitude;
  dispatch.value.longitude = next.longitude;
  pointSource.value = source;
  dispatchChanged.value = true;
};

const matchBarangay = (name: string | undefined | null) => {
  if (!name) return null;
  const needle = name.toLowerCase().replace(/\bbarangay\b/g, "").trim();
  return barangays.value.find((barangay) => barangay.name.toLowerCase() === needle)
    ?? barangays.value.find((barangay) => needle.includes(barangay.name.toLowerCase()))
    ?? null;
};

/**
 * Fills only missing address metadata. Existing selections (especially a
 * manually chosen barangay) and confirmed coordinates are never replaced.
 */
const setAddressFromGeocoder = async (
  locality: string,
  province: string,
  barangayName?: string,
): Promise<{ resolved: Awaited<ReturnType<typeof resolvePsgcAddress>> | null; conflict: boolean }> => {
  const resolved = await resolvePsgcAddress(locality, province);
  if (!resolved) return { resolved: null, conflict: false };

  const conflict = Boolean(
    (provinceCode.value && provinceCode.value !== resolved.provinceCode) ||
      (cityCode.value && resolved.city && cityCode.value !== resolved.city.code),
  );

  suppressingAddressWatch = true;
  try {
    if (!provinceCode.value) provinceCode.value = resolved.provinceCode;
    const activeProvinceCode = provinceCode.value ?? resolved.provinceCode;
    cities.value = await getPsgcCitiesForProvince(activeProvinceCode);
    if (!cityCode.value && resolved.city) cityCode.value = resolved.city.code;

    const activeCity = cities.value.find((city) => city.code === cityCode.value) ?? resolved.city ?? null;
    barangays.value = activeCity ? await loadPsgcBarangays(activeCity) : [];

    if (!dispatch.value.province) {
      dispatch.value.province = provinces.value.find((item) => item.code === activeProvinceCode)?.name ?? resolved.provinceName;
    }
    if (!dispatch.value.locality) dispatch.value.locality = activeCity?.name ?? locality;

    if (!barangayCode.value) {
      const matched = matchBarangay(barangayName ?? locality);
      if (matched) {
        barangayCode.value = matched.code;
        dispatch.value.locality = matched.name;
      }
    }
    await nextTick();
  } finally {
    suppressingAddressWatch = false;
  }
  return { resolved, conflict };
};

/** Neutral instructions for only the field still missing; clears stale warnings. */
const confirmAddressStatus = () => {
  if (!dispatch.value.province.trim()) {
    setLocationMessage("Select the province for this dispatch point.", "info");
  } else if (!cityCode.value) {
    setLocationMessage("Select the city or municipality for this dispatch point.", "info");
  } else if (!barangayCode.value) {
    setLocationMessage("Select the barangay for this dispatch point.", "info");
  } else {
    setLocationMessage("Dispatch point and Philippine address confirmed.", "success");
  }
};

/** Same graded fallback chain used by Buyer checkout; never fabricates a point. */
const resolveAddressPoint = async (): Promise<MapPoint | null> => {
  const selection = addressSelection.value;
  const candidates = [
    buildAddressQuery(selection),
    buildAddressQuery({ ...selection, landmark: "" }),
    [selection.cityName, selection.provinceName, "Philippines"].filter(Boolean).join(", "),
  ].filter((query, index, all) => query && all.indexOf(query) === index);

  for (const query of candidates) {
    try {
      const result = await geocodeAddress(query);
      if (isExact(result.latitude, -90, 90) && isExact(result.longitude, -180, 180)) {
        return {
          latitude: Number(result.latitude.toFixed(6)),
          longitude: Number(result.longitude.toFixed(6)),
        };
      }
    } catch {
      // Try the next, more general candidate (same as Buyer checkout).
    }
  }
  return null;
};

/** Explicit, user-initiated address point discovery; never called by watchers. */
const useAddressPoint = async () => {
  const requestId = ++latestLocationRequest;
  resolvingLocation.value = true;
  try {
    const resolved = await resolveAddressPoint();
    if (requestId !== latestLocationRequest) return;
    if (!resolved) {
      setLocationMessage("Address lookup could not find a point. Use My Current Location or click the map.", "warning");
      return;
    }
    proposedAddressPoint.value = resolved;
    addressPointDialog.value = true;
  } finally {
    if (requestId === latestLocationRequest) resolvingLocation.value = false;
  }
};

const confirmAddressPoint = () => {
  const proposed = proposedAddressPoint.value;
  if (!proposed) return;
  applyPoint(proposed, "address");
  proposedAddressPoint.value = null;
  addressPointDialog.value = false;
  setLocationMessage("Approximate address point confirmed. Click the map to refine it if needed.", "info");
};

const cancelAddressPoint = () => {
  proposedAddressPoint.value = null;
  addressPointDialog.value = false;
  setLocationMessage("Approximate point not applied. Your confirmed dispatch point is unchanged.", "info");
};

const applyCurrentPosition = async (position: GeolocationPosition, requestId: number) => {
  const latitude = position.coords.latitude;
  const longitude = position.coords.longitude;
  if (!isExact(latitude, -90, 90) || !isExact(longitude, -180, 180)) {
    setLocationMessage("Your browser returned an invalid location. Select the point on the map instead.", "warning");
    return;
  }

  resolvingLocation.value = true;
  try {
    let result: Awaited<ReturnType<typeof reverseGeocode>> | null = null;
    try {
      result = await reverseGeocode(latitude, longitude);
    } catch {
      // The exact GPS point is still usable when address lookup is unavailable.
    }

    if (requestId !== latestLocationRequest) return;

    let fill: Awaited<ReturnType<typeof setAddressFromGeocoder>> | null = null;
    if (result?.locality || result?.province) {
      try {
        fill = await setAddressFromGeocoder(result.locality, result.province, result.barangay);
      } catch {
        // Keep the point; address fields can be selected manually.
      }
    }
    if (requestId !== latestLocationRequest) return;

    applyPoint(
      { latitude: Number(latitude.toFixed(6)), longitude: Number(longitude.toFixed(6)) },
      "gps",
    );

    const detected = fill?.resolved
      ? `Detected: ${fill.resolved.city?.name ?? result?.locality ?? ""}, ${fill.resolved.provinceName}. `
      : "GPS point confirmed. Address details could not be identified automatically. ";
    confirmAddressStatus();
    if (fill?.conflict) {
      setLocationMessage("The detected address differs from your selection. The dispatch point is unchanged; adjust the address or click a new point on the map.", "warning");
    } else {
      setLocationMessage(`${detected}${locationMessage.value}`, locationTone.value);
    }
  } finally {
    resolvingLocation.value = false;
  }
};

const useCurrentLocation = () => {
  if (!navigator.geolocation) {
    setLocationMessage("Location is not available in this browser. Select the point on the map instead.", "warning");
    return;
  }
  const requestId = ++latestLocationRequest;
  navigator.geolocation.getCurrentPosition(
    (position) => {
      if (requestId === latestLocationRequest) void applyCurrentPosition(position, requestId);
    },
    (error) => {
      if (requestId !== latestLocationRequest) return;
      setLocationMessage(
        error.code === error.PERMISSION_DENIED
          ? "Location permission was denied. Select province, city and barangay, then confirm the point on the map."
          : "Your location could not be determined. Select the point on the map instead.",
        "warning",
      );
    },
    { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 },
  );
};

const selectMapPoint = async (next: MapPoint) => {
  const requestId = ++latestLocationRequest;
  applyPoint(next, "map");
  setLocationMessage("Exact dispatch point confirmed on the map.", "success");
  try {
    const result = await reverseGeocode(next.latitude, next.longitude);
    if (requestId !== latestLocationRequest) return;
    if (result?.locality || result?.province) {
      const fill = await setAddressFromGeocoder(result.locality, result.province, result.barangay);
      if (fill.conflict) {
        setLocationMessage("The point is outside the selected address. The dispatch point is unchanged; adjust the address or click a new point on the map.", "warning");
      }
    }
  } catch {
    if (requestId !== latestLocationRequest) return;
    setLocationMessage("Exact point saved from the map. Address labels could not be refreshed; you can edit them above.", "info");
    return;
  }
  if (requestId !== latestLocationRequest) return;
  if (locationTone.value !== "warning") confirmAddressStatus();
};

const load = async () => {
  const sellerId = authStore.userData?.id;
  if (!sellerId) {
    loadError.value = "Sign in as a seller to manage delivery settings.";
    loading.value = false;
    return;
  }
  loading.value = true;
  loadError.value = "";
  const [{ data, error: requestError }, { data: dispatchData, error: dispatchError }, provinceData] = await Promise.all([
    supabase
      .from("seller_delivery_settings")
      .select("seller_delivery_enabled, buyer_pickup_enabled, vehicle_type, capacity_kg, base_fee, rate_per_km, max_distance_km")
      .eq("seller_id", sellerId)
      .maybeSingle(),
    supabase
      .from("seller_dispatch_locations")
      .select("locality, province, latitude, longitude")
      .eq("seller_id", sellerId)
      .maybeSingle(),
    getPsgcProvinces(),
  ]);

  provinces.value = provinceData;
  if (requestError || dispatchError) {
    loadError.value = requestError?.message || dispatchError?.message || "Unable to load delivery settings.";
  }
  if (data) form.value = { ...form.value, ...data };
  if (dispatchData) {
    dispatch.value = { ...dispatch.value, ...dispatchData, landmark: dispatch.value.landmark };
    if (isExact(dispatchData.latitude, -90, 90) && isExact(dispatchData.longitude, -180, 180)) {
      point.value = { latitude: dispatchData.latitude!, longitude: dispatchData.longitude! };
      pointSource.value = "saved";
    }
  }
  if (dispatch.value.locality || dispatch.value.province) {
    await setAddressFromGeocoder(dispatch.value.locality, dispatch.value.province, dispatch.value.locality);
  }
  dispatchChanged.value = false;
  loading.value = false;
};

// Address edits only change metadata. Confirmed coordinates are never touched.
watch(provinceCode, async (code) => {
  if (suppressingAddressWatch) return;
  cities.value = code ? await getPsgcCitiesForProvince(code) : [];
  barangays.value = [];
  cityCode.value = null;
  barangayCode.value = null;
  const province = provinces.value.find((item) => item.code === code);
  if (province) dispatch.value.province = province.name;
  dispatchChanged.value = true;
  if (point.value) confirmAddressStatus();
});

watch(cityCode, async (code) => {
  if (suppressingAddressWatch) return;
  const city = cities.value.find((item) => item.code === code) ?? null;
  barangays.value = await loadPsgcBarangays(city);
  barangayCode.value = null;
  if (city) {
    const matched = barangays.value.find((item) => item.name === dispatch.value.locality);
    if (matched) barangayCode.value = matched.code;
    else dispatch.value.locality = city.name;
  }
  dispatchChanged.value = true;
  if (point.value) confirmAddressStatus();
});

watch(barangayCode, (code) => {
  if (suppressingAddressWatch) return;
  const barangay = barangays.value.find((item) => item.code === code) ?? null;
  if (barangay) dispatch.value.locality = barangay.name;
  dispatchChanged.value = true;
  if (point.value) confirmAddressStatus();
});

const save = async () => {
  const sellerId = authStore.userData?.id;
  if (!sellerId || saving.value) return;

  const settings = form.value;
  validationError.value = "";
  saveError.value = "";

  if (
    !Number.isFinite(settings.base_fee) || settings.base_fee < 0 ||
    !Number.isFinite(settings.rate_per_km) || settings.rate_per_km < 0 ||
    (settings.capacity_kg !== null && (!Number.isFinite(settings.capacity_kg) || settings.capacity_kg <= 0)) ||
    (settings.max_distance_km !== null && (!Number.isFinite(settings.max_distance_km) || settings.max_distance_km <= 0))
  ) {
    validationError.value = "Enter non-negative fees and positive capacity and distance values.";
    return;
  }

  if (settings.seller_delivery_enabled && (!exactPointConfirmed.value || !dispatch.value.locality.trim() || !dispatch.value.province.trim())) {
    validationError.value = "Confirm an exact dispatch point with your current location or by clicking the map.";
    return;
  }
  saving.value = true;
  const { error: settingsError } = await supabase
    .from("seller_delivery_settings")
    .upsert({ seller_id: sellerId, ...settings }, { onConflict: "seller_id" });

  let dispatchError = null;
  if (!settingsError && dispatchChanged.value && exactPointConfirmed.value) {
    const result = await supabase
      .from("seller_dispatch_locations")
      .upsert(
        {
          seller_id: sellerId,
          locality: dispatch.value.locality.trim(),
          province: dispatch.value.province.trim(),
          latitude: point.value!.latitude,
          longitude: point.value!.longitude,
        },
        { onConflict: "seller_id" },
      );
    dispatchError = result.error;
  }

  saving.value = false;
  if (settingsError || dispatchError) {
    saveError.value = settingsError?.message || dispatchError?.message || "Unable to save delivery settings.";
    return;
  }
  dispatchChanged.value = false;
  pointSource.value = "saved";
  toast.success("Delivery settings saved.");
};

const applySavedAccountLocation = async () => {
  const saved = authStore.savedLocation;
  if (!saved) return;
  await setAddressFromGeocoder(saved.cityName, saved.provinceName, saved.barangayName || saved.cityName);
  applyPoint({ latitude: saved.latitude, longitude: saved.longitude }, "address");
  setLocationMessage(
    tx("Loaded from your registered account location ({address}). Click the map to refine the exact dispatch point before saving.", { address: saved.formattedAddress }),
    "info",
  );
};

onMounted(() => void load());
</script>

<template>
  <v-card class="delivery-settings pa-4 pa-md-6" variant="outlined">
    <div class="d-flex align-start justify-space-between flex-wrap ga-3 mb-5">
      <div>
        <div class="d-flex align-center ga-2 mb-1">
          <v-icon icon="mdi-truck-delivery-outline" size="20" color="primary" />
          <h2 id="delivery-settings-heading" class="text-h6 font-weight-bold">{{ $tx('Delivery settings') }}</h2>
        </div>
        <p class="text-body-2 text-medium-emphasis mb-0">
          {{ $tx('Configure options buyers can request. Exact fees are always calculated at checkout.') }}
        </p>
      </div>
      <v-chip color="secondary" variant="tonal" prepend-icon="mdi-shield-lock-outline">
        {{ $tx('Private dispatch details') }}
      </v-chip>
    </div>

    <v-skeleton-loader v-if="loading" type="article, actions" />
    <template v-else>
      <v-alert v-if="loadError" type="error" variant="tonal" density="compact" class="mb-4">
        {{ $tx(loadError) }}
      </v-alert>

      <v-form @submit.prevent="save">
        <div class="settings-group mb-5">
          <div class="text-subtitle-2 font-weight-bold mb-2">{{ $tx('Fulfillment options') }}</div>
          <v-row dense>
            <v-col cols="12" sm="6">
              <v-switch v-model="form.seller_delivery_enabled" color="primary" hide-details inset>
                <template #label><span class="d-flex align-center ga-2"><v-icon icon="mdi-truck-outline" size="20" />{{ $tx('Seller-owned delivery') }}</span></template>
              </v-switch>
            </v-col>
            <v-col cols="12" sm="6">
              <v-switch v-model="form.buyer_pickup_enabled" color="primary" hide-details inset>
                <template #label><span class="d-flex align-center ga-2"><v-icon icon="mdi-map-marker-outline" size="20" />{{ $tx('Buyer pickup') }}</span></template>
              </v-switch>
            </v-col>
          </v-row>
        </div>

        <div v-if="form.seller_delivery_enabled" class="settings-group mb-5">
          <div class="text-subtitle-2 font-weight-bold mb-2">{{ $tx('Vehicle and pricing') }}</div>
          <v-row dense>
            <v-col cols="12" md="4"><v-select v-model="form.vehicle_type" :items="vehicleOptions" :item-title="(o) => $tx(o.title)" :label="$tx('Vehicle type')" prepend-inner-icon="mdi-truck-outline" variant="outlined" density="comfortable" /></v-col>
            <v-col cols="12" md="4"><v-text-field v-model.number="form.capacity_kg" :label="$tx('Capacity (kg)')" type="number" min="0.01" step="0.01" prepend-inner-icon="mdi-weight-kilogram" variant="outlined" density="comfortable" /></v-col>
            <v-col cols="12" md="4"><v-text-field v-model.number="form.max_distance_km" :label="$tx('Maximum distance (km)')" type="number" min="0.01" step="0.01" prepend-inner-icon="mdi-routes" variant="outlined" density="comfortable" /></v-col>
            <v-col cols="12" md="6"><v-text-field v-model.number="form.base_fee" :label="$tx('Base transportation fee')" type="number" min="0" step="0.01" prefix="₱" prepend-inner-icon="mdi-receipt-text-outline" variant="outlined" density="comfortable" /></v-col>
            <v-col cols="12" md="6"><v-text-field v-model.number="form.rate_per_km" :label="$tx('Rate per kilometer')" type="number" min="0" step="0.01" prefix="₱" prepend-inner-icon="mdi-calculator-variant-outline" variant="outlined" density="comfortable" /></v-col>
          </v-row>
        </div>

        <div class="settings-group mb-5">
          <div class="d-flex align-center ga-2 mb-1"><v-icon icon="mdi-map-marker-outline" size="20" /><div class="text-subtitle-2 font-weight-bold">{{ $tx('Private dispatch location') }}</div></div>
          <p class="text-caption text-medium-emphasis mb-3">
            {{ $tx('Used only for server-side route quotes. Coordinates are resolved internally and never shown on public listings.') }}
          </p>

          <div class="d-flex flex-wrap ga-2 mb-3">
            <v-btn
              variant="outlined"
              color="primary"
              prepend-icon="mdi-crosshairs-gps"
              :loading="resolvingLocation"
              @click="useCurrentLocation"
            >
              {{ $tx('Use My Current Location') }}
            </v-btn>
            <v-btn
              variant="text"
              color="primary"
              prepend-icon="mdi-map-search-outline"
              :loading="resolvingLocation"
              :disabled="!cityCode && !dispatch.locality"
              @click="useAddressPoint"
            >
              {{ $tx('Find point from address') }}
            </v-btn>
            <v-btn
              v-if="authStore.savedLocation"
              variant="text"
              color="primary"
              prepend-icon="mdi-map-marker-account-outline"
              :disabled="resolvingLocation"
              @click="applySavedAccountLocation"
            >
              {{ $tx('Use registered location') }}
            </v-btn>
          </div>

          <v-alert v-if="locationMessage" :type="locationTone" variant="tonal" density="compact" class="mb-4">
            {{ $tx(locationMessage) }}
          </v-alert>

          <v-row dense>
            <v-col cols="12" md="4">
              <v-select
                v-model="provinceCode"
                :items="provinces"
                item-title="name"
                item-value="code"
                :label="$tx('Province')"
                prepend-inner-icon="mdi-map-outline"
                variant="outlined"
                density="comfortable"
                clearable
              />
            </v-col>
            <v-col cols="12" md="4">
              <v-select
                v-model="cityCode"
                :items="cities"
                item-title="name"
                item-value="code"
                :label="$tx('City or municipality')"
                prepend-inner-icon="mdi-city-variant-outline"
                variant="outlined"
                density="comfortable"
                :disabled="!provinceCode"
                clearable
              />
            </v-col>
            <v-col cols="12" md="4">
              <v-select
                v-model="barangayCode"
                :items="barangays"
                item-title="name"
                item-value="code"
                :label="$tx('Barangay')"
                prepend-inner-icon="mdi-home-map-marker"
                variant="outlined"
                density="comfortable"
                :disabled="!cityCode"
                clearable
              />
            </v-col>
            <v-col cols="12">
              <v-text-field
                v-model="dispatch.landmark"
                :label="$tx('Specific landmark')"
                prepend-inner-icon="mdi-sign-direction"
                variant="outlined"
                density="comfortable"
                :placeholder="$tx('Building, store name, or nearby landmark')"
                :hint="$tx('Used to refine address lookup only; it is not saved with your dispatch location.')"
                persistent-hint
                @blur="dispatchChanged = true"
              />
            </v-col>
          </v-row>

          <div class="mt-3">
            <p class="text-caption text-medium-emphasis mb-2">
              {{ $tx('Click the map to set the exact dispatch point. Panning or zooming never changes it; only a new map click or Use My Current Location does.') }}
            </p>
            <DeliveryRouteMap
              :destination="{}"
              :pickup="point ? { latitude: point.latitude, longitude: point.longitude, label: 'Private dispatch point' } : null"
              selectable
              @select="selectMapPoint"
            />
          </div>
        </div>

        <v-alert v-if="validationError" type="warning" variant="tonal" density="compact" class="mb-3">
          {{ $tx(validationError) }}
        </v-alert>
        <v-alert v-if="saveError" type="error" variant="tonal" density="compact" class="mb-3">
          {{ $tx(saveError) }}
        </v-alert>

        <div class="d-flex justify-end"><v-btn type="submit" color="primary" variant="elevated" :loading="saving" prepend-icon="mdi-check-circle-outline">{{ $tx('Save delivery settings') }}</v-btn></div>
      </v-form>
    </template>

    <v-dialog v-model="addressPointDialog" max-width="460" persistent>
      <v-card class="address-confirmation">
        <v-card-title class="text-h6">{{ $tx('Confirm approximate point') }}</v-card-title>
        <v-card-text>
          {{ $tx('Address lookup found an approximate dispatch point. Confirm to use it, or cancel to keep your current point. No coordinates will be displayed publicly.') }}
        </v-card-text>
        <v-card-actions class="justify-end flex-wrap ga-2">
          <v-btn variant="outlined" color="primary" @click="cancelAddressPoint">{{ $tx('Cancel') }}</v-btn>
          <v-btn color="primary" variant="flat" prepend-icon="mdi-map-marker-check-outline" @click="confirmAddressPoint">{{ $tx('Use this point') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </v-card>
</template>

<style scoped>
.delivery-settings { max-width: 1040px; border-radius: 0; }
.settings-group { padding: 16px 0; border-top: 1px solid rgba(var(--v-theme-on-surface), .14); }
.delivery-settings :deep(.v-field) { min-height: 44px; border-radius: 3px; }
.delivery-settings :deep(.v-btn) { min-height: 44px; text-transform: none; letter-spacing: 0; }
.address-confirmation { border-radius: 3px; }
</style>
