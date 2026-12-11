<template>
  <div class="messages-workspace" :class="{ 'thread-open': store.activeConversationId !== null }">
    <aside class="inbox" :aria-label="$tx('Conversation inbox')">
      <div class="inbox-head">
        <p class="eyebrow">{{ $tx('SIKLO / INBOX') }}</p>
        <div class="inbox-title"><h1>{{ t("chat.title") }}</h1><span>{{ store.conversations.length }} {{ $tx('conversations') }}</span></div>
        <v-text-field v-model="search" class="inbox-search" :label="$tx('Search conversations')" :placeholder="$tx('Name, product, or order')" prepend-inner-icon="mdi-magnify" variant="outlined" density="compact" hide-details clearable />
        <div class="inbox-filters" :aria-label="$tx('Conversation filters')">
          <button v-for="option in filters" :key="option.value" type="button" :aria-pressed="filter === option.value" :class="{ selected: filter === option.value }" @click="filter = option.value">{{ $tx(option.label) }} <span>{{ option.value === 'unread' ? unreadThreads : store.conversations.length }}</span></button>
        </div>
      </div>
      <div class="inbox-scroll">
        <v-progress-linear v-if="initialLoading" indeterminate color="primary" :aria-label="$tx('Loading conversations')" />
        <template v-else-if="filteredConversations.length">
          <button v-for="conversation in filteredConversations" :key="conversation.id" class="inbox-row" :class="{ selected: store.activeConversationId === conversation.id }" type="button" :aria-current="store.activeConversationId === conversation.id ? 'true' : undefined" @click="select(conversation.id)">
            <span class="avatar" aria-hidden="true">{{ initials(conversation.other_participant_name) }}</span>
            <span class="row-copy">
              <span class="row-title">{{ conversation.other_participant_name || $tx('Siklo member') }}</span>
              <span class="row-context">{{ conversation.context_type === 'order' ? $tx('Order') : $tx('Product') }} · {{ conversation.context_title || (conversation.context_type === 'order' ? orderShort(conversation.order_id) : $tx('Listing unavailable')) }}</span>
              <span class="row-preview">{{ conversation.latest_message || $tx('No messages yet') }}</span>
              <span class="row-time">{{ shortTime(conversation.latest_message_at || conversation.created_at) }}</span>
            </span>
            <span v-if="conversation.unread_count > 0" class="unread-count" :aria-label="$tx('{count} unread messages', { count: conversation.unread_count })">{{ conversation.unread_count }}</span>
          </button>
        </template>
        <div v-else class="inbox-empty">
          <v-icon :icon="filter === 'unread' ? 'mdi-check-circle' : 'mdi-message-text'" size="26" aria-hidden="true" />
          <p>{{ search?.trim() ? $tx('No matching conversations.') : filter === 'unread' ? $tx('You are all caught up.') : $tx('No conversations yet.') }}</p>
          <span v-if="!search?.trim() && filter === 'all'">{{ $tx('Start a conversation from a product or order.') }}</span>
        </div>
        <div v-if="store.error" class="inline-error" role="alert">{{ $tx('Messages could not be updated.') }} <button type="button" @click="retry">{{ $tx('Try again') }}</button></div>
      </div>
    </aside>

    <section class="thread" :aria-label="$tx('Active conversation')">
      <template v-if="store.activeConversation">
        <header class="thread-head">
          <v-btn icon="mdi-arrow-left" variant="text" class="mobile-back" :aria-label="$tx('Back to conversations')" @click="closeThread" />
          <span class="avatar" aria-hidden="true">{{ initials(store.activeConversation.other_participant_name) }}</span>
          <div class="thread-person">
            <strong>{{ store.activeConversation.other_participant_name || $tx('Siklo member') }}</strong>
            <span>{{ store.activeConversation.context_type === 'order' ? $tx('Order coordination') : $tx('Product inquiry') }} · {{ store.activeConversation.context_title || (store.activeConversation.context_type === 'order' ? orderShort(store.activeConversation.order_id) : $tx('Listing unavailable')) }}</span>
          </div>
          <v-btn v-if="contextListing" variant="text" color="primary" class="context-action" @click="viewProduct">{{ $tx('View product') }}</v-btn>
          <v-btn v-else-if="contextOrder" variant="text" color="primary" class="context-action" @click="viewOrder">{{ $tx('View order') }}</v-btn>
        </header>
        <div v-if="store.activeConversation.context_type === 'listing'" class="context-strip">
          <div
            class="context-picture"
            :role="contextImageFailed || !contextListing?.image_url ? 'img' : undefined"
            :aria-label="contextImageFailed || !contextListing?.image_url ? $tx('Product image unavailable') : undefined"
          >
            <v-img v-if="contextListing?.image_url && !contextImageFailed" :src="listingImage(contextListing.image_url)" :alt="contextListing.title || $tx('Product')" cover @error="contextImageFailed = true" />
            <v-icon v-else icon="mdi-package-variant-closed" aria-hidden="true" />
          </div>
          <div class="context-copy"><span>{{ $tx('PRODUCT INQUIRY') }}</span><strong>{{ contextListing?.title || store.activeConversation.context_title || $tx('Listing no longer available') }}</strong><small v-if="contextListing?.price != null">{{ price(contextListing.price) }}{{ contextListing.measurement_unit ? ` / ${contextListing.measurement_unit}` : '' }}</small></div>
        </div>
        <div v-else class="context-strip">
          <div class="context-picture"><v-icon icon="mdi-package-variant-closed" aria-hidden="true" /></div>
          <div class="context-copy"><span>{{ $tx('ORDER COORDINATION') }}</span><strong>{{ contextOrder ? $tx('Order #{reference}', { reference: orderReference(contextOrder.id) }) : orderShort(store.activeConversation.order_id) }}</strong><small v-if="contextOrder">{{ orderStatusLabel(contextOrder.fulfillment_status) }} · {{ fulfillmentMethodLabel(contextOrder) }}</small></div>
        </div>
        <div ref="threadBody" class="message-scroll" :class="{ 'is-empty': !store.loading && !store.messages.length && !store.error }" @scroll.passive="trackScroll">
          <v-progress-linear v-if="store.loading" indeterminate color="primary" :aria-label="$tx('Loading messages')" />
          <div v-if="!store.loading && !store.messages.length && !store.error" class="thread-empty" role="status">
            <v-icon icon="mdi-message-text-outline" size="28" aria-hidden="true" />
            <strong>{{ $tx('Start the conversation') }}</strong>
            <span>{{ $tx('This thread is new. Send a message below to begin.') }}</span>
          </div>
          <template v-for="entry in decoratedMessages" :key="entry.message.id">
            <div v-if="entry.date" class="date-separator"><time :datetime="entry.message.created_at">{{ entry.date }}</time></div>
            <div class="message-line" :class="{ outgoing: entry.message.sender_id === currentUserId, grouped: !entry.showSender }">
              <span v-if="entry.showSender" class="message-sender">{{ entry.message.sender_id === currentUserId ? $tx('You') : entry.message.sender_name || store.activeConversation.other_participant_name || $tx('Siklo member') }}</span>
              <div class="message-bubble">
                <span>{{ entry.message.body }}</span>
                <UgcTranslateButton :text="entry.message.body" content-type="message" compact />
              </div>
              <time class="message-time" :datetime="entry.message.created_at">{{ messageTime(entry.message.created_at) }}</time>
            </div>
          </template>
        </div>
        <form class="composer" @submit.prevent="submit">
          <v-textarea ref="composerInput" v-model="draft" :aria-label="$tx('Message')" :placeholder="t('chat.typeMessage')" variant="outlined" density="compact" rows="1" max-rows="5" auto-grow hide-details maxlength="2000" :disabled="store.sending" @keydown.enter="onEnter" />
          <v-btn type="submit" color="primary" variant="flat" class="text-white" prepend-icon="mdi-send" :loading="store.sending" :disabled="!draft.trim() || store.sending">{{ t("chat.send") }}</v-btn>
        </form>
        <div v-if="sendFailed" class="send-error" role="alert">{{ $tx('Message not sent. Your text is still here. Try again.') }}</div>
      </template>
      <div v-else class="thread-placeholder"><v-icon icon="mdi-message-text" size="34" aria-hidden="true" /><h2>{{ t("chat.emptyTitle") }}</h2><p>{{ t("chat.emptyCopy") }}</p></div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { supabase } from "@/lib/supabase";
