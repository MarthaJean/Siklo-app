<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { storeToRefs } from "pinia";
import { useToast } from "vue-toastification";
import { useAuthUserStore } from "@/stores/authUser";
import {
  SELLER_TERMS_VERSION,
  useSellerTermsStore,
} from "@/stores/sellerTerms";

const authStore = useAuthUserStore();
const sellerTermsStore = useSellerTermsStore();
const toast = useToast();

const { userData, roleId } = storeToRefs(authStore);
const {
  requiresAcceptance,
  submitting,
  error: storeError,
} = storeToRefs(sellerTermsStore);

const agreed = ref(false);
const declining = ref(false);

const isDialogOpen = computed(() => requiresAcceptance.value);

const termsSections = [
  {
    number: "1",
    title: "Accurate Listings",
    body: "I agree to provide truthful descriptions, photographs, prices, quantities, and material conditions.",
  },
  {
    number: "2",
    title: "Permitted Materials",
    body: "I will list only materials that I am legally permitted to sell or distribute and will not knowingly offer hazardous, prohibited, or misleading goods.",
  },
  {
    number: "3",
    title: "Buyer Communication",
    body: "I will communicate respectfully with Buyers and provide accurate information about availability and arrangements.",
  },
  {
    number: "4",
    title: "Public Pickup Location",
    body: "I understand that sharing a general city or municipality is optional. I will not publish a private residential address as my public marketplace location.",
  },
  {
    number: "5",
    title: "Account Responsibility",
    body: "I am responsible for activities performed through my Seller account and agree to follow Siklo's marketplace rules.",
  },
  {
    number: "6",
    title: "Platform Management",
    body: "I understand that Siklo administrators may manage accounts and address violations of platform rules.",
  },
];

watch(
  [() => userData.value?.id, () => roleId.value],
  ([userId]) => {
    agreed.value = false;
    if (userId) {
      void sellerTermsStore.checkAcceptance();
    } else {
      sellerTermsStore.reset();
    }
  },
  { immediate: true },
);

const handleAccept = async () => {
  if (!agreed.value || submitting.value) {
    return;
  }

  const result = await sellerTermsStore.acceptTerms();
  if (result.success) {
    toast.success("Seller Terms & Conditions accepted. Welcome to Siklo!");
  } else {
    toast.error(result.error || "Could not record your agreement. Please try again.");
  }
};

const handleDecline = async () => {
  if (declining.value || submitting.value) {
    return;
  }

  declining.value = true;
  try {
    toast.info("Signed out. You must accept the Seller Terms to use Seller tools.");
    await sellerTermsStore.declineAndSignOut();
  } finally {
    declining.value = false;
  }
};
</script>

<template>
  <v-dialog
    :model-value="isDialogOpen"
    persistent
    no-click-animation
    max-width="640"
    aria-labelledby="seller-terms-title"
    aria-describedby="seller-terms-intro"
  >
    <v-card class="seller-terms-card" elevation="10">
      <div class="seller-terms-header">
        <div class="d-flex align-center justify-space-between flex-wrap ga-2 mb-2">
          <span class="terms-badge">
            <v-icon icon="mdi-storefront-check-outline" size="16" start />
            {{ $tx('Seller Onboarding •') }} {{ SELLER_TERMS_VERSION }}
          </span>
        </div>
        <h2 id="seller-terms-title" class="seller-terms-title">
          {{ $tx('Siklo Marketplace — Seller Terms & Conditions') }}
        </h2>
        <p id="seller-terms-intro" class="seller-terms-subtitle mb-0">
          {{ $tx('Welcome to Siklo! Before creating listings, please review your responsibilities as a Seller.') }}
        </p>
      </div>

      <v-divider />

      <v-card-text class="seller-terms-scroll" tabindex="0">
        <ol class="terms-list">
          <li
            v-for="section in termsSections"
            :key="section.number"
            class="terms-item"
          >
            <div class="terms-item-heading">
              <span class="terms-number">{{ section.number }}.</span>
              <strong>{{ $tx(section.title) }}</strong>
            </div>
            <p class="terms-item-body mb-0">
              {{ $tx(section.body) }}
            </p>
          </li>
        </ol>

        <v-alert
          v-if="storeError"
          type="error"
          variant="tonal"
          density="compact"
          class="mt-4"
        >
          {{ $tx(storeError) }}
        </v-alert>
      </v-card-text>

      <v-divider />

      <div class="seller-terms-footer">
        <div class="agreement-box">
          <div class="text-caption font-weight-bold text-uppercase agreement-label">
            {{ $tx('Agreement:') }}
          </div>
          <label class="agreement-checkbox-row" for="seller-terms-checkbox">
            <input
              id="seller-terms-checkbox"
              v-model="agreed"
              type="checkbox"
              class="agreement-native-checkbox"
              :disabled="submitting || declining"
            />
            <span class="agreement-copy">
              {{ $tx('I have read and agree to the Siklo Seller Terms & Conditions.') }}
            </span>
          </label>
        </div>

        <div class="seller-terms-actions">
          <v-btn
            variant="outlined"
            color="secondary"
            class="terms-btn-decline"
            :loading="declining"
            :disabled="submitting"
            @click="handleDecline"
          >
            {{ $tx('Not Now / Sign Out') }}
          </v-btn>
          <v-btn
            color="primary"
            variant="flat"
            class="terms-btn-accept"
            :loading="submitting"
            :disabled="!agreed || submitting || declining"
            @click="handleAccept"
          >
            {{ $tx('Accept & Continue') }}
          </v-btn>
        </div>
      </div>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.seller-terms-card {
  border-radius: 18px !important;
  background: rgb(var(--v-theme-surface)) !important;
  color: rgb(var(--v-theme-on-surface)) !important;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.14);
  overflow: hidden;
  display: flex;
  flex-direction: column;
  max-height: min(88vh, 760px);
}

