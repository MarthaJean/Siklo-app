<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { useAuthUserStore } from "@/stores/authUser";
import { useI18n } from "@/stores/locale";
import type { PsgcCity, PsgcProvince } from "@/data/philippineAddressIndex";
import {
  getPsgcCitiesForProvince,
  getPsgcProvinces,
  loadPsgcBarangays,
  resolvePsgcAddress,
  type PsgcBarangay,
} from "@/utils/philippineAddress";
import {
  geocodeAddress,
  reverseGeocode,
} from "@/services/deliveryService";
import {
  getMarketplaceLocality,
} from "@/utils/marketplaceLocalities";
import {
  formatDetailedPickupAddress,
  sanitizeListingPickupInput,
  type ListingLocationPrecision,
  type ListingPickupDraft,
} from "@/utils/listingPickupLocation";
import { isValidCoordinatePair } from "@/utils/userLocation";

const props = withDefaults(
  defineProps<{
    modelValue: ListingPickupDraft | null;
    disabled?: boolean;
    compact?: boolean;
    errorMessage?: string | null;
  }>(),
  {
    disabled: false,
    compact: false,
    errorMessage: null,
  },
);

const emit = defineEmits<{
  "update:modelValue": [value: ListingPickupDraft | null];
}>();

const authStore = useAuthUserStore();
const { t } = useI18n();

const provinces = ref<PsgcProvince[]>([]);
const cities = ref<PsgcCity[]>([]);
const barangays = ref<PsgcBarangay[]>([]);
const provincesLoading = ref(false);
const barangaysLoading = ref(false);

const provinceCode = ref<string | null>(null);
const cityCode = ref<string | null>(null);
const barangayCode = ref<string | null>(null);

const purokSitio = ref("");
const streetRoad = ref("");
const placeName = ref("");
const landmark = ref("");
const pickupInstructions = ref("");

const latitude = ref<number | null>(null);
const longitude = ref<number | null>(null);
const precision = ref<ListingLocationPrecision>("locality");
const publiclyConfirmed = ref(false);

const showMap = ref(false);
const showGpsConsent = ref(false);
const locating = ref(false);
const resolving = ref(false);
const statusMessage = ref("");
const statusTone = ref<"info" | "success" | "warning">("info");

const mapContainer = ref<HTMLDivElement | null>(null);
let map: L.Map | null = null;
let marker: L.CircleMarker | null = null;
let suppressWatch = false;
let geocodeTimer: ReturnType<typeof setTimeout> | null = null;

const selectedProvince = computed(
  () => provinces.value.find((p) => p.code === provinceCode.value) ?? null,
);
const selectedCity = computed(
  () => cities.value.find((c) => c.code === cityCode.value) ?? null,
);
const selectedBarangay = computed(
  () => barangays.value.find((b) => b.code === barangayCode.value) ?? null,
);

const provinceItems = computed(() =>
  provinces.value.map((p) => ({ title: p.name, value: p.code })),
);
const cityItems = computed(() =>
  cities.value.map((c) => ({
    title: c.independent ? `${c.name} (Independent City)` : c.name,
    value: c.code,
  })),
);
const barangayItems = computed(() =>
  barangays.value.map((b) => ({ title: b.name, value: b.code })),
);

const hasMinimumLocality = computed(
  () => Boolean(selectedProvince.value && selectedCity.value),
);

const hasCoords = computed(() => isValidCoordinatePair(latitude.value, longitude.value));

const precisionBadgeText = computed(() => {
  if (!hasMinimumLocality.value) return t("location.precisionUnresolved");
  if (precision.value === "confirmed_pin" && hasCoords.value) {
    return t("location.precisionConfirmedPin");
  }
  if (selectedBarangay.value) return t("location.precisionBarangay");
  return t("location.precisionLocality");
});

const formattedPreview = computed(() =>
  formatDetailedPickupAddress({
    pickup_place_name: placeName.value,
    pickup_purok_sitio: purokSitio.value,
    pickup_street: streetRoad.value,
    pickup_barangay: selectedBarangay.value?.name ?? null,
    pickup_locality: selectedCity.value?.name ?? "",
    pickup_province: selectedProvince.value?.name ?? "",
  }),
);