import { fetchOrdersByIds, fulfillmentMethodLabel, orderReference, orderStatusLabel } from "@/services/ordersService";
import type { FulfillmentOrder } from "@/services/ordersService";
import { useMessagingStore } from "@/stores/messaging";
import { useI18n } from "@/stores/locale";
import UgcTranslateButton from "@/components/common/UgcTranslateButton.vue";
import { decorateMessages, filterConversations, unreadConversationCount } from "@/components/messaging/messagingPresentation";

type ContextListing = { id: number; title: string | null; price: number | null; measurement_unit: string | null; image_url: string | null };
const route = useRoute();
const router = useRouter();
const store = useMessagingStore();
const { t } = useI18n();
const search = ref("");
const filter = ref<"all" | "unread">("all");
const filters = [{ value: "all", label: "All" }, { value: "unread", label: "Unread" }] as const;
const draft = ref("");
const sendFailed = ref(false);
const threadBody = ref<HTMLElement | null>(null);
const composerInput = ref<{ focus: () => void } | null>(null);
const currentUserId = ref<string | null>(null);
const contextListing = ref<ContextListing | null>(null);
const contextOrder = ref<FulfillmentOrder | null>(null);
const contextImageFailed = ref(false);
const initialLoading = ref(true);
let contextToken = 0;
let stickToBottom = true;

