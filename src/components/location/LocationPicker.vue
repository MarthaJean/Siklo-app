<script setup lang="ts">
import { tx } from "@/stores/locale";
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import DeliveryRouteMap from "@/pages/hometab/components/DeliveryRouteMap.vue";
import { geocodeAddress, reverseGeocode } from "@/services/deliveryService";
import {
  buildAddressQuery,
  getPsgcCitiesForProvince,
  getPsgcProvinces,
  loadPsgcBarangays,
  resolvePsgcAddress,
  type PhilippineAddressSelection,
  type PsgcBarangay,
} from "@/utils/philippineAddress";
import type { PsgcCity, PsgcProvince } from "@/data/philippineAddressIndex";
import { getMarketplaceLocality } from "@/utils/marketplaceLocalities";
import {
  formatAccountAddress,
  getLocationPrecisionLabel,
  isValidCoordinatePair,
  matchBarangayByName,
  type LocationMethod,
  type LocationPrecision,
  type SavedAccountLocation,
} from "@/utils/userLocation";

type Props = {
  modelValue: SavedAccountLocation | null;
  compact?: boolean;
  required?: boolean;
  showMapByDefault?: boolean;
  legend?: string;
  purposeText?: string;
  errorMessage?: string;
};

const props = withDefaults(defineProps<Props>(), {
  modelValue: null,
  compact: false,
  required: false,
  showMapByDefault: false,
  legend: "Location Information",
  purposeText:
    "Used to show nearby sellers and calculate approximate distances. Your exact coordinates stay private.",
  errorMessage: "",
});

const emit = defineEmits<{
  "update:modelValue": [value: SavedAccountLocation | null];
}>();

const provinces = ref<PsgcProvince[]>([]);
const cities = ref<PsgcCity[]>([]);
const barangays = ref<PsgcBarangay[]>([]);
const provincesLoading = ref(false);
const barangaysLoading = ref(false);

const provinceCode = ref<string | null>(null);
const cityCode = ref<string | null>(null);
const barangayCode = ref<string | null>(null);
const addressDetails = ref("");

const resolvedPoint = ref<{ latitude: number; longitude: number } | null>(null);
const precision = ref<LocationPrecision | null>(null);
const method = ref<LocationMethod>("manual");
const requiresApproximateConfirmation = ref(false);
const approximateConfirmed = ref(false);

const showGpsConsent = ref(false);
const showMap = ref(props.showMapByDefault);
const locating = ref(false);
const resolving = ref(false);
const statusMessage = ref("");
const statusTone = ref<"info" | "success" | "warning">("info");

let suppressWatch = false;
let requestSequence = 0;
let geocodeTimer: ReturnType<typeof setTimeout> | null = null;

const regionShortName = (regionName: string) => {
  const match = /\(([^)]+)\)\s*$/.exec(regionName);
  return match ? match[1] : regionName;
};

const provinceItems = computed(() =>
  provinces.value.map((province) => ({
    title: province.name,
    value: province.code,
    regionShort: regionShortName(province.regionName),
  })),
);

const cityItems = computed(() =>
  cities.value.map((city) => ({
    title: city.independent ? `${city.name} (Independent City)` : city.name,
    value: city.code,
    subtitle: city.type === "municipality" ? "Municipality" : "City",
  })),
);

const barangayItems = computed(() =>
  barangays.value.map((barangay) => ({
    title: barangay.name,
    value: barangay.code,
  })),
);

const selectedProvince = computed(
  () => provinces.value.find((item) => item.code === provinceCode.value) ?? null,
);
const selectedCity = computed(
  () => cities.value.find((item) => item.code === cityCode.value) ?? null,
);
const selectedBarangay = computed(
  () => barangays.value.find((item) => item.code === barangayCode.value) ?? null,
);

const addressSelection = computed<PhilippineAddressSelection>(() => ({
  provinceCode: provinceCode.value,
  provinceName: selectedProvince.value?.name ?? "",
  cityCode: cityCode.value,
  cityName: selectedCity.value?.name ?? "",
  cityIndependent: selectedCity.value?.independent ?? false,
  barangayCode: barangayCode.value,
  barangayName: selectedBarangay.value?.name ?? "",
  landmark: addressDetails.value.trim(),
  regionCode: selectedProvince.value?.regionCode ?? null,
  regionName: selectedProvince.value?.regionName ?? "",
}));