const emitDraft = () => {
  if (!selectedProvince.value || !selectedCity.value) {
    emit("update:modelValue", null);
    return;
  }
  const draft = sanitizeListingPickupInput({
    pickup_locality: selectedCity.value.name,
    pickup_locality_type: selectedCity.value.type,
    pickup_province: selectedProvince.value.name,
    pickup_barangay: selectedBarangay.value?.name ?? null,
    pickup_purok_sitio: purokSitio.value || null,
    pickup_street: streetRoad.value || null,
    pickup_place_name: placeName.value || null,
    pickup_landmark: landmark.value || null,
    pickup_instructions: pickupInstructions.value || null,
    pickup_latitude: latitude.value,
    pickup_longitude: longitude.value,
    location_precision: precision.value,
    publicly_confirmed: publiclyConfirmed.value,
  });
  emit("update:modelValue", draft);
};

const normalizeName = (v: string) =>
  v
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\b(city of|municipality of|brgy\.?|barangay)\b/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const mountOrUpdateMap = () => {
  if (!showMap.value || !mapContainer.value) return;
  const center: L.LatLngTuple = hasCoords.value
    ? [latitude.value!, longitude.value!]
    : [8.9475, 125.5406];
  const zoom = precision.value === "confirmed_pin" ? 15 : selectedBarangay.value ? 13 : 11;

  if (!map) {
    map = L.map(mapContainer.value, { zoomControl: true }).setView(center, zoom);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19,
    }).addTo(map);
    map.on("click", (evt: L.LeafletMouseEvent) => {
      if (props.disabled) return;
      latitude.value = Math.round(evt.latlng.lat * 1e6) / 1e6;
      longitude.value = Math.round(evt.latlng.lng * 1e6) / 1e6;
      precision.value = "confirmed_pin";
      statusTone.value = "success";
      statusMessage.value = t("location.precisionConfirmedPin");
      updatePinMarker(true);
      emitDraft();
    });
  } else {
    map.setView(center, zoom);
  }
  updatePinMarker(false);
  requestAnimationFrame(() => map?.invalidateSize());
};

const updatePinMarker = (preserveView: boolean) => {
  if (!map) return;
  if (!hasCoords.value) {
    if (marker) {
      marker.remove();
      marker = null;
    }
    return;
  }
  const latLng: L.LatLngTuple = [latitude.value!, longitude.value!];
  if (!marker) {
    marker = L.circleMarker(latLng, {
      radius: 8,
      color: "#ffffff",
      weight: 2.5,
      fillColor: "#1f5c3e",
      fillOpacity: 1,
    }).addTo(map);
  } else {
    marker.setLatLng(latLng);
  }
  if (!preserveView) {
    map.setView(latLng, precision.value === "confirmed_pin" ? 15 : 13);
  }
};

const destroyMap = () => {
  if (map) {
    map.remove();
    map = null;
    marker = null;
  }
};

watch(showMap, async (visible) => {
  if (visible) {
    await nextTick();
    mountOrUpdateMap();
  } else {
    destroyMap();
  }
});

