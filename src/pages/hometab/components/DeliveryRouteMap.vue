<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { RoutePreview } from "@/services/deliveryService";

type Props = {
  destination: { latitude?: number | null; longitude?: number | null };
  pickup?: { latitude: number; longitude: number; label: string } | null;
  distanceKm?: number | null;
  /** Privacy-safe road preview from the Seller's public locality; null when unavailable. */
  preview?: RoutePreview | null;
  /** Allows clicking the map to choose an exact private dispatch point. */
  selectable?: boolean;
};

const props = defineProps<Props>();
const emit = defineEmits<{ select: [point: { latitude: number; longitude: number }] }>();
const mapContainer = ref<HTMLDivElement | null>(null);
let map: L.Map | null = null;
let layer: L.LayerGroup | null = null;

const sellerStyle = { color: "#38684E", fillColor: "#38684E", fillOpacity: 1, radius: 7, weight: 2 };
const buyerStyle = { color: "#B03A2E", fillColor: "#B03A2E", fillOpacity: 1, radius: 7, weight: 2 };

const render = () => {
  if (!map || !layer) return;
  layer.clearLayers();
  const destination = props.destination.latitude != null && props.destination.longitude != null
    ? [props.destination.latitude, props.destination.longitude] as L.LatLngTuple
    : null;
  const pickup = props.pickup ? [props.pickup.latitude, props.pickup.longitude] as L.LatLngTuple : null;
  const bounds: L.LatLngTuple[] = [];

  if (pickup) {
    L.circleMarker(pickup, sellerStyle)
      .bindTooltip(`Seller pickup area: ${props.pickup?.label}`, { permanent: false })
      .addTo(layer);
    bounds.push(pickup);
  }
  if (destination) {
    L.circleMarker(destination, buyerStyle)
      .bindTooltip("Delivery destination", { permanent: false })
      .addTo(layer);
    bounds.push(destination);
  }

  if (props.preview?.geometry) {
    const routeLayer = L.geoJSON(props.preview.geometry, {
      style: { color: "#38684E", weight: 4, opacity: 0.9 },
    }).bindTooltip(
      `Preview road route (${Number(props.preview.distance_km).toFixed(1)} km, about ${props.preview.duration_minutes} min drive). ` +
        "Approximate preview from the public pickup locality; the quoted fee uses the private dispatch route.",
    );
    routeLayer.addTo(layer);
    try {
      const routeBounds = routeLayer.getBounds();
      if (routeBounds.isValid()) {
        map.fitBounds(routeBounds, { padding: [28, 28] });
        return;
      }
    } catch {
      // Fall back to marker bounds when route bounds are unavailable.
    }
  }

  if (bounds.length > 1) map.fitBounds(bounds, { padding: [24, 24] });
  else if (bounds.length === 1) map.setView(bounds[0], 12);
  else map.setView([8.95, 125.54], 8);
};

onMounted(async () => {
  await nextTick();
  if (!mapContainer.value) return;
  map = L.map(mapContainer.value, { zoomControl: true }).setView([8.95, 125.54], 8);
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { attribution: "© OpenStreetMap contributors" }).addTo(map);
  layer = L.layerGroup().addTo(map);
  if (props.selectable) {
    map.on("click", (event: L.LeafletMouseEvent) => {
      emit("select", { latitude: event.latlng.lat, longitude: event.latlng.lng });
    });
  }
  render();
  requestAnimationFrame(() => map?.invalidateSize({ pan: false }));
});

watch(
  () => [props.destination.latitude, props.destination.longitude, props.pickup, props.distanceKm, props.preview] as const,
  render,
  { deep: true },
);
onUnmounted(() => { map?.remove(); map = null; layer = null; });
</script>

<template>
  <div
    ref="mapContainer"
    class="delivery-route-map"
    role="group"
    :aria-label="props.selectable ? $tx('Click the map to set your exact dispatch point') : $tx('Privacy-safe delivery route map')"
  />
</template>

<style scoped>
.delivery-route-map { width: 100%; height: 240px; border-radius: 3px; overflow: hidden; background: rgb(var(--v-theme-surface-variant)); }
</style>
