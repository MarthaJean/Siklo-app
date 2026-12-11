<script setup lang="ts">
import InnerLayoutWrapper from '@/layouts/InnerLayoutWrapper.vue'
import SettingsWidget from './components/SettingsWidget.vue'
</script>

<template>
  <inner-layout-wrapper>
    <template #content>
      <v-container class="settings-view">
        <header class="settings-page-heading">
          <p class="settings-page-kicker">{{ $tx('SIKLO / ACCOUNT') }}</p>
          <h1>{{ $tx('Account settings') }}</h1>
          <p>{{ $tx('Manage your personal information and security settings.') }}</p>
        </header>
        <SettingsWidget />
      </v-container>
    </template>
  </inner-layout-wrapper>
</template>

<style scoped>
.settings-view {
  max-width: 1240px;
  padding: 18px 24px 40px;
}

.settings-page-heading {
  margin-bottom: 28px;
}

.settings-page-kicker {
  margin: 0 0 5px;
  color: rgb(var(--v-theme-primary));
  font-size: 10px;
  font-weight: 800;
  letter-spacing: .12em;
}

.settings-page-heading h1 {
  margin: 0;
  color: rgb(var(--v-theme-on-surface));
  font-family: Georgia, serif;
  font-size: clamp(31px, 3vw, 39px);
  font-weight: 400;
  line-height: 1.12;
}

.settings-page-heading > p:last-child {
  margin: 7px 0 0;
  color: rgb(var(--v-theme-on-surface-variant));
  font-size: 13px;
  line-height: 1.5;
}

@media (max-width: 600px) {
  .settings-view {
    padding: 16px 16px 32px;
  }

  .settings-page-heading {
    margin-bottom: 24px;
  }
}
</style>
