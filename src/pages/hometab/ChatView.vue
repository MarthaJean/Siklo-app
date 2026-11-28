<template>
  <InnerLayoutWrapper>
    <template #content>
      <main class="chat-page"><MessagesPanel /></main>
    </template>
  </InnerLayoutWrapper>
</template>

<script setup lang="ts">
import InnerLayoutWrapper from "@/layouts/InnerLayoutWrapper.vue";
import MessagesPanel from "@/components/messaging/MessagesPanel.vue";
</script>

<style scoped>
.chat-page { display: flex; min-width: 0; height: 100dvh; overflow: hidden; padding: 18px clamp(12px, 2vw, 28px); }
@media (max-width: 959px) { .chat-page { height: calc(100dvh - 56px); padding: 0; } }
</style>
