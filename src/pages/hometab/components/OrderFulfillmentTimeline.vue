<script setup lang="ts">
import { computed } from "vue";
import type { FulfillmentOrder } from "@/services/ordersService";
import type { OrderEvent } from "@/services/paymentService";
import { orderTimeline, paymentTimelineEvents } from "@/pages/hometab/utils/orderTimeline";

const props = defineProps<{ order: FulfillmentOrder; events?: OrderEvent[]; detailsUnavailable?: boolean }>();
const steps = computed(() => orderTimeline(props.order, props.events));
const paymentEvents = computed(() => paymentTimelineEvents(props.events));
const dateLabel = (value: string) => new Date(value).toLocaleString("en-PH", { dateStyle: "medium", timeStyle: "short" });
</script>

<template>
  <section aria-labelledby="progress-title" class="fulfillment-timeline">
    <h3 id="progress-title">{{ $tx('Fulfillment progress') }}</h3>
    <ol class="timeline-list">
      <li v-for="step in steps" :key="step.key" class="timeline-step" :class="`timeline-step--${step.state}`">
        <span class="timeline-marker" aria-hidden="true"><v-icon :icon="step.state === 'complete' ? 'mdi-check' : step.state === 'current' ? 'mdi-circle-medium' : 'mdi-circle-small'" size="16" /></span>
        <div class="timeline-copy"><strong>{{ $tx(step.label) }}</strong><span v-if="step.timestamp">{{ dateLabel(step.timestamp) }}</span><span v-else-if="step.state === 'unrecorded'">{{ $tx('Timestamp not recorded') }}</span><span v-else-if="step.state === 'current'">{{ $tx('Current stage') }}</span></div>
      </li>
    </ol>
    <p v-if="detailsUnavailable" class="timeline-note">{{ $tx('Event history is temporarily unavailable. Refresh to try again.') }}</p>
    <div v-if="paymentEvents.length" class="payment-events">
      <h4>{{ $tx('Payment events') }}</h4>
      <p v-for="(event, index) in paymentEvents" :key="`${event.event}-${index}`"><v-icon icon="mdi-cash-check" size="17" aria-hidden="true" /><span>{{ event.event === 'cod_collected' ? $tx('Simulated COD balance collection') : $tx('Simulated refund recorded') }}</span><time :datetime="event.created_at">{{ dateLabel(event.created_at) }}</time></p>
    </div>
  </section>
</template>

<style scoped>
h3 { margin: 0 0 13px; font-family: Georgia, serif; font-size: 23px; font-weight: 400; }
h4 { margin: 0 0 9px; font-size: 13px; }
.timeline-list { list-style: none; margin: 0; padding: 0; }
.timeline-step { display: flex; gap: 12px; min-height: 48px; position: relative; color: rgb(var(--v-theme-on-surface-variant)); }
.timeline-step:not(:last-child)::before { content: ''; position: absolute; left: 13px; top: 24px; bottom: 0; width: 1px; background: rgba(var(--v-theme-on-surface), .2); }
.timeline-marker { flex: none; display: grid; place-items: center; width: 27px; height: 27px; border: 1px solid rgba(var(--v-theme-on-surface), .2); border-radius: 50%; background: rgb(var(--v-theme-surface)); }
.timeline-step--complete .timeline-marker { background: rgb(var(--v-theme-primary)); border-color: rgb(var(--v-theme-primary)); color: rgb(var(--v-theme-on-primary)); }
.timeline-step--current .timeline-marker { border: 2px solid rgb(var(--v-theme-primary)); color: rgb(var(--v-theme-primary)); }
.timeline-step--current .timeline-copy strong { color: rgb(var(--v-theme-primary)); }
.timeline-step--upcoming { opacity: .65; }
.timeline-step--upcoming .timeline-copy strong { color: rgb(var(--v-theme-on-surface-variant)); font-weight: 500; }
.timeline-copy { display: flex; flex-direction: column; gap: 2px; padding: 3px 0 10px; font-size: 12px; }
.timeline-copy strong { color: rgb(var(--v-theme-on-surface)); font-size: 13px; }
.timeline-note { color: rgb(var(--v-theme-on-surface-variant)); font-size: 12px; }
.payment-events { border-top: 1px solid rgba(var(--v-theme-on-surface), .13); margin-top: 5px; padding-top: 15px; }
.payment-events p { display: flex; align-items: baseline; flex-wrap: wrap; gap: 8px; margin: 0 0 8px; font-size: 12px; }
.payment-events .v-icon { color: rgb(var(--v-theme-primary)); }
.payment-events time { margin-left: auto; color: rgb(var(--v-theme-on-surface-variant)); }
</style>
