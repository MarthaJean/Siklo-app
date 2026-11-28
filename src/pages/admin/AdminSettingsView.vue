<script setup lang="ts">
import InnerLayoutWrapper from '@/layouts/InnerLayoutWrapper.vue'
import SettingsWidget from '@/pages/account/components/SettingsWidget.vue'
import './adminWorkspace.css'
</script>

<template>
  <InnerLayoutWrapper>
    <template #content>
      <main class="admin-page admin-settings-page">
        <header class="admin-heading">
          <p class="admin-eyebrow">SIKLO / ADMINISTRATION</p>
          <h1>Account settings</h1>
          <p>Manage your profile and security.</p>
        </header>
        <SettingsWidget seller-presentation />
      </main>
    </template>
  </InnerLayoutWrapper>
</template>
