<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from "vue";
import QRCode from "qrcode";
import { formatPricePhp } from "@/pages/hometab/utils/helpers";
import {
  sessionRequiredAmount,
  simulateCheckoutPayment,
} from "@/services/paymentService";
import type { CheckoutPaymentSession } from "@/services/paymentService";

const props = defineProps<{
  modelValue: boolean;
  session: CheckoutPaymentSession | null;
}>();

const emit = defineEmits<{
  (e: "update:modelValue", value: boolean): void;
  (e: "paid"): void;
}>();

const qrDataUrl = ref("");
const paying = ref(false);
const payError = ref("");
const now = ref(Date.now());
let ticker: ReturnType<typeof setInterval> | null = null;

const open = computed({
  get: () => props.modelValue,
  set: (value: boolean) => emit("update:modelValue", value),
});

const requiredAmount = computed(() =>
  props.session ? sessionRequiredAmount(props.session) : 0,
);
const totalAmount = computed(() => Number(props.session?.total_amount ?? 0));
const balanceAmount = computed(() =>
  props.session ? totalAmount.value - requiredAmount.value : 0,
);
const isCod = computed(() => props.session?.payment_method === "cod");
const expiresAtMs = computed(() =>
  props.session ? new Date(props.session.expires_at).getTime() : 0,
);
const secondsLeft = computed(() =>
  Math.max(0, Math.floor((expiresAtMs.value - now.value) / 1000)),
);
const expired = computed(() => Boolean(props.session) && secondsLeft.value <= 0);
const countdownLabel = computed(() => {
  const minutes = Math.floor(secondsLeft.value / 60);
  const seconds = secondsLeft.value % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
});

watch(
  () => props.session?.qr_payload,
  async (payload) => {
    qrDataUrl.value = "";
    if (!payload) return;
    try {
      qrDataUrl.value = await QRCode.toDataURL(payload, {
        width: 256,
        margin: 2,
        color: { dark: "#1b4332", light: "#fdfbf5" },
      });
    } catch {
      qrDataUrl.value = "";
    }
  },
  { immediate: true },
);

watch(open, (isOpen) => {
  payError.value = "";
  if (isOpen) {
    now.value = Date.now();
    ticker = setInterval(() => {
      now.value = Date.now();
    }, 1000);
  } else if (ticker) {
    clearInterval(ticker);
    ticker = null;
  }
});

const simulatePayment = async () => {
  if (!props.session || paying.value || expired.value) return;
  paying.value = true;
  payError.value = "";
  try {
    await simulateCheckoutPayment(props.session.payment_reference);
    emit("paid");
  } catch {
    payError.value = "The simulated payment could not be recorded. Try again or return to checkout.";
  } finally {
    paying.value = false;
  }
};

const close = () => {
  if (!paying.value) open.value = false;
};
onUnmounted(() => { if (ticker) clearInterval(ticker); });
</script>