const geocodeCurrentSelection = async () => {
  if (!selectedProvince.value || !selectedCity.value) return;
  resolving.value = true;
  try {
    const query = [
      purokSitio.value.trim(),
      streetRoad.value.trim(),
      selectedBarangay.value?.name,
      selectedCity.value.name,
      selectedProvince.value.name,
      "Philippines",
    ]
      .filter(Boolean)
      .join(", ");
    const result = await geocodeAddress(query).catch(() => null);
    if (result && isValidCoordinatePair(result.latitude, result.longitude)) {
      latitude.value = result.latitude;
      longitude.value = result.longitude;
      precision.value = selectedBarangay.value ? "barangay" : "locality";
      statusTone.value = "success";
      statusMessage.value = precisionBadgeText.value;
    } else {
      const curated = getMarketplaceLocality(
        selectedCity.value.name,
        selectedProvince.value.name,
      );
      if (curated) {
        latitude.value = curated.coordinates[0];
        longitude.value = curated.coordinates[1];
        precision.value = selectedBarangay.value ? "barangay" : "locality";
        statusTone.value = "info";
        statusMessage.value = precisionBadgeText.value;
      } else {
        latitude.value = null;
        longitude.value = null;
        precision.value = selectedBarangay.value ? "barangay" : "locality";
        statusTone.value = "warning";
        statusMessage.value = `${query} — ${t("location.precisionLocality")}`;
      }
    }
    updatePinMarker(false);
    emitDraft();
  } catch {
    const curated = getMarketplaceLocality(
      selectedCity.value.name,
      selectedProvince.value.name,
    );
    if (curated) {
      latitude.value = curated.coordinates[0];
      longitude.value = curated.coordinates[1];
      precision.value = selectedBarangay.value ? "barangay" : "locality";
      updatePinMarker(false);
    }
    emitDraft();
  } finally {
    resolving.value = false;
  }
};

const scheduleGeocode = (delay = 350) => {
  if (geocodeTimer) clearTimeout(geocodeTimer);
  geocodeTimer = setTimeout(() => {
    void geocodeCurrentSelection();
  }, delay);
};

watch(provinceCode, async (code) => {
  if (suppressWatch) return;
  cityCode.value = null;
  barangayCode.value = null;
  cities.value = [];
  barangays.value = [];
  latitude.value = null;
  longitude.value = null;
  precision.value = "locality";
  publiclyConfirmed.value = false;
  if (code) {
    cities.value = await getPsgcCitiesForProvince(code);
  }
  emitDraft();
});

watch(cityCode, async (code) => {
  if (suppressWatch) return;
  barangayCode.value = null;
  barangays.value = [];
  if (code) {
    const cityObj = cities.value.find((c) => c.code === code) ?? null;
    barangaysLoading.value = true;
    barangays.value = await loadPsgcBarangays(cityObj);
    barangaysLoading.value = false;
    precision.value = "locality";
    scheduleGeocode(300);
  } else {
    latitude.value = null;
    longitude.value = null;
    publiclyConfirmed.value = false;
  }
  emitDraft();
});

watch(barangayCode, () => {
  if (suppressWatch) return;
  if (selectedCity.value && precision.value !== "confirmed_pin") {
    precision.value = barangayCode.value ? "barangay" : "locality";
    scheduleGeocode(300);
  }
  emitDraft();
});

watch([purokSitio, streetRoad, placeName, landmark, pickupInstructions, publiclyConfirmed], () => {
  if (suppressWatch) return;
  emitDraft();
});

const hydrateFromDraft = async (incoming: ListingPickupDraft | null) => {
  suppressWatch = true;
  try {
    if (!incoming) {
      provinceCode.value = null;
      cityCode.value = null;
      barangayCode.value = null;
      cities.value = [];
      barangays.value = [];
      purokSitio.value = "";
      streetRoad.value = "";
      placeName.value = "";
      landmark.value = "";
      pickupInstructions.value = "";
      latitude.value = null;
      longitude.value = null;
      precision.value = "locality";
      publiclyConfirmed.value = false;
      statusMessage.value = "";
      return;
    }

    if (!provinces.value.length) {
      provinces.value = await getPsgcProvinces();
    }

    const matchedProvince = provinces.value.find(
      (p) => normalizeName(p.name) === normalizeName(incoming.pickup_province),
    );
    provinceCode.value = matchedProvince?.code ?? null;

    if (matchedProvince) {
      cities.value = await getPsgcCitiesForProvince(matchedProvince.code);
      const matchedCity = cities.value.find(
        (c) => normalizeName(c.name) === normalizeName(incoming.pickup_locality),
      );
      cityCode.value = matchedCity?.code ?? null;
      if (matchedCity) {
        barangays.value = await loadPsgcBarangays(matchedCity);
        if (incoming.pickup_barangay) {
          const matchedBgy = barangays.value.find(
            (b) => normalizeName(b.name) === normalizeName(incoming.pickup_barangay!),
          );
          barangayCode.value = matchedBgy?.code ?? null;
        } else {
          barangayCode.value = null;
        }
      }
    }

    purokSitio.value = incoming.pickup_purok_sitio ?? "";
    streetRoad.value = incoming.pickup_street ?? "";
    placeName.value = incoming.pickup_place_name ?? "";
    landmark.value = incoming.pickup_landmark ?? "";
    pickupInstructions.value = incoming.pickup_instructions ?? "";
    latitude.value = isValidCoordinatePair(incoming.pickup_latitude, incoming.pickup_longitude)
      ? Number(incoming.pickup_latitude)
      : null;
    longitude.value = isValidCoordinatePair(incoming.pickup_latitude, incoming.pickup_longitude)
      ? Number(incoming.pickup_longitude)
      : null;
    precision.value = incoming.location_precision ?? (barangayCode.value ? "barangay" : "locality");
    publiclyConfirmed.value = Boolean(incoming.publicly_confirmed);
    updatePinMarker(false);
  } finally {
    await nextTick();
    suppressWatch = false;
  }
};

