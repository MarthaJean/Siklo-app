<script setup lang="ts">
import { tx } from "@/stores/locale";
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { formatPhpCentavos } from "@/services/sellerAnalyticsCore";

type MascotState = "loading" | "success" | "growth" | "empty" | "error";
const props = defineProps<{
  state: MascotState;
  goodsSalesCents: number;
  completedOrders: number;
  growthPercent: number | null;
  rangeLabel: string;
}>();
const emit = defineEmits<{ retry: [] }>();
type Reaction = "curious" | "happy" | "celebrate" | null;

const message = computed(() => {
  if (props.state === "loading") return "Hmm... let's see how your sales are doing.";
  if (props.state === "error") return "I couldn't load your sales data. Let's try again.";
  if (props.state === "empty") return "Every harvest starts somewhere. Your progress will appear here.";
  if (props.state === "growth" && props.growthPercent !== null) {
    return tx("Goods sales increased by {percent}% compared with the previous period.", { percent: props.growthPercent });
  }
  if (props.growthPercent !== null && props.growthPercent < 0) {
    return tx("Goods sales decreased by {percent}% compared with the previous period.", { percent: Math.abs(props.growthPercent) });
  }
  if (props.growthPercent === 0) return "Goods sales matched the previous period.";
  return tx(props.completedOrders === 1 ? "{amount} in completed goods sales across {count} completed order." : "{amount} in completed goods sales across {count} completed orders.", { amount: formatPhpCentavos(props.goodsSalesCents), count: props.completedOrders });
});

const reaction = ref<Reaction>(null);
const pointerInside = ref(false);
const pointerNearMascot = ref(false);
const pointerOffset = ref({ x: 0, y: 0 });
const mascotButton = ref<HTMLButtonElement | null>(null);
const reducedMotion = ref(false);
const pointerTarget = { x: 0, y: 0 };
let animationFrame: number | null = null;
let reactionTimer: ReturnType<typeof setTimeout> | null = null;
let motionQuery: MediaQueryList | null = null;

const headTransform = computed(() => {
  const approach = reaction.value === "curious" ? 2 : reaction.value === "happy" ? 1 : reaction.value === "celebrate" ? 3 : 0;
  const celebrateTilt = reaction.value === "celebrate" ? 3 : 0;
  const angle = Math.max(-8, Math.min(8, pointerOffset.value.x * 8 + celebrateTilt));
  return `translate(${(pointerOffset.value.x * 6).toFixed(2)} ${(pointerOffset.value.y * 4 - approach).toFixed(2)}) rotate(${angle.toFixed(2)} 80 84)`;
});
const pupilTransform = computed(() =>
  `translate(${(pointerOffset.value.x * 2.5).toFixed(2)} ${(pointerOffset.value.y * 1.8).toFixed(2)})`,
);

const clearReactionTimer = () => {
  if (reactionTimer !== null) clearTimeout(reactionTimer);
  reactionTimer = null;
};

const animatePointer = () => {
  animationFrame = null;
  const current = pointerOffset.value;
  const next = {
    x: current.x + (pointerTarget.x - current.x) * 0.24,
    y: current.y + (pointerTarget.y - current.y) * 0.24,
  };
  pointerOffset.value = next;
  if (Math.abs(pointerTarget.x - next.x) > 0.015 || Math.abs(pointerTarget.y - next.y) > 0.015) {
    animationFrame = requestAnimationFrame(animatePointer);
  } else {
    pointerOffset.value = { ...pointerTarget };
  }
};

const queuePointerAnimation = () => {
  if (reducedMotion.value || animationFrame !== null) return;
  animationFrame = requestAnimationFrame(animatePointer);
};

const onMascotPointerEnter = (event: PointerEvent) => {
  if (reducedMotion.value || event.pointerType === "touch") return;
  pointerInside.value = true;
  pointerNearMascot.value = true;
  reaction.value = "happy";
  clearReactionTimer();
};

