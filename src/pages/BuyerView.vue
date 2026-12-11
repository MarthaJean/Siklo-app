<script setup lang="ts">
import InnerLayoutWrapper from "@/layouts/InnerLayoutWrapper.vue";
import ListingsView from "@/pages/hometab/ListingsView.vue";
import AgriculturalInspiration from "@/pages/hometab/components/AgriculturalInspiration.vue";
import { useI18n } from "@/stores/locale";

const { t } = useI18n();
</script>

<template>
  <InnerLayoutWrapper>
    <template #content>
      <main class="marketplace-home">
        <div class="marketplace-container">
          <section class="discovery-hero" aria-labelledby="discovery-title">
            <div class="hero-copy">
              <p class="hero-kicker">SIKLO <span aria-hidden="true">/</span> {{ t("marketplace.kicker") }}</p>
              <h1 id="discovery-title">{{ t("marketplace.heroTitle") }}</h1>
              <p class="hero-description">
                {{ t("marketplace.heroSubtitle") }}
              </p>
              <a class="hero-link" href="#latest-listings-heading">
                {{ t("marketplace.exploreMarket") }} <v-icon icon="mdi-arrow-down-right" size="19" aria-hidden="true" />
              </a>
            </div>
            <div class="hero-art" aria-hidden="true">
              <img src="/assets/field-cycle.svg" alt="" />
              <span class="hero-art-caption">{{ $tx('FROM FIELD TO FUTURE · SIKLO') }}</span>
            </div>
          </section>

          <ListingsView />
          <AgriculturalInspiration />
          <footer class="home-footer">
            <span>SIKLO</span>
            <span>{{ t("common.footerTagline") }}</span>
          </footer>
        </div>
      </main>
    </template>
  </InnerLayoutWrapper>
</template>

<style scoped>
.marketplace-home { min-height: 100%; background: rgb(var(--v-theme-background)); color: rgb(var(--v-theme-on-background)); }
.marketplace-container { width: min(100%, 1512px); margin-inline: auto; padding: 18px clamp(20px, 3.3vw, 54px) 0; }
.discovery-hero { position: relative; display: grid; grid-template-columns: minmax(0, 1.35fr) minmax(260px, .85fr); min-height: 210px; overflow: hidden; background: #203d2d; color: #faf8ee; }
.hero-copy { position: relative; z-index: 1; padding: 18px clamp(24px, 3.5vw, 52px) 17px; }
.hero-kicker { margin: 0 0 8px; color: #c7d9b5; font-size: 10px; font-weight: 700; letter-spacing: .15em; }
.hero-kicker span { margin-inline: 7px; opacity: .55; }
.hero-copy h1 { margin: 0; font-family: Georgia, 'Times New Roman', serif; font-size: clamp(2.2rem, 3vw, 3rem); font-weight: 400; letter-spacing: -.045em; line-height: 1.03; }
.hero-description { max-width: 44ch; margin: 8px 0; color: #e2e8da; font-size: 13px; line-height: 1.4; }
.hero-link { display: inline-flex; align-items: center; gap: 10px; min-height: 30px; color: #f0dfb2; font-size: 13px; font-weight: 700; text-decoration: none; border-bottom: 1px solid #b7b88b; }
.hero-link:hover { color: #fff; border-color: #fff; }
.hero-link:focus-visible { outline: 2px solid #fff; outline-offset: 4px; }
.hero-art { position: relative; display: grid; place-items: center; min-width: 0; overflow: hidden; background: #35553e; }
.hero-art img { position: absolute; width: 100%; height: 100%; object-fit: cover; }
.hero-art-caption { position: absolute; right: 21px; bottom: 16px; color: #fff9e5; font-size: 9px; letter-spacing: .16em; }
.home-footer { display: flex; justify-content: space-between; align-items: center; gap: 14px; border-top: 1px solid rgba(var(--v-theme-on-surface), .16); padding: 19px 0 28px; font-size: 12px; color: rgb(var(--v-theme-on-surface-variant)); }
.home-footer > span:first-child { color: rgb(var(--v-theme-on-surface)); font-size: 15px; font-weight: 900; letter-spacing: .04em; }
@media (max-width: 800px) { .discovery-hero { grid-template-columns: minmax(0, 1fr) 35%; } .hero-copy { padding: 19px 24px; } .hero-copy h1 { font-size: clamp(2rem, 4vw, 2.6rem); } }
@media (max-width: 600px) { .marketplace-container { padding: 12px 16px 0; } .discovery-hero { min-height: 246px; grid-template-columns: 1fr; } .hero-copy { padding: 20px 22px 16px; } .hero-copy h1 { font-size: clamp(1.9rem, 8vw, 2.25rem); } .hero-break { display: none; } .hero-description { max-width: 30ch; margin: 8px 0; } .hero-link { min-height: 44px; } .hero-art { position: absolute; inset: auto 0 0 auto; width: 46%; height: 100%; opacity: .15; } .hero-art-caption { display: none; } }
</style>