const humanReadableAddress = computed(() =>
  formatAccountAddress({
    addressDetails: addressDetails.value,
    barangayName: selectedBarangay.value?.name,
    cityName: selectedCity.value?.name,
    provinceName: selectedProvince.value?.name,
    includeDetails: Boolean(addressDetails.value.trim()),
  }),
);

const isReadyToConfirm = computed(() => {
  if (!selectedProvince.value || !selectedCity.value) return false;
  if (!resolvedPoint.value) return false;
  if (requiresApproximateConfirmation.value && !approximateConfirmed.value) {
    return false;
  }
  return true;
});

const builtLocation = computed<SavedAccountLocation | null>(() => {
  if (!isReadyToConfirm.value || !selectedProvince.value || !selectedCity.value || !resolvedPoint.value) {
    return null;
  }

  return {
    regionCode: selectedProvince.value.regionCode,
    regionName: selectedProvince.value.regionName,
    provinceCode: selectedProvince.value.code,
    provinceName: selectedProvince.value.name,
    cityCode: selectedCity.value.code,
    cityName: selectedCity.value.name,
    cityType: selectedCity.value.type,
    cityIndependent: selectedCity.value.independent,
    barangayCode: selectedBarangay.value?.code ?? null,
    barangayName: selectedBarangay.value?.name ?? "",
    addressDetails: addressDetails.value.trim(),
    formattedAddress: humanReadableAddress.value,
    latitude: Number(resolvedPoint.value.latitude.toFixed(6)),
    longitude: Number(resolvedPoint.value.longitude.toFixed(6)),
    precision: precision.value ?? "locality_approximate",
    method: method.value,
    confirmedAt: new Date().toISOString(),
  };
});

watch(builtLocation, (next) => {
  emit("update:modelValue", next);
});

const setStatus = (message: string, tone: "info" | "success" | "warning") => {
  statusMessage.value = message;
  statusTone.value = tone;
};

const hydrateFromModel = async (saved: SavedAccountLocation | null) => {
  if (!saved) return;
  suppressWatch = true;
  try {
    if (!provinces.value.length) {
      provinces.value = await getPsgcProvinces();
    }
    let targetProvinceCode = saved.provinceCode || null;
    if (!targetProvinceCode && saved.provinceName) {
      const resolved = await resolvePsgcAddress(saved.cityName, saved.provinceName);
      targetProvinceCode = resolved?.provinceCode ?? null;
    }
    provinceCode.value = targetProvinceCode;
    cities.value = targetProvinceCode
      ? await getPsgcCitiesForProvince(targetProvinceCode)
      : [];

    let targetCityCode = saved.cityCode || null;
    if (!targetCityCode && saved.cityName) {
      const matchedCity = cities.value.find(
        (city) => city.name.toLowerCase() === saved.cityName.toLowerCase(),
      );
      targetCityCode = matchedCity?.code ?? null;
    }
    cityCode.value = targetCityCode;

    const activeCity =
      cities.value.find((city) => city.code === targetCityCode) ?? null;
    barangays.value = activeCity ? await loadPsgcBarangays(activeCity) : [];

    if (saved.barangayCode && barangays.value.some((b) => b.code === saved.barangayCode)) {
      barangayCode.value = saved.barangayCode;
    } else if (saved.barangayName) {
      barangayCode.value =
        matchBarangayByName(barangays.value, saved.barangayName)?.code ?? null;
    } else {
      barangayCode.value = null;
    }

    addressDetails.value = saved.addressDetails || "";
    if (isValidCoordinatePair(saved.latitude, saved.longitude)) {
      resolvedPoint.value = {
        latitude: saved.latitude,
        longitude: saved.longitude,
      };
      precision.value = saved.precision;
      method.value = saved.method;
      requiresApproximateConfirmation.value = false;
      approximateConfirmed.value = true;
    }
    await nextTick();
  } finally {
    suppressWatch = false;
  }
};