const unreadThreads = computed(() => unreadConversationCount(store.conversations));
const filteredConversations = computed(() => filterConversations(store.conversations, filter.value, search.value || ""));
const decoratedMessages = computed(() => decorateMessages(store.messages).map((entry) => ({
  ...entry,
  date: entry.dateBreak ? new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(new Date(entry.message.created_at)) : null,
})));
const initials = (name: string | null) => (name?.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("") || "S").toUpperCase();
const orderShort = (id: string | null) => id ? `Order #${orderReference(id)}` : "Order";
const shortTime = (value: string | null) => value ? new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(value)) : "";
const messageTime = (value: string) => new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(new Date(value));
const price = (value: number) => new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" }).format(value);
const listingImage = (url: string) => url.startsWith("http") || url.startsWith("/assets/") ? url : `${import.meta.env.VITE_SUPABASE_IMAGE_URL || ""}listings/${url.replace(/^\/+/, "")}`;
const scrollToLatest = async () => { await nextTick(); if (threadBody.value) threadBody.value.scrollTop = threadBody.value.scrollHeight; };
const trackScroll = () => { const body = threadBody.value; if (body) stickToBottom = body.scrollHeight - body.scrollTop - body.clientHeight < 100; };
const select = async (id: number) => { if (id === store.activeConversationId) return; stickToBottom = true; sendFailed.value = false; await store.selectConversation(id); await scrollToLatest(); composerInput.value?.focus(); };
const closeThread = () => { void store.selectConversation(null); };
const retry = () => { void store.loadConversations(); if (store.activeConversationId) void store.selectConversation(store.activeConversationId); };
const onEnter = (event: KeyboardEvent) => {
  if (event.shiftKey || event.isComposing || event.keyCode === 229) return;
  event.preventDefault();
  void submit();
};
const submit = async () => {
  const text = draft.value.trim();
  if (!text || store.sending) return;
  sendFailed.value = false;
  stickToBottom = true;
  const sent = await store.send(text);
  if (sent) { draft.value = ""; await scrollToLatest(); composerInput.value?.focus(); }
  else sendFailed.value = true;
};
const viewProduct = () => { if (contextListing.value) void router.push({ path: "/search", query: { listing: String(contextListing.value.id) } }); };
const viewOrder = () => {
  if (!contextOrder.value) return;
  const isBuyer = contextOrder.value.buyer_id === currentUserId.value;
  void router.push(isBuyer ? { path: "/orders", query: { order: contextOrder.value.id } } : { path: "/mylistings", query: { section: "transactions" } });
};
watch(() => store.messages.length, () => { if (stickToBottom) void scrollToLatest(); });
watch(() => store.activeConversation, async (conversation) => {
  const token = ++contextToken;
  contextListing.value = null; contextOrder.value = null;
  contextImageFailed.value = false;
  if (!conversation) return;
  if (conversation.context_type === "listing" && conversation.listing_id) {
    const { data } = await supabase.from("listings").select("id,title,price,measurement_unit,image_url").eq("id", conversation.listing_id).maybeSingle();
    if (token === contextToken) contextListing.value = data as ContextListing | null;
  } else if (conversation.context_type === "order" && conversation.order_id && currentUserId.value) {
    try {
      const orders = await fetchOrdersByIds([conversation.order_id]);
      if (token === contextToken) contextOrder.value = orders.find((order) => order.buyer_id === currentUserId.value || order.seller_id === currentUserId.value) ?? null;
    } catch { /* Conversation history remains accessible without order details. */ }
  }
});
const queryValue = (key: string) => typeof route.query[key] === "string" ? route.query[key] as string : null;
const databaseId = (value: string | null) => {
  const match = value?.match(/^(?:listing-)?(\d+)$/);
  const id = match ? Number(match[1]) : 0;
  return Number.isSafeInteger(id) && id > 0 ? id : null;
};
const openFromRoute = async () => {
  const conversation = databaseId(queryValue("conversation"));
  const listing = databaseId(queryValue("listing")) ?? databaseId(queryValue("item"));
  const order = queryValue("order");
  if (conversation) await select(conversation);
  else if (listing) { stickToBottom = true; await store.startConversation(listing, null); await scrollToLatest(); }
  else if (order) { stickToBottom = true; await store.startConversation(null, order); await scrollToLatest(); }
  else if (queryValue("item")) store.error = "This recommendation is not linked to a marketplace listing.";
};
onMounted(async () => {
  try {
    await store.initialize();
    const { data } = await supabase.auth.getUser();
    currentUserId.value = data.user?.id ?? null;
    await openFromRoute();
  } catch {
    store.error = "Messaging is temporarily unavailable.";
  } finally {
    initialLoading.value = false;
  }
});
watch(() => ({ ...route.query }), () => { void openFromRoute(); });
onUnmounted(() => { contextToken++; store.dispose(); });
</script>