const onPanelPointerMove = (event: PointerEvent) => {
  if (reducedMotion.value || event.pointerType === "touch") return;
  const bounds = mascotButton.value?.getBoundingClientRect();
  if (!bounds || !bounds.width || !bounds.height) return;
  const deltaX = event.clientX - (bounds.left + bounds.width / 2);
  const deltaY = event.clientY - (bounds.top + bounds.height / 2);
  pointerTarget.x = Math.max(-1, Math.min(1, deltaX / 180));
  pointerTarget.y = Math.max(-1, Math.min(1, deltaY / 110));
  queuePointerAnimation();

  const overMascot = mascotButton.value?.contains(event.target as Node) || false;
  pointerInside.value = overMascot;
  pointerNearMascot.value = Math.abs(deltaX) < 180 && Math.abs(deltaY) < 105;
  if (reaction.value === "celebrate") return;
  reaction.value = overMascot ? "happy" : pointerNearMascot.value ? "curious" : null;
};

const onPanelPointerLeave = (event: PointerEvent) => {
  if (event.pointerType === "touch" && reaction.value === "celebrate") return;
  pointerInside.value = false;
  pointerNearMascot.value = false;
  reaction.value = null;
  clearReactionTimer();
  pointerTarget.x = 0;
  pointerTarget.y = 0;
  queuePointerAnimation();
};

const onMascotClick = () => {
  reaction.value = "celebrate";
  clearReactionTimer();
  reactionTimer = setTimeout(() => {
    reaction.value = pointerInside.value ? "happy" : pointerNearMascot.value ? "curious" : null;
  }, 850);
};

const onMotionPreferenceChange = (event: MediaQueryListEvent) => {
  reducedMotion.value = event.matches;
  if (!event.matches) return;
  if (animationFrame !== null) cancelAnimationFrame(animationFrame);
  animationFrame = null;
  pointerTarget.x = 0;
  pointerTarget.y = 0;
  pointerOffset.value = { x: 0, y: 0 };
  pointerInside.value = false;
  reaction.value = null;
  clearReactionTimer();
};

onMounted(() => {
  motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  reducedMotion.value = motionQuery.matches;
  motionQuery.addEventListener("change", onMotionPreferenceChange);
});

onBeforeUnmount(() => {
  if (animationFrame !== null) cancelAnimationFrame(animationFrame);
  clearReactionTimer();
  motionQuery?.removeEventListener("change", onMotionPreferenceChange);
});
</script>