const resolveManualCoordinates = async () => {
  if (!selectedProvince.value || !selectedCity.value) return;
  const seq = ++requestSequence;
  resolving.value = true;
  setStatus("Finding your location area…", "info");

  const selection = addressSelection.value;
  const detailedQueries = [
    buildAddressQuery(selection),
    buildAddressQuery({ ...selection, landmark: "" }),
  ].filter((q, index, all) => Boolean(q) && all.indexOf(q) === index);

  const cityOnlyQuery = [
    selection.cityName,
    selection.provinceName,
    "Philippines",
  ]
    .filter(Boolean)
    .join(", ");

  try {
    // 1. Try detailed address/barangay geocoding first.
    for (const query of detailedQueries) {
      if (query === cityOnlyQuery) continue;
      try {
        const result = await geocodeAddress(query);
        if (seq !== requestSequence) return;
        if (isValidCoordinatePair(result.latitude, result.longitude)) {
          resolvedPoint.value = {
            latitude: Number(result.latitude.toFixed(6)),
            longitude: Number(result.longitude.toFixed(6)),
          };
          precision.value = "geocoded";
          method.value = "manual";
          requiresApproximateConfirmation.value = false;
          approximateConfirmed.value = true;
          setStatus(
            "Address located (approximate area). Review the address above or refine the pin on the map.",
            "success",
          );
          return;
        }
      } catch {
        // Continue to next candidate.
      }
    }

    // 2. Try city/municipality-level geocoding.
    if (cityOnlyQuery) {
      try {
        const result = await geocodeAddress(cityOnlyQuery);
        if (seq !== requestSequence) return;
        if (isValidCoordinatePair(result.latitude, result.longitude)) {
          resolvedPoint.value = {
            latitude: Number(result.latitude.toFixed(6)),
            longitude: Number(result.longitude.toFixed(6)),
          };
          precision.value = "locality_approximate";
          method.value = "manual";
          requiresApproximateConfirmation.value = true;
          approximateConfirmed.value = false;
          setStatus(
            tx("Only an approximate {city} area reference was found. Confirm to use this approximate area, or pin your exact area on the map.", { city: selectedCity.value.name }),
            "info",
          );
          return;
        }
      } catch {
        // Fall through to curated locality check.
      }
    }

    // 3. Check SIKLO's verified locality reference table (explicitly labeled approximate).
    const curated = getMarketplaceLocality(
      selection.cityName,
      selection.provinceName,
    );
    if (seq !== requestSequence) return;
    if (curated) {
      resolvedPoint.value = {
        latitude: curated.coordinates[0],
        longitude: curated.coordinates[1],
      };
      precision.value = "locality_approximate";
      method.value = "manual";
      requiresApproximateConfirmation.value = true;
      approximateConfirmed.value = false;
      setStatus(
        tx("Using approximate {city} center because live address lookup was unavailable. Confirm this approximate area or pin your location on the map.", { city: curated.locality }),
        "warning",
      );
      return;
    }

    // 4. Never fabricate coordinates: invite user to pin on map.
    resolvedPoint.value = null;
    precision.value = null;
    requiresApproximateConfirmation.value = false;
    approximateConfirmed.value = false;
    showMap.value = true;
    setStatus(
      "Could not pinpoint this address automatically. Click your area on the map below to set a confirmed location.",
      "warning",
    );
  } finally {
    if (seq === requestSequence) {
      resolving.value = false;
    }
  }
};

const scheduleManualGeocode = (delay = 450) => {
  if (geocodeTimer) clearTimeout(geocodeTimer);
  if (!selectedProvince.value || !selectedCity.value) return;
  geocodeTimer = setTimeout(() => {
    void resolveManualCoordinates();
  }, delay);
};

const confirmApproximateArea = () => {
  approximateConfirmed.value = true;
  requiresApproximateConfirmation.value = false;
  setStatus(
    "Approximate city/municipality area confirmed. You can refine it on the map anytime.",
    "success",
  );
};

const requestGpsFlow = () => {
  showGpsConsent.value = true;
};

const cancelGpsConsent = () => {
  showGpsConsent.value = false;
};