<template>
  <v-dialog v-model="open" max-width="480" persistent>
    <v-card class="sim-pay-card" variant="flat">
      <div class="sim-pay-header">
        <div><span class="sim-kicker">{{ $tx('SIKLO / SECURE CHECKOUT') }}</span><h2>{{ isCod ? $tx('COD down payment') : $tx('E-Wallet QR payment') }}</h2></div>
        <v-btn icon="mdi-close" variant="text" size="small" :disabled="paying" :aria-label="$tx('Return to checkout')" @click="close" />
      </div>

      <v-card-text class="px-5 pb-2 text-center">
        <div class="text-caption text-medium-emphasis mb-1">
          {{ isCod ? $tx('Required 20% down payment') : $tx('Full order payment') }}
        </div>
        <div class="text-h4 font-weight-bold sim-pay-amount mb-3">
          {{ formatPricePhp(requiredAmount) }}
        </div>

        <div class="sim-qr-frame mx-auto mb-3">
          <v-img v-if="qrDataUrl" :src="qrDataUrl" :alt="$tx('Simulated payment QR code')" width="256" height="256" class="mx-auto" />
          <div v-else class="d-flex align-center justify-center" style="height: 256px" role="status" :aria-label="$tx('Preparing simulated QR code')">
            <v-progress-circular indeterminate size="24" width="2" color="primary" />
          </div>
          <div v-if="expired" class="sim-qr-overlay d-flex flex-column align-center justify-center">
            <v-icon icon="mdi-clock-alert-outline" size="30" color="error" class="mb-1" />
            <span class="text-body-2 font-weight-medium">{{ $tx('Reference expired') }}</span>
          </div>
        </div>

        <p class="sim-instructions">{{ $tx('Review the amount and reference, then use the button below to record a simulated payment. The QR code does not transfer money.') }}</p>
        <div class="text-caption text-medium-emphasis mb-1">{{ $tx('Payment reference') }}</div>
        <div class="text-body-2 font-weight-bold sim-pay-reference mb-2">
          {{ session?.payment_reference }}
        </div>
        <div class="text-caption mb-3" :class="expired ? 'text-error' : 'text-medium-emphasis'">
          <v-icon icon="mdi-clock-outline" size="14" class="me-1" />
          {{ expired ? $tx('Expired — return to checkout to start again') : $tx('Expires in {time}', { time: countdownLabel }) }}
        </div>

        <template v-if="isCod">
          <v-divider class="mb-2" />
          <div class="d-flex justify-space-between text-body-2">
            <span class="text-medium-emphasis">{{ $tx('Order total') }}</span>
            <span class="font-weight-medium">{{ formatPricePhp(totalAmount) }}</span>
          </div>
          <div class="d-flex justify-space-between text-body-2 mb-2">
            <span class="text-medium-emphasis">{{ $tx('Balance upon delivery / pickup') }}</span>
            <span class="font-weight-medium">{{ formatPricePhp(balanceAmount) }}</span>
          </div>
        </template>

        <v-alert type="info" variant="tonal" density="compact" class="text-start mb-2">
          {{ $tx('Simulation only. No real money will be transferred.') }}
        </v-alert>
        <v-alert v-if="payError" type="error" variant="tonal" density="compact" class="text-start mb-2">
          {{ $tx(payError) }}
        </v-alert>
      </v-card-text>

      <v-card-actions class="px-5 pb-5 d-flex flex-column ga-2">
        <v-btn
          block
          color="primary"
          variant="elevated"
          prepend-icon="mdi-qrcode-scan"
          :loading="paying"
          :disabled="expired || !session"
          @click="simulatePayment"
        >
          {{ paying ? $tx('Recording simulation…') : $tx('Simulate Payment') }}
        </v-btn>
        <v-btn block variant="text" :disabled="paying" @click="close">
          {{ $tx('Return to Checkout') }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.sim-pay-card { max-height: calc(100dvh - 32px); overflow-y: auto; border-radius: 3px !important; background: rgb(var(--v-theme-surface)); color: rgb(var(--v-theme-on-surface)); }
.sim-pay-header { display: flex; align-items: start; justify-content: space-between; gap: 12px; padding: 21px 23px 15px; border-bottom: 1px solid rgba(var(--v-theme-on-surface), .13); }
.sim-kicker { color: rgb(var(--v-theme-primary)); font-size: 10px; font-weight: 800; letter-spacing: .12em; }
.sim-pay-header h2 { margin: 5px 0 0; font-family: Georgia, serif; font-size: 27px; font-weight: 500; line-height: 1.2; }
.sim-pay-amount { color: rgb(var(--v-theme-primary)); }
.sim-pay-reference { overflow-wrap: anywhere; font-variant-numeric: tabular-nums; letter-spacing: .04em; }
.sim-qr-frame { position: relative; width: 272px; padding: 7px; border: 1px solid rgba(var(--v-theme-on-surface), .22); background: #fdfbf5; }
.sim-qr-overlay { position: absolute; inset: 0; background: rgba(var(--v-theme-surface), .94); }
.sim-instructions { max-width: 38ch; margin: 0 auto 14px; color: rgb(var(--v-theme-on-surface-variant)); font-size: 12px; line-height: 1.5; }
.sim-pay-card :deep(.v-alert), .sim-pay-card :deep(.v-btn) { border-radius: 3px; }
.sim-pay-card :deep(.v-btn) { min-height: 44px; }
@media (max-width: 480px) { .sim-pay-header { padding: 17px 16px 12px; } .sim-pay-card :deep(.v-card-text) { padding-left: 16px !important; padding-right: 16px !important; } .sim-pay-card :deep(.v-card-actions) { padding-left: 16px !important; padding-right: 16px !important; } }
</style>