// A purok, street or landmark typed for one area is wrong in another. Pickup
// instructions are kept because they are not tied to an address.
const dropDetailsFromPreviousArea = (previousCity: string | null, previousBarangay: string | null) => {
  if (!previousCity) return;
  if (previousCity === cityCode.value && (!previousBarangay || previousBarangay === barangayCode.value)) return;
  purokSitio.value = "";
  streetRoad.value = "";
  placeName.value = "";
  landmark.value = "";
};

const useRegisteredAccountLocation = async () => {
  const saved = authStore.savedLocation;
  if (!saved) {
    statusTone.value = "warning";
    statusMessage.value = t("location.sellerNoRegistered");
    return;
  }

  const previousCity = cityCode.value;
  const previousBarangay = barangayCode.value;
  suppressWatch = true;
  try {
    if (!provinces.value.length) {
      provinces.value = await getPsgcProvinces();
    }
    const matchedProvince =
      provinces.value.find((p) => p.code === saved.provinceCode) ??
      provinces.value.find((p) => normalizeName(p.name) === normalizeName(saved.provinceName));
    provinceCode.value = matchedProvince?.code ?? null;
    if (matchedProvince) {
      cities.value = await getPsgcCitiesForProvince(matchedProvince.code);
      const matchedCity =
        cities.value.find((c) => c.code === saved.cityCode) ??
        cities.value.find((c) => normalizeName(c.name) === normalizeName(saved.cityName));
      cityCode.value = matchedCity?.code ?? null;
      if (matchedCity) {
        barangays.value = await loadPsgcBarangays(matchedCity);
        const matchedBgy =
          (saved.barangayCode
            ? barangays.value.find((b) => b.code === saved.barangayCode)
            : null) ??
          (saved.barangayName
            ? barangays.value.find((b) => normalizeName(b.name) === normalizeName(saved.barangayName!))
            : null);
        barangayCode.value = matchedBgy?.code ?? null;
      }
    }

    dropDetailsFromPreviousArea(previousCity, previousBarangay);
    if (saved.addressDetails && !purokSitio.value) {
      purokSitio.value = saved.addressDetails;
    }
    if (isValidCoordinatePair(saved.latitude, saved.longitude)) {
      latitude.value = saved.latitude;
      longitude.value = saved.longitude;
      precision.value =
        saved.precision === "gps" || saved.precision === "pin"
          ? "confirmed_pin"
          : barangayCode.value
            ? "barangay"
            : "locality";
    }
    statusTone.value = "info";
    statusMessage.value = t("location.sellerRegisteredCopied");
    showMap.value = true;
  } finally {
    await nextTick();
    suppressWatch = false;
    emitDraft();
    mountOrUpdateMap();
  }
};