const executeBrowserGeolocation = () => {
  showGpsConsent.value = false;
  if (typeof navigator === "undefined" || !navigator.geolocation) {
    setStatus(
      "Browser geolocation is unavailable on this device. Please select your province, city, and barangay manually.",
      "warning",
    );
    return;
  }

  const seq = ++requestSequence;
  locating.value = true;
  setStatus("Requesting your current location…", "info");

  navigator.geolocation.getCurrentPosition(
    async (position) => {
      if (seq !== requestSequence) return;
      const { latitude, longitude, accuracy } = position.coords;
      if (!isValidCoordinatePair(latitude, longitude)) {
        locating.value = false;
        setStatus(
          "Your device returned an invalid location. Enter your address manually or click the map.",
          "warning",
        );
        return;
      }

      resolvedPoint.value = {
        latitude: Number(latitude.toFixed(6)),
        longitude: Number(longitude.toFixed(6)),
      };
      precision.value = "gps";
      method.value = "gps";
      requiresApproximateConfirmation.value = false;
      approximateConfirmed.value = true;

      locating.value = false;
      resolving.value = true;
      setStatus("Resolving your address from GPS…", "info");

      try {
        const reversed = await reverseGeocode(latitude, longitude);
        if (seq !== requestSequence) return;

        const resolvedPsgc = await resolvePsgcAddress(
          reversed.locality,
          reversed.province,
        );
        if (seq !== requestSequence) return;

        if (resolvedPsgc) {
          suppressWatch = true;
          try {
            provinceCode.value = resolvedPsgc.provinceCode;
            cities.value = await getPsgcCitiesForProvince(
              resolvedPsgc.provinceCode,
            );
            cityCode.value = resolvedPsgc.city?.code ?? null;
            barangays.value = resolvedPsgc.city
              ? await loadPsgcBarangays(resolvedPsgc.city)
              : [];
            const matchedBrgy = matchBarangayByName(
              barangays.value,
              reversed.barangay ?? reversed.locality,
            );
            barangayCode.value = matchedBrgy?.code ?? null;
            await nextTick();
          } finally {
            suppressWatch = false;
          }

          const accuracyNote =
            typeof accuracy === "number" && accuracy > 1500
              ? " GPS accuracy was low — please review or refine the address."
              : " Please review and correct any field if needed.";
          setStatus(
            `Location detected in ${resolvedPsgc.city?.name ?? reversed.locality}, ${resolvedPsgc.provinceName}.${accuracyNote}`,
            "success",
          );
        } else {
          setStatus(
            "GPS coordinates captured, but your area could not be matched automatically. Select your province, city, and barangay below to confirm.",
            "warning",
          );
        }
      } catch {
        if (seq !== requestSequence) return;
        setStatus(
          "GPS location captured, but address lookup was unavailable. Select your province, city, and barangay below to complete your location.",
          "warning",
        );
      } finally {
        if (seq === requestSequence) resolving.value = false;
      }
    },
    (geoError) => {
      if (seq !== requestSequence) return;
      locating.value = false;
      if (geoError.code === geoError.PERMISSION_DENIED) {
        setStatus(
          "Location permission was denied. No problem — select your province, city, and barangay manually below.",
          "info",
        );
      } else if (geoError.code === geoError.TIMEOUT) {
        setStatus(
          "Location detection timed out. You can try again or enter your location manually below.",
          "warning",
        );
      } else {
        setStatus(
          "Your current location could not be determined. Enter your location manually below.",
          "warning",
        );
      }
    },
    { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 },
  );
};

