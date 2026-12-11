<script lang="ts" setup>
import { useRouter } from "vue-router";
interface Props {
  isDarkMode?: boolean;
}

const props = defineProps<Props>();
const router = useRouter();

const scrollTo = (id: string) => {
  const el = document.getElementById(id);
  if (el) {
    el.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  }
};
</script>

<template>
  <footer class="footer">
    <div class="cta-banner" :class="{ 'cta-banner-dark': props.isDarkMode }">
      <h2>{{ $tx('Ready to turn waste into income?') }}</h2>
      <button class="btn btn-primary" @click="router.push('/auth')">
        {{ $tx('Start Selling on Siklo →') }}
      </button>
    </div>
    <div class="footer-content">
      <div class="footer-logo">
        <img
          src="/assets/siklo-wordmark.png"
          :alt="$tx('Siklo Logo')"
          width="91"
          height="40"
          class="footer-logo-img"
          :style="{
            filter: props.isDarkMode ? 'brightness(0) invert(1)' : 'none',
          }"
        />
      </div>
      <p class="footer-tagline">
        {{ $tx('Academic Excellence — Caraga State University') }}
      </p>
      <div class="footer-links">
        <a href="#features" @click.prevent="scrollTo('features')">{{ $tx('Features') }}</a>
        <a href="#impact" @click.prevent="scrollTo('impact')">{{ $tx('Impact') }}</a>
        <a href="#how-it-works" @click.prevent="scrollTo('how-it-works')">
          {{ $tx('How It Works') }}
        </a>
      </div>
      <p class="copyright">
        &copy; {{ new Date().getFullYear() }} {{ $tx('Siklo Team. All rights reserved.') }}
      </p>
    </div>
  </footer>
</template>

<style scoped>
.footer {
  text-align: center;
  padding: 0;
}

.cta-banner {
  background: #d9e8d5;
  padding: 80px 5%;
  color: #11291f;
}

.cta-banner-dark {
  color: #141e17;
}

.cta-banner h2 {
  font-family: var(--font-serif);
  font-size: clamp(36px, 5vw, 62px);
  font-weight: 500;
  letter-spacing: -0.05em;
  line-height: 1.1;
  margin: 0 auto 28px;
  max-width: 760px;
}

.btn {
  font-family: var(--font-sans);
  font-weight: 600;
  padding: 14px 32px;
  border-radius: 4px;
  cursor: pointer;
  border: none;
  transition: background-color 0.2s, box-shadow 0.2s;
  font-size: 16px;
}

.btn-primary {
  background: #11291f;
  color: white;
}

.btn-primary:hover {
  background: #2d5035;
  box-shadow: 0 8px 20px rgba(91, 159, 104, 0.4);
}

.footer-content {
  background: #f6f7f0;
  padding: 54px 5% 30px;
  border-top: 1px solid #d4e0d1;
}

.footer-logo {
  display: flex;
  justify-content: center;
  margin-bottom: 10px;
}

.footer-logo-img {
  height: 64px;
  width: auto;
  object-fit: contain;
}

.footer-tagline {
  color: var(--text-body);
  margin: 10px 0 30px;
}

.footer-links {
  display: flex;
  justify-content: center;
  gap: 20px;
  margin-bottom: 40px;
  flex-wrap: wrap;
}

.footer-links a {
  color: #263f2d;
  text-decoration: none;
  font-weight: 500;
}

.copyright {
  color: #536657;
  opacity: 0.7;
  font-size: 14px;
}
.footer-links a:focus-visible,
.btn:focus-visible {
  outline: 3px solid #b98c48;
  outline-offset: 4px;
}
.footer-links a:hover { text-decoration: underline; }
.footer .cta-banner-dark { background: #294433; color: #edf3e9; }
.footer .cta-banner-dark .btn-primary { background: #8bc9a1; color: #11291f; }
.dark-mode .footer-content { background: #17251b; border-color: #3e5844; }
.dark-mode .footer-links a, .dark-mode .copyright, .dark-mode .footer-tagline { color: #d3e3d2; }
</style>
