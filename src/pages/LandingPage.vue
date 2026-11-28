<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useTheme } from "@/composables/useTheme";
import OuterFooter2 from "@/components/common/outerFooters/OuterFooter2.vue";
import "@/styles/public-botanical.css";

const { setTheme, getCurrentTheme } = useTheme();
const isDarkMode = computed(() => getCurrentTheme() === "dark");
const menuOpen = ref(false);
const menuButton = ref<HTMLButtonElement>();
const links = [
  { id: "features", label: "Features" },
  { id: "impact", label: "Impact" },
  { id: "how-it-works", label: "How it works" },
];
const features = [
  { icon: "mdi-map-marker-radius", title: "Geolocation Discovery", description: "Find buyers and sellers close to your farm or facility." },
  { icon: "mdi-handshake", title: "Smart Matching", description: "Find trading partners by material, quantity, and distance." },
  { icon: "mdi-clipboard-list", title: "Biomass Listings", description: "List rice husks, coconut shells, bagasse, and other reusable materials." },
  { icon: "mdi-map-legend", title: "Interactive Map", description: "See where supplies are available and plan your collection route." },
  { icon: "mdi-shield-check", title: "Ratings & Trust", description: "Rate your trading partners after a transaction." },
  { icon: "mdi-receipt-text", title: "Transaction Logs", description: "Keep a record of the materials you buy and sell." },
];
const steps = [
  { icon: "mdi-account-plus", title: "Create an account", description: "Register as a seller or buyer." },
  { icon: "mdi-text-box-search", title: "List or search", description: "Post your biomass or browse materials available nearby." },
  { icon: "mdi-handshake", title: "Make a deal", description: "Agree on the terms, complete the transaction, and rate your partner." },
];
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
    <a class="skip-link" href="#main-content">Skip to content</a>
    <header class="site-header" @keydown.esc="dismissMenu">
      <nav class="frame navbar" aria-label="Main navigation">
        <a href="#hero" class="brand" aria-label="Siklo home" @click="menuOpen = false">
          <img src="/assets/siklo-wordmark.png" alt="" width="84" height="38" />
        </a>
        <div id="landing-menu" class="nav-links" :class="{ open: menuOpen }">
          <a v-for="link in links" :key="link.id" :href="'#' + link.id" @click="menuOpen = false">{{ link.label }}</a>
        </div>
        <div class="nav-actions">
          <button type="button" class="icon-button" :aria-label="isDarkMode ? 'Use light theme' : 'Use dark theme'" @click="toggleTheme">
            <v-icon size="22" aria-hidden="true">{{ isDarkMode ? "mdi-weather-sunny" : "mdi-moon-waning-crescent" }}</v-icon>
          </button>
          <RouterLink class="action" to="/auth">Get started</RouterLink>
          <button ref="menuButton" type="button" class="icon-button menu-toggle" aria-controls="landing-menu" :aria-expanded="menuOpen" :aria-label="menuOpen ? 'Close menu' : 'Open menu'" @click="menuOpen = !menuOpen">
            <v-icon size="22" aria-hidden="true">{{ menuOpen ? "mdi-close" : "mdi-menu" }}</v-icon>
          </button>
        </div>
      </nav>
    </header>

    <main id="main-content">
      <section id="hero" class="hero frame">
        <div class="hero-copy">
          <p class="category">Agricultural biowaste marketplace</p>
          <h1>Turn waste<br />into <em>worth.</em></h1>
          <p class="lead">Your farm waste has value. Sell it, don’t burn it.</p>
          <p>Connect with nearby buyers who can put your rice husks, coconut shells, and other byproducts to work.</p>
          <div class="hero-actions">
            <RouterLink class="action" to="/auth">Join Siklo <v-icon size="20" aria-hidden="true">mdi-arrow-right</v-icon></RouterLink>
            <a class="text-link" href="#features">Explore features</a>
          </div>
        </div>
        <figure class="field-photo">
          <img src="/assets/rice-harvest.webp" width="1024" height="576" alt="Aerial view of a combine harvesting rice beside rows of cut stalks" fetchpriority="high" />
          <figcaption><v-icon size="26" aria-hidden="true">mdi-barley</v-icon><span><strong>After the rice harvest</strong>Husks from milling can find a second use as biomass.</span></figcaption>
        </figure>
      </section>

      <section id="features" class="band">
        <div class="frame editorial">
          <div class="introduction"><p class="category">Marketplace features</p><h2>From the field to a buyer.</h2></div>
          <div class="feature-list">
            <article v-for="feature in features" :key="feature.title">
              <v-icon size="30" aria-hidden="true">{{ feature.icon }}</v-icon>
              <div><h3>{{ feature.title }}</h3><p>{{ feature.description }}</p></div>
            </article>
          </div>
        </div>
      </section>
      <section id="impact" class="frame section">
        <p class="category">Impact</p>
        <h2>A second use for agricultural waste.</h2>
        <div class="facts">
          <div><strong>16+ million tons</strong><p>Philippine agricultural waste each year</p></div>
          <div><strong>60%</strong><p>Biomass burned without a platform like Siklo</p></div>
          <div><strong>Potential income</strong><p>Selling byproducts gives farmers another option after harvest.</p></div>
        </div>
      </section>
      <section id="how-it-works" class="band">
        <div class="frame section">
          <p class="category">How it works</p><h2>Three steps to your first deal.</h2>
          <ol class="steps">
            <li v-for="(step, index) in steps" :key="step.title">
              <v-icon size="30" aria-hidden="true">{{ step.icon }}</v-icon>
              <h3>{{ index + 1 }}. {{ step.title }}</h3><p>{{ step.description }}</p>
            </li>
          </ol>
        </div>
      </section>
      <section class="frame audience" aria-label="Who uses Siklo">
        <article><h2>For sellers</h2><p>Farmers, millers, and cooperatives can list reusable byproducts and connect with local buyers.</p></article>
        <article><h2>For buyers</h2><p>Find suppliers on the map and source materials for feed, fertilizer, or bioenergy.</p></article>
      </section>
    </main>
    <OuterFooter2 :is-dark-mode="isDarkMode" />
  </div>
</template>

<style scoped src="./css/landingPage.css"></style>