const handleMapSelect = async (point: { latitude: number; longitude: number }) => {
  if (!isValidCoordinatePair(point.latitude, point.longitude)) {
    setStatus("Please click a valid point on the map.", "warning");
    return;
  }

  const seq = ++requestSequence;
  resolvedPoint.value = {
    latitude: Number(point.latitude.toFixed(6)),
    longitude: Number(point.longitude.toFixed(6)),
  };
  precision.value = "pin";
  method.value = "manual";
  requiresApproximateConfirmation.value = false;
  approximateConfirmed.value = true;
  setStatus("Map pin confirmed.", "success");

  // Fill missing province/city/barangay only when not already chosen by the user.
  if (!provinceCode.value || !cityCode.value) {
    resolving.value = true;
    try {
      const reversed = await reverseGeocode(point.latitude, point.longitude);
      if (seq !== requestSequence) return;
      const resolvedPsgc = await resolvePsgcAddress(
        reversed.locality,
        reversed.province,
      );
      if (seq !== requestSequence || !resolvedPsgc) return;
      suppressWatch = true;
      try {
        if (!provinceCode.value) {
          provinceCode.value = resolvedPsgc.provinceCode;
          cities.value = await getPsgcCitiesForProvince(
            resolvedPsgc.provinceCode,
          );
        }
        if (!cityCode.value && resolvedPsgc.city) {
          cityCode.value = resolvedPsgc.city.code;
          barangays.value = await loadPsgcBarangays(resolvedPsgc.city);
        }
        if (!barangayCode.value && barangays.value.length) {
          barangayCode.value =
            matchBarangayByName(barangays.value, reversed.barangay)?.code ??
            null;
        }
        await nextTick();
      } finally {
        suppressWatch = false;
      }
      setStatus(
        tx("Map pin confirmed in {city}, {province}.", { city: selectedCity.value?.name ?? resolvedPsgc.city?.name ?? reversed.locality, province: selectedProvince.value?.name ?? resolvedPsgc.provinceName }),
        "success",
      );
    } catch {
      // Keep the confirmed pin; user can pick province/city manually.
    } finally {
      if (seq === requestSequence) resolving.value = false;
    }
  }
};

watch(provinceCode, async (code) => {
  if (suppressWatch) return;
  cities.value = code ? await getPsgcCitiesForProvince(code) : [];
  barangays.value = [];
  cityCode.value = null;
  barangayCode.value = null;
  if (precision.value !== "pin") {
    resolvedPoint.value = null;
    precision.value = null;
    requiresApproximateConfirmation.value = false;
    approximateConfirmed.value = false;
  }
});

watch(cityCode, async (code) => {
  if (suppressWatch) return;
  const city = cities.value.find((item) => item.code === code) ?? null;
  barangaysLoading.value = true;
  barangays.value = await loadPsgcBarangays(city);
  barangaysLoading.value = false;
  barangayCode.value = null;

  if (!city) {
    if (precision.value !== "pin") {
      resolvedPoint.value = null;
      precision.value = null;
    }
    return;
  }

  // If the user hasn't explicitly placed a GPS/map pin, resolve coordinates for the selected locality.
  if (precision.value !== "gps" && precision.value !== "pin") {
    scheduleManualGeocode(350);
  }
});

watch(barangayCode, () => {
  if (suppressWatch) return;
  if (
    selectedCity.value &&
    precision.value !== "gps" &&
    precision.value !== "pin"
  ) {
    scheduleManualGeocode(350);
  }
});

const onAddressDetailsBlur = () => {
  if (
    addressDetails.value.trim() &&
    selectedCity.value &&
    precision.value !== "gps" &&
    precision.value !== "pin"
  ) {
    scheduleManualGeocode(150);
  }
};

watch(
  () => props.modelValue,
  (incoming) => {
    if (incoming && !provinceCode.value && !cityCode.value) {
      void hydrateFromModel(incoming);
    }
  },
);

const reset = () => {
  suppressWatch = true;
  provinceCode.value = null;
  cityCode.value = null;
  barangayCode.value = null;
  addressDetails.value = "";
  cities.value = [];
  barangays.value = [];
  resolvedPoint.value = null;
  precision.value = null;
  method.value = "manual";
  requiresApproximateConfirmation.value = false;
  approximateConfirmed.value = false;
  showGpsConsent.value = false;
  showMap.value = props.showMapByDefault;
  statusMessage.value = "";
  void nextTick(() => {
    suppressWatch = false;
  });
  emit("update:modelValue", null);
};

defineExpose({ reset, hydrateFromModel });

onMounted(async () => {
  provincesLoading.value = true;
  provinces.value = await getPsgcProvinces();
  provincesLoading.value = false;
  if (props.modelValue) {
    await hydrateFromModel(props.modelValue);
  }
});

onUnmounted(() => {
  if (geocodeTimer) clearTimeout(geocodeTimer);
});
</script>

