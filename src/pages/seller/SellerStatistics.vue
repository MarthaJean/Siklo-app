<script setup lang="ts">
import { computed, watch } from "vue";
import { storeToRefs } from "pinia";
import { useAuthUserStore } from "@/stores/authUser";
import { useListingsDataStore } from "@/stores/listingsData";
import { useTransactionsDataStore } from "@/stores/transactionsData";

const props = defineProps<{
  messagesCount: number;
  ordersCount?: number;
}>();

const authStore = useAuthUserStore();
const listingsStore = useListingsDataStore();
const transactionsStore = useTransactionsDataStore();

const { listings, loading: listingsLoading } = storeToRefs(listingsStore);
const { transactions, loading: transactionsLoading } =
  storeToRefs(transactionsStore);

const sellerId = computed(() => authStore.userData?.id || null);
const isLoading = computed(
  () => listingsLoading.value || transactionsLoading.value,
);

const sellerListings = computed(() => {
  if (!sellerId.value) return [];
  return (listings.value || []).filter(
    (listing) => listing.seller_id === sellerId.value,
  );
});

const totalListingsCount = computed(() => sellerListings.value.length);

const activeListingsCount = computed(() => {
  return sellerListings.value.filter(
    (listing) => (listing.status || "active").toLowerCase() === "active",
  ).length;
});

const inactiveListingsCount = computed(
  () => totalListingsCount.value - activeListingsCount.value,
);

const sellerTransactions = computed(() => {
  if (!sellerId.value) return [];
  return (transactions.value || []).filter(
    (item) => item.seller_id === sellerId.value,
  );
});

const transactionsCount = computed(() => sellerTransactions.value.length);
const ordersAndTransactionsCount = computed(
  () => (props.ordersCount ?? 0) + transactionsCount.value,
);

const loadSellerStats = async () => {
  if (!sellerId.value) {
    return;
  }

  await Promise.all([
    listingsStore.fetchListingsBySellerId(sellerId.value),
    transactionsStore.fetchTransactionsBySellerId(sellerId.value),
  ]);
};

watch(
  () => sellerId.value,
  (newSellerId) => {
    if (newSellerId) {
      void loadSellerStats();
    }
  },
  { immediate: true },
);
</script>

<template>
  <v-row dense class="seller-stats-grid">
    <v-col cols="6" md="3">
      <v-card class="stat-card pa-4 h-100" variant="outlined">
        <div class="d-flex align-center justify-space-between mb-2">
          <span class="stat-label">Total Listings</span>
          <v-avatar size="34" color="primary" variant="tonal">
            <v-icon icon="mdi-package-variant-closed" size="18" />
          </v-avatar>
        </div>
        <div class="stat-value">
          <span v-if="!isLoading">{{ totalListingsCount }}</span>
          <v-progress-circular
            v-else
            indeterminate
            size="20"
            width="2"
            color="primary"
          />
        </div>
        <div class="stat-meta">
          {{ activeListingsCount }} active • {{ inactiveListingsCount }} inactive
        </div>
      </v-card>
    </v-col>

    <v-col cols="6" md="3">
      <v-card class="stat-card pa-4 h-100" variant="outlined">
        <div class="d-flex align-center justify-space-between mb-2">
          <span class="stat-label">Active Listings</span>
          <v-avatar size="34" color="success" variant="tonal">
            <v-icon icon="mdi-check-decagram-outline" size="18" />
          </v-avatar>
        </div>
        <div class="stat-value">
          <span v-if="!isLoading">{{ activeListingsCount }}</span>
          <v-progress-circular
            v-else
            indeterminate
            size="20"
            width="2"
            color="primary"
          />
        </div>
        <div class="stat-meta">
          Visible to Buyers in List of Goods
        </div>
      </v-card>
    </v-col>

    <v-col cols="6" md="3">
      <v-card class="stat-card pa-4 h-100" variant="outlined">
        <div class="d-flex align-center justify-space-between mb-2">
          <span class="stat-label">Messages</span>
          <v-avatar size="34" color="secondary" variant="tonal">
            <v-icon icon="mdi-message-text-outline" size="18" />
          </v-avatar>
        </div>
        <div class="stat-value">
          <span>{{ messagesCount }}</span>
        </div>
        <div class="stat-meta">
          Buyer transaction messages
        </div>
      </v-card>
    </v-col>

    <v-col cols="6" md="3">
      <v-card class="stat-card pa-4 h-100" variant="outlined">
        <div class="d-flex align-center justify-space-between mb-2">
          <span class="stat-label">Orders / Transactions</span>
          <v-avatar size="34" color="info" variant="tonal">
            <v-icon icon="mdi-handshake-outline" size="18" />
          </v-avatar>
        </div>
        <div class="stat-value">
          <span v-if="!isLoading">{{ ordersAndTransactionsCount }}</span>
          <v-progress-circular
            v-else
            indeterminate
            size="20"
            width="2"
            color="primary"
          />
        </div>
        <div class="stat-meta">
          Recorded marketplace transactions
        </div>
      </v-card>
    </v-col>
  </v-row>
</template>

<style scoped>
.stat-card {
  border-radius: 14px !important;
  background: rgb(var(--v-theme-surface));
  border-color: rgba(var(--v-theme-on-surface), 0.12) !important;
}

.stat-label {
  font-size: 0.875rem;
  font-weight: 500;
  color: rgb(var(--v-theme-on-surface-variant));
}

.stat-value {
  font-size: 1.85rem;
  font-weight: 700;
  line-height: 1.15;
  color: rgb(var(--v-theme-on-surface));
  margin-bottom: 4px;
}

.stat-meta {
  font-size: 0.78rem;
  color: rgb(var(--v-theme-on-surface-variant));
}
.stat-card { border-radius: 18px !important; min-height: 128px; position: relative; padding-left: 76px !important; }
.stat-card .v-avatar { position: absolute; left: 16px; top: 20px; width: 46px !important; height: 46px !important; border-radius: 14px; }
.stat-card .v-icon { font-size: 26px !important; }
.stat-card .stat-value { font-size: 2rem; }
.stat-meta { font-size: .75rem; line-height: 1.4; }
@media (max-width: 1279px) { .stat-card { padding-left: 16px !important; } .stat-card .v-avatar { display: none; } }
@media (max-width: 600px) { .stat-card { padding: 14px !important; min-height: 124px; } .stat-label { font-size: .8rem; } }
</style>