<template>
  <section
    class="analytics-companion"
    :class="[`companion--${state}`, reaction && `companion--${reaction}`]"
    aria-live="polite"
    @pointermove="onPanelPointerMove"
    @pointerleave="onPanelPointerLeave"
  >
    <div class="mascot-art">
      <button
        ref="mascotButton"
        class="mascot-art-button"
        type="button"
        :aria-label="$tx('Celebrate with the SIKLO carabao')"
        @pointerenter="onMascotPointerEnter"
        @click="onMascotClick"
      >
        <svg class="analytics-mascot" viewBox="0 0 160 150" focusable="false" aria-hidden="true">
          <defs>
            <clipPath id="analytics-left-eye-clip" clipPathUnits="userSpaceOnUse"><path d="M47 79c0-7 4-12 10-12 5 0 8 4 8 10 0 7-4 12-10 12-5 0-8-4-8-10Z" /></clipPath>
            <clipPath id="analytics-right-eye-clip" clipPathUnits="userSpaceOnUse"><path d="M95 77c0-6 3-10 8-10 6 0 10 5 10 12 0 6-3 10-8 10-6 0-10-5-10-12Z" /></clipPath>
          </defs>
          <g class="mascot-ears-sway">
            <path d="M43 48C26 45 18 36 21 20c11 11 21 12 33 8l8 23Z" fill="#dfc79b" stroke="#344f43" stroke-width="3" stroke-linejoin="round"/>
            <path d="M117 48c17-3 25-12 22-28-11 11-21 12-33 8l-8 23Z" fill="#dfc79b" stroke="#344f43" stroke-width="3" stroke-linejoin="round"/>
            <path d="M32 54c-13-5-17-2-18 5-1 9 7 20 21 18Z" fill="#6e7762" stroke="#344f43" stroke-width="3"/>
            <path d="M128 54c13-5 17-2 18 5 1 9-7 20-21 18Z" fill="#6e7762" stroke="#344f43" stroke-width="3"/>
          </g>
          <g class="mascot-head-track" :transform="headTransform">
            <g class="mascot-head-breath">
              <path d="M37 63c0-24 18-39 43-39s43 15 43 39v25c0 29-18 47-43 47S37 117 37 88Z" fill="#66735f" stroke="#344f43" stroke-width="3"/>
              <path d="M47 59c5-18 20-28 33-28s28 10 33 28c-10-7-21-11-33-11S57 52 47 59Z" fill="#778573"/>
              <g class="mascot-eyes">
                <path d="M47 79c0-7 4-12 10-12 5 0 8 4 8 10 0 7-4 12-10 12-5 0-8-4-8-10Zm48-2c0-6 3-10 8-10 6 0 10 5 10 12 0 6-3 10-8 10-6 0-10-5-10-12Z" fill="#efe5cd"/>
                <g class="mascot-pupils" :transform="pupilTransform">
                  <g clip-path="url(#analytics-left-eye-clip)">
                    <ellipse cx="57" cy="78" rx="4.5" ry="6" fill="#203a31"/>
                    <circle cx="59" cy="75" r="1.8" fill="#fff9eb"/>
                  </g>
                  <g clip-path="url(#analytics-right-eye-clip)">
                    <ellipse cx="103" cy="78" rx="4.5" ry="6" fill="#203a31"/>
                    <circle cx="105" cy="75" r="1.8" fill="#fff9eb"/>
                  </g>
                </g>
              </g>
              <path d="M47 105c0-14 12-24 33-24s33 10 33 24c0 20-15 33-33 33s-33-13-33-33Z" fill="#d8bd95" stroke="#344f43" stroke-width="3"/>
              <ellipse cx="63" cy="105" rx="4" ry="3" fill="#85684d"/>
              <ellipse cx="97" cy="105" rx="4" ry="3" fill="#85684d"/>
              <path v-if="state !== 'error'" d="M70 118q10 8 20 0" fill="none" stroke="#73573f" stroke-width="2.5" stroke-linecap="round"/>
              <path v-else d="M70 125q10-8 20 0" fill="none" stroke="#73573f" stroke-width="2.5" stroke-linecap="round"/>
            </g>
          </g>
        <path d="M54 131q26 19 52 0l-8 15H62Z" fill="#245b43" stroke="#204534" stroke-width="2.5" stroke-linejoin="round"/>
        <path d="M78 133c7-11 15-16 24-14-4 10-11 16-24 16Z" fill="#9ebd7d" stroke="#245b43" stroke-width="2"/>
        <path d="M78 134c7-8 14-11 20-12" fill="none" stroke="#477651" stroke-width="1.5"/>
      </svg>
    </button>
      <v-icon v-if="state === 'growth' || reaction === 'celebrate'" class="growth-leaf" icon="mdi-leaf" size="18" />
      <span v-if="state === 'loading'" class="thought-dots"><i></i><i></i><i></i></span>
    </div>
    <div class="companion-copy">
      <p class="analytics-kicker">{{ $tx('FIELD REPORT /') }} {{ $tx(rangeLabel) }}</p>
      <h2>{{ $tx(message) }}</h2>
      <p v-if="state !== 'loading' && state !== 'error'">
        {{ formatPhpCentavos(goodsSalesCents) }} {{ $tx('completed goods sales ·') }} {{ completedOrders }} {{ $tx('eligible completed orders') }}
      </p>
      <p v-else-if="state === 'loading'">{{ $tx('Checking your Seller orders and current catalog.') }}</p>
      <p v-else>{{ $tx('Seller analytics remains private to your account.') }}</p>
    </div>
    <v-btn v-if="state === 'error'" variant="outlined" prepend-icon="mdi-refresh" @click="emit('retry')">
      {{ $tx('Retry') }}
    </v-btn>
  </section>
</template>