<template>
  <fieldset class="location-picker" :class="{ 'location-picker--compact': compact }">
    <div class="lp-header">
      <div class="lp-title-group">
        <legend class="lp-legend">
          <v-icon icon="mdi-map-marker-radius" size="18" aria-hidden="true" />
          {{ $tx(legend) }}
          <span v-if="required" class="lp-required" aria-hidden="true">*</span>
        </legend>
        <p class="lp-purpose">{{ $tx(purposeText) }}</p>
      </div>
      <div class="lp-header-actions">
        <button
          type="button"
          class="lp-gps-btn"
          :disabled="locating || resolving"
          @click="requestGpsFlow"
        >
          <v-progress-circular
            v-if="locating"
            indeterminate
            size="15"
            width="2"
            aria-hidden="true"
          />
          <v-icon v-else icon="mdi-crosshairs-gps" size="16" aria-hidden="true" />
          <span>{{ locating ? $tx('Locating…') : $tx('Use My Current Location') }}</span>
        </button>
        <button
          type="button"
          class="lp-map-toggle"
          :aria-expanded="showMap"
          @click="showMap = !showMap"
        >
          <v-icon :icon="showMap ? 'mdi-map-minus-outline' : 'mdi-map-marker-plus-outline'" size="16" aria-hidden="true" />
          <span>{{ showMap ? $tx('Hide map') : $tx('Pin on map') }}</span>
        </button>
      </div>
    </div>

    <div v-if="showGpsConsent" class="lp-gps-consent" role="region" :aria-label="$tx('Location permission notice')">
      <div class="lp-gps-consent-copy">
        <strong>{{ $tx('Allow location access?') }}</strong>
        <span>
          {{ $tx('SIKLO will ask your browser for your current coordinates to fill your address and prioritize nearby sellers. Exact coordinates are never shown publicly.') }}
        </span>
      </div>
      <div class="lp-gps-consent-actions">
        <button type="button" class="lp-btn-primary" @click="executeBrowserGeolocation">
          {{ $tx('Allow & Detect') }}
        </button>
        <button type="button" class="lp-btn-secondary" @click="cancelGpsConsent">
          {{ $tx('Enter manually') }}
        </button>
      </div>
    </div>

    <div class="lp-grid">
      <v-autocomplete
        v-model="provinceCode"
        :items="provinceItems"
        item-title="title"
        item-value="value"
        :label="$tx('Province')"
        name="province"
        autocomplete="address-level1"
        variant="outlined"
        :density="compact ? 'compact' : 'comfortable'"
        :loading="provincesLoading"
        hide-details="auto"
        prepend-inner-icon="mdi-map-outline"
        :menu-props="{ maxHeight: 280 }"
        :no-data-text="$tx('No matching province')"
      >
        <template #item="{ props: itemProps, item }">
          <v-list-item v-bind="itemProps" :subtitle="item.raw?.regionShort" />
        </template>
      </v-autocomplete>

      <v-autocomplete
        v-model="cityCode"
        :items="cityItems"
        item-title="title"
        item-value="value"
        :label="$tx('City or Municipality')"
        name="city"
        autocomplete="address-level2"
        variant="outlined"
        :density="compact ? 'compact' : 'comfortable'"
        :disabled="!provinceCode"
        hide-details="auto"
        prepend-inner-icon="mdi-city-variant-outline"
        :menu-props="{ maxHeight: 280 }"
        :no-data-text="$tx('Select a province first')"
      >
        <template #item="{ props: itemProps, item }">
          <v-list-item v-bind="itemProps" :subtitle="item.raw?.subtitle" />
        </template>
      </v-autocomplete>

      <v-autocomplete
        v-model="barangayCode"
        :items="barangayItems"
        item-title="title"
        item-value="value"
        :label="$tx('Barangay')"
        name="barangay"
        autocomplete="address-level3"
        variant="outlined"
        :density="compact ? 'compact' : 'comfortable'"
        :disabled="!cityCode"
        :loading="barangaysLoading"
        hide-details="auto"
        clearable
        prepend-inner-icon="mdi-home-map-marker"
        :menu-props="{ maxHeight: 280 }"
        :no-data-text="$tx('No barangays available')"
      />

      <v-text-field
        v-model="addressDetails"
        :label="$tx('Street / Purok / Landmark (optional)')"
        name="addressDetails"
        autocomplete="street-address"
        variant="outlined"
        :density="compact ? 'compact' : 'comfortable'"
        hide-details="auto"
        prepend-inner-icon="mdi-sign-direction"
        :placeholder="$tx('e.g. Purok 4, near public market')"
        @blur="onAddressDetailsBlur"
      />
    </div>

    <div v-if="selectedProvince" class="lp-region-line">
      <span>{{ $tx('Region:') }} <strong>{{ selectedProvince.regionName }}</strong></span>
      <span v-if="selectedCity?.independent" class="lp-independent-note">
        · {{ selectedCity.name }} {{ $tx('is an independent city') }}
      </span>
    </div>

    <div
      v-if="statusMessage"
      class="lp-status"
      :class="`lp-status--${statusTone}`"
      role="status"
      aria-live="polite"
    >
      <v-progress-circular
        v-if="resolving"
        indeterminate
        size="14"
        width="2"
        aria-hidden="true"
      />
      <v-icon
        v-else
        :icon="
          statusTone === 'success'
            ? 'mdi-check-circle-outline'
            : statusTone === 'warning'
              ? 'mdi-alert-circle-outline'
              : 'mdi-information-outline'
        "
        size="16"
        aria-hidden="true"
      />
      <span>{{ $tx(statusMessage) }}</span>
      <button
        v-if="requiresApproximateConfirmation && !approximateConfirmed && resolvedPoint"
        type="button"
        class="lp-inline-confirm"
        @click="confirmApproximateArea"
      >
        {{ $tx('Confirm approximate area') }}
      </button>
    </div>

    <div v-if="builtLocation" class="lp-confirmed-bar" role="status">
      <v-icon icon="mdi-map-marker-check" size="18" aria-hidden="true" />
      <div class="lp-confirmed-copy">
        <strong>{{ builtLocation.formattedAddress }}</strong>
        <span>
          {{ $tx(getLocationPrecisionLabel(builtLocation.precision)) }}
        </span>
      </div>
    </div>

    <p v-if="errorMessage" class="lp-error" role="alert">
      <v-icon icon="mdi-alert-outline" size="15" aria-hidden="true" />
      {{ $tx(errorMessage) }}
    </p>

    <div v-if="showMap" class="lp-map-wrap">
      <p class="lp-map-hint">
        {{ $tx('Click anywhere on the map to set or refine your location pin. Panning or zooming never moves your pin.') }}
      </p>
      <DeliveryRouteMap
        :destination="{}"
        :pickup="
          resolvedPoint
            ? {
                latitude: resolvedPoint.latitude,
                longitude: resolvedPoint.longitude,
                label: humanReadableAddress || 'Selected location',
              }
            : null
        "
        selectable
        @select="handleMapSelect"
      />
    </div>
  </fieldset>
