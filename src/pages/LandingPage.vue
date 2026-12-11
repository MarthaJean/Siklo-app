<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useTheme } from "@/composables/useTheme";
import { useI18n } from "@/stores/locale";
import LanguageSelector from "@/components/common/LanguageSelector.vue";
import OuterFooter2 from "@/components/common/outerFooters/OuterFooter2.vue";
import "@/styles/public-botanical.css";

const { setTheme, getCurrentTheme } = useTheme();
const { t } = useI18n();
const isDarkMode = computed(() => getCurrentTheme() === "dark");
const menuOpen = ref(false);
const menuButton = ref<HTMLButtonElement>();
const links = computed(() => [
  { id: "features", label: t("landing.features") },
  { id: "impact", label: t("landing.impact") },
  { id: "how-it-works", label: t("landing.howItWorks") },
]);
const features = [
  { icon: "mdi-map-marker-radius", title: "Geolocation Discovery", description: "Find buyers and sellers close to your farm or facility." },
  { icon: "mdi-handshake", title: "Smart Matching", description: "Find trading partners by material, quantity, and distance." },
  { icon: "mdi-clipboard-list", title: "Biomass Listings", description: "List rice husks, coconut shells, bagasse, and other reusable materials." },
  { icon: "mdi-map-legend", title: "Interactive Map", description: "See where supplies are available and plan your collection route." },
  { icon: "mdi-shield-check", title: "Ratings & Trust", description: "Rate your trading partners after a transaction." },
  { icon: "mdi-receipt-text", title: "Transaction Logs", description: "Keep a record of the materials you buy and sell." },
];
const steps = computed(() => [
  { icon: "mdi-account-plus", title: t("landing.step1Title"), description: t("landing.step1Desc") },
  { icon: "mdi-text-box-search", title: t("landing.step2Title"), description: t("landing.step2Desc") },
  { icon: "mdi-handshake", title: t("landing.step3Title"), description: t("landing.step3Desc") },
]);
function toggleTheme() {
  const next = isDarkMode.value ? "light" : "dark";
  setTheme(next);
  localStorage.setItem("siklo-theme", next);
}
function dismissMenu() {
  if (menuOpen.value) {
    menuOpen.value = false;
    menuButton.value?.focus();
  }
}
onMounted(() => {
  const saved = localStorage.getItem("siklo-theme");
  setTheme(saved === "dark" ? "dark" : "light");
});
</script>

<template>
  <div class="siklo-landing public-botanical" :class="{ 'dark-mode': isDarkMode }">
    <a class="skip-link" href="#main-content">{{ $tx('Skip to content') }}</a>
    <header class="site-header" @keydown.esc="dismissMenu">
      <nav class="frame navbar" :aria-label="$tx('Main navigation')">
        <a href="#hero" class="brand" :aria-label="$tx('Siklo home')" @click="menuOpen = false">
          <img src="/assets/siklo-wordmark.png" alt="" width="84" height="38" />
        </a>
        <div id="landing-menu" class="nav-links" :class="{ open: menuOpen }">
          <a v-for="link in links" :key="link.id" :href="'#' + link.id" @click="menuOpen = false">{{ $tx(link.label) }}</a>
        </div>
        <div class="nav-actions">
          <LanguageSelector variant="pill" />
          <button type="button" class="icon-button" :aria-label="isDarkMode ? t('nav.lightMode') : t('nav.darkMode')" @click="toggleTheme">
            <v-icon size="22" aria-hidden="true">{{ isDarkMode ? "mdi-weather-sunny" : "mdi-moon-waning-crescent" }}</v-icon>
          </button>
          <RouterLink class="action" to="/auth">{{ t("landing.getStarted") }}</RouterLink>
          <button ref="menuButton" type="button" class="icon-button menu-toggle" aria-controls="landing-menu" :aria-expanded="menuOpen" :aria-label="menuOpen ? $tx('Close menu') : $tx('Open menu')" @click="menuOpen = !menuOpen">
            <v-icon size="22" aria-hidden="true">{{ menuOpen ? "mdi-close" : "mdi-menu" }}</v-icon>
          </button>
        </div>
      </nav>
    </header>

    <main id="main-content">
      <section id="hero" class="hero frame">
        <div class="hero-copy">
          <p class="category">{{ t("landing.heroKicker") }}</p>
          <h1>{{ t("landing.heroTitle") }}</h1>
          <p class="lead">{{ t("landing.heroSubtitle") }}</p>
          <div class="hero-actions">
            <RouterLink class="action" to="/auth">{{ t("landing.getStarted") }} <v-icon size="20" aria-hidden="true">mdi-arrow-right</v-icon></RouterLink>
            <a class="text-link" href="#features">{{ t("landing.features") }}</a>
          </div>
        </div>
        <figure class="field-photo">
          <img src="/assets/rice-harvest.webp" width="1024" height="576" :alt="$tx('Aerial view of a combine harvesting rice beside rows of cut stalks')" fetchpriority="high" />
          <figcaption><v-icon size="26" aria-hidden="true">mdi-barley</v-icon><span><strong>{{ $tx('After the rice harvest') }}</strong>{{ $tx('Husks from milling can find a second use as biomass.') }}</span></figcaption>
        </figure>
      </section>

      <section id="features" class="band">
        <div class="frame editorial">
          <div class="introduction"><p class="category">{{ $tx('Marketplace features') }}</p><h2>{{ $tx('From the field to a buyer.') }}</h2></div>
          <div class="feature-list">
            <article v-for="feature in features" :key="feature.title">
              <v-icon size="30" aria-hidden="true">{{ feature.icon }}</v-icon>
              <div><h3>{{ $tx(feature.title) }}</h3><p>{{ $tx(feature.description) }}</p></div>
            </article>
          </div>
        </div>
      </section>
      <section id="impact" class="frame section">
        <p class="category">{{ $tx('Impact') }}</p>
        <h2>{{ $tx('A second use for agricultural waste.') }}</h2>
        <div class="facts">
          <div><strong>{{ $tx('16+ million tons') }}</strong><p>{{ $tx('Philippine agricultural waste each year') }}</p></div>
          <div><strong>60%</strong><p>{{ $tx('Biomass burned without a platform like Siklo') }}</p></div>
          <div><strong>{{ $tx('Potential income') }}</strong><p>{{ $tx('Selling byproducts gives farmers another option after harvest.') }}</p></div>
        </div>
      </section>
      <section id="how-it-works" class="band">
        <div class="frame section">
          <p class="category">{{ $tx('How it works') }}</p><h2>{{ $tx('Three steps to your first deal.') }}</h2>
          <ol class="steps">
            <li v-for="(step, index) in steps" :key="step.title">
              <v-icon size="30" aria-hidden="true">{{ step.icon }}</v-icon>
              <h3>{{ index + 1 }}. {{ $tx(step.title) }}</h3><p>{{ $tx(step.description) }}</p>
            </li>
          </ol>
        </div>
      </section>
      <section class="frame audience" :aria-label="$tx('Who uses Siklo')">
        <article><h2>{{ $tx('For sellers') }}</h2><p>{{ $tx('Farmers, millers, and cooperatives can list reusable byproducts and connect with local buyers.') }}</p></article>
        <article><h2>{{ $tx('For buyers') }}</h2><p>{{ $tx('Find suppliers on the map and source materials for feed, fertilizer, or bioenergy.') }}</p></article>
      </section>
    </main>
    <OuterFooter2 :is-dark-mode="isDarkMode" />
  </div>
</template>

<style scoped src="./css/landingPage.css"></style>