<style scoped>
.messages-workspace { display: grid; grid-template-columns: minmax(300px, 324px) minmax(0, 1fr); flex: 1 1 auto; min-width: 0; min-height: 0; overflow: hidden; border: 1px solid rgba(var(--v-theme-on-surface), .14); background: rgb(var(--v-theme-surface)); color: rgb(var(--v-theme-on-surface)); }
.inbox, .thread { display: flex; flex-direction: column; min-width: 0; min-height: 0; overflow: hidden; }
.inbox { border-right: 1px solid rgba(var(--v-theme-on-surface), .13); }
.inbox-head { flex: none; padding: 20px 17px 9px; }
.eyebrow, .context-copy > span { display: block; margin: 0 0 5px; color: rgb(var(--v-theme-primary)); font-size: 10px; font-weight: 800; letter-spacing: .12em; }
.inbox-title { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
.inbox-title h1 { margin: 0 0 15px; font: 400 29px/1.1 Georgia, serif; }
.inbox-title span { color: rgb(var(--v-theme-on-surface-variant)); font-size: 11px; white-space: nowrap; }
.inbox-search :deep(.v-field) { border-radius: 3px; }
.inbox-search :deep(.v-field__prepend-inner .v-icon) { color: rgb(var(--v-theme-on-surface-variant)); }
.inbox-filters { display: flex; gap: 5px; padding-top: 12px; }
.inbox-filters button { min-height: 44px; padding: 6px 12px; border-bottom: 2px solid transparent; color: rgb(var(--v-theme-on-surface-variant)); font-size: 13px; font-weight: 600; }
.inbox-filters button.selected { border-color: rgb(var(--v-theme-primary)); color: rgb(var(--v-theme-primary)); }
.inbox-filters span { margin-left: 4px; font-size: 11px; }
.inbox-scroll, .message-scroll { flex: 1 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain; }
.inbox-scroll { border-top: 1px solid rgba(var(--v-theme-on-surface), .12); }
.inbox-row { display: flex; align-items: flex-start; gap: 10px; width: 100%; min-height: 80px; padding: 9px 13px; border-bottom: 1px solid rgba(var(--v-theme-on-surface), .09); background: transparent; color: rgb(var(--v-theme-on-surface)); text-align: left; }
.inbox-row:hover, .inbox-row.selected { background: rgba(var(--v-theme-primary), .08); }
.inbox-row.selected { box-shadow: inset 3px 0 rgb(var(--v-theme-primary)); }
.avatar { display: grid; flex: none; place-items: center; width: 40px; height: 40px; border-radius: 50%; background: rgba(var(--v-theme-primary), .13); color: rgb(var(--v-theme-primary)); font-size: 13px; font-weight: 800; }
.row-copy { display: flex; flex: 1; flex-direction: column; gap: 2px; min-width: 0; }
.row-title, .row-context, .row-preview { overflow: hidden; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow-wrap: anywhere; }
.row-title { font-size: 14px; font-weight: 700; line-height: 1.35; }
.row-context { color: rgb(var(--v-theme-primary)); font-size: 12px; line-height: 1.4; }
.row-preview { color: rgb(var(--v-theme-on-surface-variant)); font-size: 12px; line-height: 1.4; }
.row-time { margin-top: 4px; color: rgb(var(--v-theme-on-surface-variant)); font-size: 10px; }
.unread-count { flex: none; min-width: 21px; padding: 2px 5px; border-radius: 10px; background: rgb(var(--v-theme-primary)); color: rgb(var(--v-theme-on-primary)); font-size: 11px; text-align: center; }
.inbox-empty, .thread-empty, .thread-placeholder { padding: 28px 18px; color: rgb(var(--v-theme-on-surface-variant)); font-size: 13px; text-align: center; }
.message-scroll.is-empty { display: flex; flex-direction: column; justify-content: center; }
.thread-empty { display: flex; flex-direction: column; align-items: center; gap: 8px; margin: auto; }
.thread-empty strong { color: rgb(var(--v-theme-on-surface)); font-size: 14px; }
.thread-empty span { max-width: 34ch; }
.inbox-empty p { margin: 8px 0 3px; color: rgb(var(--v-theme-on-surface)); font-weight: 700; }
.inline-error { padding: 12px 16px; color: rgb(var(--v-theme-error)); font-size: 12px; }
.inline-error button { font-weight: 700; text-decoration: underline; }
.thread-head { display: flex; flex: none; align-items: center; gap: 12px; min-height: 70px; padding: 12px 20px; border-bottom: 1px solid rgba(var(--v-theme-on-surface), .13); }
.thread-person { display: flex; flex: 1; flex-direction: column; min-width: 0; }
.thread-person strong, .thread-person span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.thread-person strong { font-size: 15px; }
.thread-person span { color: rgb(var(--v-theme-on-surface-variant)); font-size: 12px; }
.context-action { flex: none; min-height: 44px; }
.context-strip { display: flex; flex: none; align-items: center; gap: 11px; min-height: 76px; padding: 10px 20px; border-bottom: 1px solid rgba(var(--v-theme-on-surface), .13); background: rgba(var(--v-theme-primary), .035); }
.context-picture { display: grid; flex: none; place-items: center; width: 48px; height: 48px; background: rgb(var(--v-theme-surface-variant)); color: rgb(var(--v-theme-on-surface-variant)); }
.context-picture .v-img { width: 100%; height: 100%; }
.context-copy { display: flex; flex-direction: column; min-width: 0; }
.context-copy > span { margin-bottom: 2px; }
.context-copy strong { overflow: hidden; font-size: 13px; text-overflow: ellipsis; white-space: nowrap; }
.context-copy small { color: rgb(var(--v-theme-on-surface-variant)); font-size: 12px; }
.message-scroll { padding: 18px clamp(14px, 3vw, 38px); background: rgb(var(--v-theme-background)); }
.date-separator { margin: 8px 0 20px; color: rgb(var(--v-theme-on-surface-variant)); font-size: 11px; text-align: center; }
.date-separator time { padding: 6px 11px; background: rgb(var(--v-theme-surface)); }
.message-line { display: flex; flex-direction: column; align-items: flex-start; max-width: 75%; margin: 0 0 13px; }
.message-line.grouped { margin-top: -9px; }
.message-line.outgoing { align-items: flex-end; margin-left: auto; }
.message-sender { padding: 0 4px 4px; color: rgb(var(--v-theme-on-surface-variant)); font-size: 11px; }
.message-bubble { max-width: 100%; padding: 9px 12px; border: 1px solid rgba(var(--v-theme-on-surface), .1); border-radius: 3px 12px 12px 12px; background: rgb(var(--v-theme-surface)); color: rgb(var(--v-theme-on-surface)); font-size: 14px; line-height: 1.5; white-space: pre-wrap; overflow-wrap: anywhere; }
.outgoing .message-bubble { border-color: transparent; border-radius: 12px 3px 12px 12px; background: rgb(var(--v-theme-primary)); color: rgb(var(--v-theme-on-primary)); }
.message-time { padding: 3px 4px 0; color: rgb(var(--v-theme-on-surface-variant)); font-size: 10px; }
.composer { display: flex; flex: none; align-items: flex-end; gap: 10px; padding: 12px 18px; border-top: 1px solid rgba(var(--v-theme-on-surface), .13); background: rgb(var(--v-theme-surface)); }
.composer .v-textarea { min-width: 0; }
.composer :deep(.v-field) { border-radius: 3px; }
.composer .v-btn { min-height: 44px; }
.send-error { padding: 0 18px 8px; color: rgb(var(--v-theme-error)); font-size: 12px; }
.thread-placeholder { display: flex; flex: 1; flex-direction: column; align-items: center; justify-content: center; }
.thread-placeholder h2 { margin: 12px 0 4px; color: rgb(var(--v-theme-on-surface)); font: 400 26px Georgia, serif; }
.thread-placeholder p { margin: 0; }
.mobile-back { display: none; }
button:focus-visible, .inbox-search :deep(.v-field:focus-within), .composer :deep(.v-field:focus-within) { outline: 2px solid rgb(var(--v-theme-primary)); outline-offset: -2px; }
:global(.v-theme--dark .messages-workspace .inbox-search .v-field__prepend-inner .v-icon),
:global(.v-theme--dark .messages-workspace .inbox-search input) { color: #B9C9BC !important; caret-color: #9CC7A6; }
:global(.v-theme--dark .messages-workspace .inbox-search .v-field--focused .v-field__outline) { color: #9CC7A6 !important; }
:global(.v-theme--dark .messages-workspace .composer .v-btn) {
  background-color: #9CC7A6 !important;
  color: #18231D !important;
}
:global(.v-theme--dark .messages-workspace .composer .v-btn:hover) { background-color: #B9D8BF !important; }
:global(.v-theme--dark .messages-workspace .composer .v-btn:focus-visible) { outline: 2px solid #F2F6F0; outline-offset: 2px; }
@media (max-width: 959px) {
  .messages-workspace { display: block; border: 0; }
  .inbox, .thread { width: 100%; height: 100%; }
  .thread { display: none; }
  .thread-open .inbox { display: none; }
  .thread-open .thread { display: flex; }
  .mobile-back { display: inline-flex; flex: none; }
  .thread-head { gap: 8px; padding: 8px 12px; }
  .context-strip { padding-inline: 15px; }
  .context-action { padding-inline: 5px; font-size: 12px; }
  .composer { padding: 9px 10px max(9px, env(safe-area-inset-bottom)); }
  .message-line { max-width: 86%; }
}
@media (prefers-reduced-motion: reduce) { *, *::before, *::after { scroll-behavior: auto !important; transition-duration: 0ms !important; } }
</style>