</template>

<style scoped>
.location-picker {
  grid-column: 1 / -1;
  min-width: 0;
  margin: 0;
  padding: 12px 13px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.18);
  border-radius: 7px;
  background: rgba(var(--v-theme-surface-variant), 0.28);
}

.location-picker--compact {
  padding: 10px 12px;
}

.lp-header {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px 12px;
  margin-bottom: 10px;
}

.lp-title-group {
  flex: 1 1 220px;
  min-width: 0;
}

.lp-legend {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 0;
  font-size: 14px;
  font-weight: 700;
  color: inherit;
}

.lp-legend .v-icon {
  color: rgb(var(--v-theme-primary));
}

.lp-required {
  color: #923b33;
}

.lp-purpose {
  margin: 3px 0 0;
  font-size: 12px;
  line-height: 1.4;
  color: rgb(var(--v-theme-on-surface-variant));
}

.lp-header-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.lp-gps-btn,
.lp-map-toggle {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-height: 36px;
  padding: 5px 10px;
  border-radius: 5px;
  font: inherit;
  font-size: 12px;
  font-weight: 650;
  cursor: pointer;
  transition: background-color 140ms ease, border-color 140ms ease;
}

.lp-gps-btn {
  border: 1px solid rgb(var(--v-theme-primary));
  background: rgba(var(--v-theme-primary), 0.08);
  color: rgb(var(--v-theme-primary));
}