const runGpsLookup = () => {
  showGpsConsent.value = false;
  if (typeof navigator === "undefined" || !navigator.geolocation) {
    statusTone.value = "warning";
    statusMessage.value = t("location.gpsDenied");
    return;
  }

  locating.value = true;
  navigator.geolocation.getCurrentPosition(
    async (position) => {
      try {
        const lat = Math.round(position.coords.latitude * 1e6) / 1e6;
        const lng = Math.round(position.coords.longitude * 1e6) / 1e6;
        latitude.value = lat;
        longitude.value = lng;
        precision.value = "confirmed_pin";

        const reversed = await reverseGeocode(lat, lng).catch(() => null);
        if (reversed?.locality && reversed?.province) {
          const resolved = await resolvePsgcAddress(reversed.locality, reversed.province).catch(() => null);
          const previousCity = cityCode.value;
          const previousBarangay = barangayCode.value;
          suppressWatch = true;
          try {
            if (!provinces.value.length) provinces.value = await getPsgcProvinces();
            const targetProvCode = resolved?.provinceCode ?? null;
            const mp = targetProvCode
              ? provinces.value.find((p) => p.code === targetProvCode)
              : provinces.value.find((p) => normalizeName(p.name) === normalizeName(reversed.province));
            if (mp) {
              provinceCode.value = mp.code;
              cities.value = await getPsgcCitiesForProvince(mp.code);
              const mc = resolved?.city
                ? cities.value.find((c) => c.code === resolved.city!.code)
                : cities.value.find((c) => normalizeName(c.name) === normalizeName(reversed.locality));
              if (mc) {
                cityCode.value = mc.code;
                barangays.value = await loadPsgcBarangays(mc);
                if (reversed.barangay) {
                  const mb = barangays.value.find(
                    (b) => normalizeName(b.name) === normalizeName(reversed.barangay!),
                  );
                  barangayCode.value = mb?.code ?? null;
                }
              }
            }
            dropDetailsFromPreviousArea(previousCity, previousBarangay);
          } finally {
            await nextTick();
            suppressWatch = false;
          }
        }
        statusTone.value = "success";
        statusMessage.value = t("location.precisionConfirmedPin");
        showMap.value = true;
        await nextTick();
        mountOrUpdateMap();
        emitDraft();
      } finally {
        locating.value = false;
      }
    },
    () => {
      locating.value = false;
      statusTone.value = "warning";
      statusMessage.value = t("location.gpsDenied");
    },
    { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 },
  );
};

const clearAll = () => {
  void hydrateFromDraft(null);
  emit("update:modelValue", null);
};

defineExpose({ reset: clearAll, hydrateFromDraft });

onMounted(async () => {
  provincesLoading.value = true;
  provinces.value = await getPsgcProvinces();
  provincesLoading.value = false;
  if (props.modelValue) {
    await hydrateFromDraft(props.modelValue);
  }
});

onUnmounted(() => {
  if (geocodeTimer) clearTimeout(geocodeTimer);
  destroyMap();
});
</script>