.seller-terms-header {
  padding: 22px 24px 18px;
  background: linear-gradient(
    180deg,
    rgba(var(--v-theme-surface-variant), 0.55) 0%,
    rgba(var(--v-theme-surface), 0.95) 100%
  );
}

.terms-badge {
  display: inline-flex;
  align-items: center;
  padding: 4px 10px;
  border-radius: 999px;
  background: rgba(var(--v-theme-primary), 0.12);
  color: rgb(var(--v-theme-primary));
  font-size: 0.75rem;
  font-weight: 700;
  letter-spacing: 0.04em;
}

.seller-terms-title {
  font-size: clamp(1.25rem, 2.2vw, 1.55rem);
  font-weight: 700;
  line-height: 1.2;
  color: rgb(var(--v-theme-on-surface));
  margin-bottom: 6px;
}

.seller-terms-subtitle {
  font-size: 0.92rem;
  line-height: 1.45;
  color: rgb(var(--v-theme-on-surface-variant));
}

.seller-terms-scroll {
  padding: 18px 24px !important;
  overflow-y: auto;
  flex: 1 1 auto;
}

.terms-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 12px;
}

.terms-item {
  padding: 12px 14px;
  border-radius: 12px;
  background: rgba(var(--v-theme-surface-light), 0.75);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.08);
}

.terms-item-heading {
  display: flex;
  align-items: baseline;
  gap: 6px;
  font-size: 0.95rem;
  color: rgb(var(--v-theme-on-surface));
  margin-bottom: 4px;
}

.terms-number {
  color: rgb(var(--v-theme-primary));
  font-weight: 700;
}

.terms-item-body {
  font-size: 0.875rem;
  line-height: 1.45;
  color: rgb(var(--v-theme-on-surface-variant));
}

.seller-terms-footer {
  padding: 16px 24px 20px;
  background: rgb(var(--v-theme-surface));
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.agreement-box {
  padding: 12px 14px;
  border-radius: 12px;
  background: rgba(var(--v-theme-surface-variant), 0.45);
  border: 1px solid rgba(var(--v-theme-primary), 0.24);
}

.agreement-label {
  color: rgb(var(--v-theme-primary));
  letter-spacing: 0.06em;
  margin-bottom: 6px;
}

.agreement-checkbox-row {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  cursor: pointer;
  user-select: none;
}

.agreement-native-checkbox {
  width: 18px;
  height: 18px;
  margin-top: 2px;
  accent-color: rgb(var(--v-theme-primary));
  cursor: pointer;
  flex: 0 0 auto;
}

.agreement-native-checkbox:focus-visible {
  outline: 2px solid rgb(var(--v-theme-primary));
  outline-offset: 2px;
}

.agreement-copy {
  font-size: 0.92rem;
  font-weight: 600;
  line-height: 1.35;
  color: rgb(var(--v-theme-on-surface));
}

.seller-terms-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 12px;
  flex-wrap: wrap;
}

.terms-btn-decline,
.terms-btn-accept {
  text-transform: none;
  font-weight: 600;
  letter-spacing: 0.01em;
  min-height: 42px;
  border-radius: 10px;
}

@media (max-width: 599px) {
  .seller-terms-header,
  .seller-terms-scroll,
  .seller-terms-footer {
    padding-inline: 16px !important;
  }

  .seller-terms-actions {
    flex-direction: column-reverse;
    align-items: stretch;
  }

  .terms-btn-decline,
  .terms-btn-accept {
    width: 100%;
  }
}
</style>