.lp-gps-btn:hover:not(:disabled) {
  background: rgba(var(--v-theme-primary), 0.16);
}

.lp-gps-btn:disabled {
  opacity: 0.65;
  cursor: wait;
}

.lp-map-toggle {
  border: 1px solid rgba(var(--v-theme-on-surface), 0.24);
  background: rgb(var(--v-theme-surface));
  color: rgb(var(--v-theme-on-surface));
}

.lp-map-toggle:hover {
  border-color: rgb(var(--v-theme-primary));
}

.lp-gps-consent {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 10px;
  padding: 10px 12px;
  border: 1px solid rgba(var(--v-theme-primary), 0.35);
  border-radius: 5px;
  background: rgba(var(--v-theme-primary), 0.07);
}

.lp-gps-consent-copy {
  flex: 1 1 240px;
  display: grid;
  gap: 2px;
  font-size: 12px;
  line-height: 1.4;
}

.lp-gps-consent-copy strong {
  font-size: 13px;
}

.lp-gps-consent-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.lp-btn-primary,
.lp-btn-secondary {
  min-height: 36px;
  padding: 6px 12px;
  border-radius: 5px;
  font: inherit;
  font-size: 12px;
  font-weight: 650;
  cursor: pointer;
}

.lp-btn-primary {
  border: 0;
  background: rgb(var(--v-theme-primary));
  color: rgb(var(--v-theme-on-primary));
}

.lp-btn-secondary {
  border: 1px solid rgba(var(--v-theme-on-surface), 0.24);
  background: rgb(var(--v-theme-surface));
  color: rgb(var(--v-theme-on-surface));
}

.lp-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 9px 10px;
}

.lp-region-line {
  margin-top: 7px;
  font-size: 11.5px;
  color: rgb(var(--v-theme-on-surface-variant));
}

.lp-status {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 7px;
  margin-top: 8px;
  padding: 7px 10px;
  border-radius: 5px;
  font-size: 12px;
  line-height: 1.4;
}

.lp-status--info {
  background: rgba(var(--v-theme-primary), 0.08);
  color: rgb(var(--v-theme-on-surface));
}

.lp-status--success {
  background: rgba(56, 104, 78, 0.12);
  color: rgb(var(--v-theme-on-surface));
}

.lp-status--warning {
  background: rgba(176, 118, 36, 0.14);
  color: rgb(var(--v-theme-on-surface));
}

.lp-inline-confirm {
  margin-left: auto;
  min-height: 32px;
  padding: 4px 10px;
  border: 0;
  border-radius: 4px;
  background: rgb(var(--v-theme-primary));
  color: rgb(var(--v-theme-on-primary));
  font: inherit;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}

.lp-confirmed-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 8px;
  padding: 8px 10px;
  border: 1px solid rgba(var(--v-theme-primary), 0.35);
  border-radius: 5px;
  background: rgb(var(--v-theme-surface));
}

.lp-confirmed-bar .v-icon {
  flex: none;
  color: rgb(var(--v-theme-primary));
}

.lp-confirmed-copy {
  display: grid;
  gap: 1px;
  min-width: 0;
  font-size: 12px;
}

.lp-confirmed-copy strong {
  font-size: 12.5px;
  line-height: 1.3;
  overflow-wrap: anywhere;
}

.lp-confirmed-copy span {
  font-size: 11px;
  color: rgb(var(--v-theme-on-surface-variant));
}

.lp-error {
  display: flex;
  align-items: center;
  gap: 5px;
  margin: 7px 0 0;
  color: #923b33;
  font-size: 12.5px;
  font-weight: 600;
}

.lp-map-wrap {
  margin-top: 10px;
}

.lp-map-hint {
  margin: 0 0 6px;
  font-size: 11.5px;
  color: rgb(var(--v-theme-on-surface-variant));
}

.lp-gps-btn:focus-visible,
.lp-map-toggle:focus-visible,
.lp-btn-primary:focus-visible,
.lp-btn-secondary:focus-visible,
.lp-inline-confirm:focus-visible {
  outline: 2px solid rgb(var(--v-theme-primary));
  outline-offset: 2px;
}

@media (max-width: 580px) {
  .lp-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