<template>
  <div class="listing-loc-editor">
    <div class="lle-header">
      <div>
        <h3 class="lle-title">{{ t("location.sellerSectionTitle") }}</h3>
        <p class="lle-desc">{{ t("location.sellerSectionDesc") }}</p>
      </div>
      <div class="lle-quick-actions">
        <v-btn
          type="button"
          size="small"
          variant="outlined"
          color="primary"
          prepend-icon="mdi-map-marker-account-outline"
          :disabled="disabled || locating"
          @click="useRegisteredAccountLocation"
        >
          {{ t("location.useRegisteredLocation") }}
        </v-btn>
        <v-btn
          type="button"
          size="small"
          variant="outlined"
          color="primary"
          prepend-icon="mdi-crosshairs-gps"
          :loading="locating"
          :disabled="disabled"
          @click="showGpsConsent = true"
        >
          {{ t("location.useCurrentLocation") }}
        </v-btn>
        <v-btn
          type="button"
          size="small"
          variant="text"
          color="primary"
          :prepend-icon="showMap ? 'mdi-map-minus-outline' : 'mdi-map-marker-radius-outline'"
          :disabled="disabled"
          @click="showMap = !showMap"
        >
          {{ showMap ? t("location.hideMap") : t("location.showMap") }}
        </v-btn>
      </div>
    </div>

    <div v-if="showGpsConsent" class="lle-gps-consent" role="region">
      <p>
        <strong>{{ t("location.gpsPermissionTitle") }}</strong>
        {{ t("location.gpsPermissionCopy") }}
      </p>
      <div class="lle-consent-actions">
        <v-btn type="button" size="small" color="primary" variant="flat" class="text-white" @click="runGpsLookup">
          {{ t("location.gpsAllow") }}
        </v-btn>
        <v-btn type="button" size="small" variant="text" @click="showGpsConsent = false">
          {{ t("common.cancel") }}
        </v-btn>
      </div>
    </div>

    <div v-if="errorMessage" class="lle-error" role="alert">
      {{ $tx(errorMessage) }}
    </div>

    <div class="lle-grid">
      <v-autocomplete
        v-model="provinceCode"
        :items="provinceItems"
        item-title="title"
        item-value="value"
        :label="t('location.province')"
        name="listing_province"
        variant="outlined"
        :density="compact ? 'compact' : 'comfortable'"
        :loading="provincesLoading"
        :disabled="disabled"
        clearable
        hide-details="auto"
      />
      <v-autocomplete
        v-model="cityCode"
        :items="cityItems"
        item-title="title"
        item-value="value"
        :label="t('location.cityMunicipality')"
        name="listing_city"
        variant="outlined"
        :density="compact ? 'compact' : 'comfortable'"
        :disabled="disabled || !provinceCode"
        clearable
        hide-details="auto"
      />
      <v-autocomplete
        v-model="barangayCode"
        :items="barangayItems"
        item-title="title"
        item-value="value"
        :label="t('location.barangay')"
        name="listing_barangay"
        variant="outlined"
        :density="compact ? 'compact' : 'comfortable'"
        :disabled="disabled || !cityCode"
        :loading="barangaysLoading"
        clearable
        hide-details="auto"
      />
      <v-text-field
        v-model="purokSitio"
        :label="t('location.purokSitio')"
        name="listing_purok"
        :placeholder="t('location.placeholderPurok')"
        variant="outlined"
        :density="compact ? 'compact' : 'comfortable'"
        :disabled="disabled || !cityCode"
        maxlength="120"
        hide-details="auto"
      />
      <v-text-field
        v-model="streetRoad"
        :label="t('location.streetRoad')"
        name="listing_street"
        :placeholder="t('location.placeholderStreet')"
        variant="outlined"
        :density="compact ? 'compact' : 'comfortable'"
        :disabled="disabled || !cityCode"
        maxlength="160"
        hide-details="auto"
      />
      <v-text-field
        v-model="placeName"
        :label="t('location.placeName')"
        name="listing_place"
        :placeholder="t('location.placeholderPlace')"
        variant="outlined"
        :density="compact ? 'compact' : 'comfortable'"
        :disabled="disabled || !cityCode"
        maxlength="160"
        hide-details="auto"
      />
      <v-text-field
        v-model="landmark"
        :label="t('location.landmark')"
        name="listing_landmark"
        :placeholder="t('location.placeholderLandmark')"
        variant="outlined"
        :density="compact ? 'compact' : 'comfortable'"
        :disabled="disabled || !cityCode"
        maxlength="180"
        hide-details="auto"
        class="lle-span-full"
      />
      <v-textarea
        v-model="pickupInstructions"
        :label="t('location.pickupInstructions')"
        name="listing_instructions"
        :placeholder="t('location.placeholderInstructions')"
        variant="outlined"
        :density="compact ? 'compact' : 'comfortable'"
        :disabled="disabled || !cityCode"
        rows="2"
        auto-grow
        maxlength="400"
        hide-details="auto"
        class="lle-span-full"
      />
    </div>

    <div v-if="statusMessage || resolving" class="lle-status" :class="`lle-status--${statusTone}`" role="status">
      <v-progress-circular v-if="resolving" indeterminate size="14" width="2" aria-hidden="true" />
      <v-icon v-else icon="mdi-map-marker-check-outline" size="16" aria-hidden="true" />
      <span>{{ statusMessage || t("common.loading") }}</span>
    </div>

    <div v-if="hasMinimumLocality" class="lle-summary-bar">
      <div class="lle-summary-copy">
        <span class="lle-precision-badge">{{ $tx(precisionBadgeText) }}</span>
        <strong>{{ placeName ? `${placeName} — ${formattedPreview}` : formattedPreview }}</strong>
      </div>
      <v-btn
        type="button"
        size="x-small"
        variant="text"
        :disabled="disabled"
        @click="clearAll"
      >
        {{ t("location.clearListingLocation") }}
      </v-btn>
    </div>

    <div v-if="showMap" class="lle-map-wrap">
      <p class="lle-map-hint">{{ t("location.mapHint") }}</p>
      <div ref="mapContainer" class="lle-map" />
    </div>

    <div class="lle-consent-row">
      <v-checkbox
        v-model="publiclyConfirmed"
        :disabled="disabled || !hasMinimumLocality"
        color="primary"
        density="compact"
        hide-details
        :label="t('location.sellerConsentLabel')"
      />
      <p class="lle-privacy-note">
        {{ t("location.sellerPrivacyNote") }} {{ t("location.registeredUnchangedNote") }}
      </p>
    </div>
  </div>
