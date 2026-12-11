<script setup lang="ts">
import { useI18n, type AppLocale } from "@/stores/locale";

withDefaults(
  defineProps<{
    variant?: "pill" | "sidebar" | "inline";
  }>(),
  { variant: "pill" },
);

const { locale, supportedLocales, setLocale, t } = useI18n();

const selectLocale = (code: AppLocale) => {
  setLocale(code);
};
</script>

<template>
  <div
    class="lang-switcher"
    :class="`lang-switcher--${variant}`"
    role="group"
    :aria-label="t('lang.selectAria')"
  >
    <span v-if="variant === 'sidebar'" class="lang-sidebar-label">
      <v-icon icon="mdi-translate" size="16" aria-hidden="true" />
      <span>{{ t("lang.label") }}</span>
    </span>
    <div class="lang-options">
      <button
        v-for="opt in supportedLocales"
        :key="opt.code"
        type="button"
        class="lang-btn"
        :class="{ 'lang-btn--active': locale === opt.code }"
        :aria-pressed="locale === opt.code"
        :data-locale="opt.code"
        @click="selectLocale(opt.code)"
      >
        <span class="lang-label-full">{{ opt.label }}</span>
        <span class="lang-label-short">{{ opt.shortLabel }}</span>
      </button>
    </div>
  </div>
</template>

<style scoped>
.lang-switcher {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.lang-switcher--sidebar {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 6px;
  width: 100%;
  padding: 6px 10px 4px;
}

.lang-sidebar-label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.04em;
  color: rgb(var(--v-theme-on-surface-variant));
}

.lang-options {
  display: inline-flex;
  flex-wrap: nowrap;
  align-items: center;
  padding: 2px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.16);
  border-radius: 4px;
  background: rgba(var(--v-theme-surface-variant), 0.4);
}

.lang-switcher--sidebar .lang-options {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  width: 100%;
}

.lang-btn {
  padding: 4px 9px;
  border: 0;
  border-radius: 3px;
  background: transparent;
  color: rgb(var(--v-theme-on-surface-variant));
  font-size: 12px;
  font-weight: 600;
  line-height: 1.25;
  cursor: pointer;
  white-space: nowrap;
  transition: background-color 0.15s ease, color 0.15s ease;
}

.lang-switcher--sidebar .lang-btn {
  padding: 5px 4px;
  font-size: 11.5px;
  text-align: center;
}

.lang-btn:hover {
  color: rgb(var(--v-theme-on-surface));
}

.lang-btn--active {
  background: rgb(var(--v-theme-primary));
  color: #ffffff;
}

.lang-btn--active:hover {
  color: #ffffff;
}

.lang-btn:focus-visible {
  outline: 2px solid rgb(var(--v-theme-primary));
  outline-offset: 1px;
}

.lang-label-short {
  display: none;
}

@media (max-width: 560px) {
  .lang-switcher--pill .lang-label-full {
    display: none;
  }

  .lang-switcher--pill .lang-label-short {
    display: inline;
  }

  .lang-switcher--pill .lang-btn {
    padding: 4px 6px;
    font-size: 11px;
  }
}
</style>