<style scoped>
.analytics-companion { display: flex; align-items: center; gap: 16px; min-height: 112px; margin-bottom: 16px; padding: 12px 18px; border: 1px solid rgba(var(--v-theme-on-surface), .12); border-radius: 3px; background: rgba(var(--v-theme-primary), .035); }
.mascot-art { position: relative; width: 100px; height: 92px; flex: none; }
.mascot-art-button { display: block; width: 100%; height: 100%; padding: 0; border: 0; background: transparent; color: inherit; cursor: pointer; }
.mascot-art-button:focus-visible { outline: 2px solid rgb(var(--v-theme-primary)); outline-offset: 3px; }
.analytics-mascot { display: block; width: 100%; height: 100%; overflow: visible; }
.mascot-head-breath { transform-box: fill-box; transform-origin: center; animation: carabao-breathe 3.8s ease-in-out infinite; }
.mascot-ears-sway { transform-box: view-box; transform-origin: 80px 43px; animation: ear-sway 5s ease-in-out infinite; }
.mascot-eyes { transform-box: view-box; transform-origin: 80px 78px; animation: mascot-blink 5.2s ease-in-out infinite; }
.mascot-pupils { transition: transform 100ms ease-out; }
.companion--happy .mascot-eyes, .companion--celebrate .mascot-eyes { animation-name: mascot-happy-blink; }
.companion--loading .mascot-head-breath { animation-name: carabao-wait; animation-duration: 1.1s; }
.companion--growth .mascot-head-breath { animation-name: carabao-celebrate; animation-duration: 1.8s; }
.companion--growth .mascot-ears-sway { animation-duration: 2.4s; }
.companion--empty .mascot-head-breath { transform: rotate(-2deg); }
.companion--error .analytics-mascot { filter: saturate(.55); }
.companion--curious .mascot-ears-sway, .companion--happy .mascot-ears-sway { animation: ear-perk 280ms ease-out both; }
.companion--celebrate .mascot-ears-sway { animation: ear-perk 280ms ease-out both; }
.companion--celebrate .mascot-head-breath { animation: carabao-celebrate 850ms ease-out both; }
.companion--celebrate .growth-leaf { animation-duration: 850ms; }
.thought-dots { position: absolute; top: 4px; right: 0; display: flex; gap: 3px; }
.thought-dots i { width: 5px; height: 5px; border-radius: 50%; background: rgb(var(--v-theme-primary)); animation: thought-dot 1s ease-in-out infinite; }
.thought-dots i:nth-child(2) { animation-delay: .15s; }
.thought-dots i:nth-child(3) { animation-delay: .3s; }
.growth-leaf { position: absolute; top: 0; right: 4px; color: rgb(var(--v-theme-primary)); animation: leaf-float 2s ease-in-out infinite; }
.companion-copy { min-width: 0; flex: 1; }
.analytics-kicker { margin: 0 0 3px; color: rgb(var(--v-theme-primary)); font-size: 10px; font-weight: 800; letter-spacing: .12em; }
.analytics-companion h2 { margin: 0 0 3px; font: 400 23px/1.2 Georgia, serif; }
.analytics-companion p:last-child { margin: 0; color: rgb(var(--v-theme-on-surface-variant)); font-size: 13px; }
.analytics-companion :deep(.v-btn) { flex: none; text-transform: none; letter-spacing: 0; }
@keyframes carabao-breathe { 0%,100% { transform: translateY(0) rotate(-.5deg); } 50% { transform: translateY(-1.5px) rotate(.5deg); } }
@keyframes carabao-wait { 0%,100% { transform: translateY(0) rotate(-1deg); } 50% { transform: translateY(-1.5px) rotate(1deg); } }
@keyframes carabao-celebrate { 0%,100% { transform: translateY(0) rotate(0); } 50% { transform: translateY(-2px) rotate(1deg); } }
@keyframes ear-sway { 0%,90%,100% { transform: rotate(0); } 94% { transform: rotate(-3deg); } 97% { transform: rotate(2deg); } }
@keyframes ear-perk { 0% { transform: translateY(0); } 55% { transform: translateY(-3px); } 100% { transform: translateY(-2px); } }
@keyframes mascot-blink { 0%,91%,94%,100% { transform: scaleY(1); } 92.5%,93% { transform: scaleY(.08); } }
@keyframes mascot-happy-blink { 0%,91%,94%,100% { transform: scaleY(.76); } 92.5%,93% { transform: scaleY(.05); } }
@keyframes thought-dot { 0%,80%,100% { opacity: .35; transform: translateY(0); } 40% { opacity: 1; transform: translateY(-3px); } }
@keyframes leaf-float { 0%,100% { opacity: .55; transform: translateY(2px) rotate(-12deg); } 50% { opacity: 1; transform: translateY(-3px) rotate(12deg); } }
@media (max-width: 600px) { .analytics-companion { align-items: flex-start; gap: 10px; padding: 11px; } .mascot-art { width: 62px; height: 58px; } .analytics-companion h2 { font-size: 19px; } .analytics-companion :deep(.v-btn) { align-self: center; } }
@media (prefers-reduced-motion: reduce) { .mascot-head-breath, .mascot-ears-sway, .mascot-eyes, .thought-dots i, .growth-leaf, .mascot-pupils { animation: none !important; transition: none !important; } }
</style>