</template>

<style scoped>
.listing-loc-editor {
  display: grid;
  gap: 12px;
}

.lle-header {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
}

.lle-title {
  margin: 0;
  font: 400 21px/1.2 Georgia, serif;
}

.lle-desc {
  margin: 4px 0 0;
  font-size: 12.5px;
  line-height: 1.45;
  color: rgb(var(--v-theme-on-surface-variant));
  max-width: 68ch;
}

.lle-quick-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.lle-gps-consent {
  padding: 10px 12px;
  border: 1px solid rgba(var(--v-theme-primary), 0.35);
  border-radius: 3px;
  background: rgba(var(--v-theme-primary), 0.06);
  font-size: 12.5px;
}

.lle-gps-consent p {
  margin: 0 0 8px;
}

.lle-consent-actions {
  display: flex;
  gap: 8px;
}

.lle-error {
  padding: 8px 10px;
  border-left: 3px solid rgb(var(--v-theme-error));
  background: rgba(var(--v-theme-error), 0.08);
  color: rgb(var(--v-theme-error));
  font-size: 12.5px;
}

.lle-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px 12px;
}

.lle-span-full {
  grid-column: 1 / -1;
}

.lle-status {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 10px;
  border-radius: 3px;
  font-size: 12px;
  background: rgba(var(--v-theme-primary), 0.08);
  color: rgb(var(--v-theme-on-surface));
}

.lle-status--warning {
  background: rgba(184, 121, 72, 0.14);
}

.lle-summary-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 10px 12px;
  border: 1px solid rgba(var(--v-theme-primary), 0.3);
  border-radius: 3px;
  background: rgba(var(--v-theme-surface-variant), 0.35);
}

.lle-summary-copy {
  display: grid;
  gap: 3px;
  font-size: 12.5px;
}

.lle-precision-badge {
  display: inline-block;
  width: fit-content;
  padding: 2px 7px;
  border-radius: 2px;
  background: rgba(var(--v-theme-primary), 0.14);
  color: rgb(var(--v-theme-primary));
  font-size: 10.5px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
}

.lle-map-wrap {
  display: grid;
  gap: 6px;
}

.lle-map-hint {
  margin: 0;
  font-size: 11.5px;
  color: rgb(var(--v-theme-on-surface-variant));
}

.lle-map {
  width: 100%;
  height: 240px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.16);
  border-radius: 3px;
  z-index: 1;
}

.lle-consent-row {
  display: grid;
  gap: 4px;
}

.lle-consent-row :deep(.v-checkbox .v-label) {
  font-size: 12.5px;
  opacity: 1;
}

.lle-privacy-note {
  margin: 0;
  font-size: 11.5px;
  line-height: 1.45;
  color: rgb(var(--v-theme-on-surface-variant));
}

@media (max-width: 640px) {
  .lle-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
