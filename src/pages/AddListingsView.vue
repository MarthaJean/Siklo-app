<script setup lang="ts">
import InnerLayoutWrapper from "@/layouts/InnerLayoutWrapper.vue";
import SellerListings from "@/pages/seller/SellerListings.vue";
import { useRouter } from "vue-router";

const router = useRouter();

const goBack = () => {
  router.push("/mylistings");
};

const handleListingCreated = () => {
  router.push("/mylistings");
};
</script>

<template>
  <InnerLayoutWrapper>
    <template #content>
      <v-container fluid class="pa-4">
        <v-btn
          class="mb-4"
          variant="text"
          color="primary"
          prepend-icon="mdi-arrow-left"
          @click="goBack"
        >
          {{ $tx('Back to Seller Dashboard') }}
        </v-btn>
        <SellerListings @created="handleListingCreated" />
      </v-container>
    </template>
  </InnerLayoutWrapper>
</template>
