<script setup lang="ts">
import { computed, ref } from "vue";

interface Inspiration {
  title: string;
  eyebrow: string;
  description: string;
  image: string;
  icon: string;
  alt: string;
}

const items: Inspiration[] = [
  {
    title: "Rice husk reuse",
    eyebrow: "Crop residue",
    description:
      "Rice husks are a milling byproduct that can stay in circulation as mulch, bedding, or compost input.",
    image: "/assets/demo-product-images/rice-bran.webp",
    icon: "mdi-rice",
    alt: "Bags filled with rice husks in an agricultural setting",
  },
  {
    title: "Coconut coir applications",
    eyebrow: "Coconut coir",
    description:
      "Coir fiber from coconut husks works as a growing medium, mulch, and soil conditioner.",
    image: "/assets/demo-product-images/coconut-coir-fiber.webp",
    icon: "mdi-palm-tree",
    alt: "Close-up of natural brown coconut coir fibers",
  },
  {
    title: "Organic composting",
    eyebrow: "Organic composting",
    description:
      "Finished compost and young seedlings show how organic waste returns to the soil.",
    image: "/assets/demo-product-images/finished-compost.webp",
    icon: "mdi-compost",
    alt: "Hands holding rich compost beside a green plant in a garden",
  },
  {
    title: "Food-scrap reuse",
    eyebrow: "Food scraps",
    description:
      "Vegetable scraps can be collected for composting and returned to the soil.",
    image: "/assets/demo-product-images/vegetable-scraps.webp",
    icon: "mdi-leaf",
    alt: "Representative vegetable scraps for composting",
  },
];

const activeIndex = ref(0);
const activeItem = computed(() => items[activeIndex.value]);
const total = items.length;

function goTo(index: number) {
  activeIndex.value = ((index % total) + total) % total;
}

function move(direction: 1 | -1) {
  goTo(activeIndex.value + direction);
}
</script>

<template>
  <section
    class="inspiration"
    role="region"
    aria-roledescription="carousel"
    aria-labelledby="inspiration-heading"
  >
    <header class="inspiration-header">
      <p class="eyebrow">{{ $tx('FIELD NOTES / 01—04') }}</p>
      <h2 id="inspiration-heading">{{ $tx('A second life for materials') }}</h2>
    </header>

    <div class="carousel-card">
      <div class="carousel-media">
        <Transition name="media-fade" mode="out-in">
          <v-img
            :key="activeItem.image"
            :src="activeItem.image"
            :alt="activeItem.alt"
            cover
            class="carousel-media-img"
          />
        </Transition>
      </div>

      <div class="carousel-content">
        <Transition name="content-fade" mode="out-in">
          <div
            :key="activeItem.image"
            class="carousel-slide"
            role="group"
            aria-roledescription="slide"
            :aria-label="$tx('{index} of {total}: {title}', { index: activeIndex + 1, total, title: $tx(activeItem.title) })"
          >
            <div class="slide-icon">
              <v-icon :icon="activeItem.icon" :size="22" color="primary" />
            </div>
            <p class="slide-eyebrow">{{ activeItem.eyebrow }}</p>
            <h3 class="text-h6 font-weight-bold slide-title">
              {{ $tx(activeItem.title) }}
            </h3>
            <p class="text-body-2 text-medium-emphasis slide-copy">
              {{ $tx(activeItem.description) }}
            </p>

            <div class="slide-footer">
              <div class="slide-dots" role="group" :aria-label="$tx('Choose slide')">
                <button
                  v-for="(item, index) in items"
                  :key="item.image"
                  type="button"
                  class="slide-dot"
                  :class="{ 'slide-dot--active': activeIndex === index }"
                  :aria-label="$tx('Show {name}', { name: $tx(item.title) })"
                  :aria-current="activeIndex === index ? 'true' : undefined"
                  @click="goTo(index)"
                />
              </div>

              <div class="slide-controls">
                <button
                  type="button"
                  class="slide-arrow"
                  :aria-label="$tx('Previous slide')"
                  @click="move(-1)"
                >
                  <v-icon icon="mdi-chevron-left" :size="20" />
                </button>
                <button
                  type="button"
                  class="slide-arrow"
                  :aria-label="$tx('Next slide')"
                  @click="move(1)"
                >
                  <v-icon icon="mdi-chevron-right" :size="20" />
                </button>
              </div>
            </div>
          </div>
        </Transition>
      </div>
    </div>
  </section>
</template>

<style scoped>
.inspiration {
  padding-block: 2px 35px;
  border-top: 1px solid rgba(var(--v-theme-on-surface), .16);
}

.inspiration-header {
  margin: 22px 0 17px;
}

.eyebrow {
  margin-bottom: 0.25rem;
  color: rgb(var(--v-theme-primary));
  font-size: 0.64rem;
  font-weight: 700;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}
.inspiration-header h2 { font-family: Georgia, 'Times New Roman', serif; font-size: clamp(1.6rem, 2.4vw, 2.2rem); font-weight: 400; letter-spacing: -.035em; }

.carousel-card {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  overflow: hidden;
  border: 1px solid rgba(var(--v-theme-on-surface), .14);
  border-radius: 0;
  background: rgb(var(--v-theme-surface));
  box-shadow: none;
}

.carousel-media {
  position: relative;
  aspect-ratio: 16 / 9;
  min-width: 0;
  overflow: hidden;
  background: rgba(var(--v-theme-surface-variant), 0.4);
}

.carousel-media-img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}

.carousel-content {
  display: flex;
  flex-direction: column;
  justify-content: center;
  min-width: 0;
  padding: clamp(1.25rem, 2.5vw, 2rem);
  border-left: 1px solid rgba(var(--v-border-color), 0.1);
}

.carousel-slide {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  min-width: 0;
}

.slide-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  margin-bottom: 0.9rem;
  border-radius: 2px;
  background: rgba(var(--v-theme-primary), 0.1);
}

.slide-eyebrow {
  margin-bottom: 0.35rem;
  color: rgb(var(--v-theme-primary));
  font-size: 0.7rem;
  font-weight: 700;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}

.slide-title {
  margin-bottom: 0.5rem;
}

.slide-copy {
  max-width: 46ch;
  margin-bottom: 1.25rem;
  color: rgb(var(--v-theme-on-surface-variant)) !important;
  line-height: 1.6;
}

.slide-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  width: 100%;
  margin-top: auto;
}

.slide-dots {
  display: flex;
  align-items: center;
  gap: 0.25rem;
}

.slide-dot {
  position: relative;
  width: 44px;
  height: 44px;
  padding: 0;
  border: 0;
  background: transparent;
  cursor: pointer;
}

.slide-dot::before {
  position: absolute;
  top: 20px;
  right: 4px;
  left: 4px;
  height: 4px;
  border-radius: 999px;
  background: rgba(var(--v-theme-primary), 0.22);
  content: "";
  transition: background 0.2s ease;
}

.slide-dot:hover::before {
  background: rgba(var(--v-theme-primary), 0.45);
}

.slide-dot--active::before {
  background: rgb(var(--v-theme-primary));
}

.slide-dot:focus-visible {
  border-radius: 4px;
  outline: 2px solid rgb(var(--v-theme-primary));
  outline-offset: 2px;
}

.slide-controls {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.slide-arrow {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  border: 1px solid rgba(var(--v-border-color), 0.18);
  border-radius: 999px;
  background: rgb(var(--v-theme-surface));
  color: rgb(var(--v-theme-primary));
  cursor: pointer;
  transition:
    background 0.2s ease,
    border-color 0.2s ease,
    color 0.2s ease;
}

.slide-arrow:hover {
  border-color: transparent;
  background: rgb(var(--v-theme-primary));
  color: rgb(var(--v-theme-on-primary));
}

.slide-arrow:focus-visible {
  outline: 2px solid rgb(var(--v-theme-primary));
  outline-offset: 2px;
}

.media-fade-enter-active,
.media-fade-leave-active {
  transition: opacity 0.26s ease;
}

.media-fade-enter-from,
.media-fade-leave-to {
  opacity: 0;
}

.content-fade-enter-active,
.content-fade-leave-active {
  transition:
    opacity 0.22s ease,
    transform 0.22s ease;
}

.content-fade-enter-from {
  opacity: 0;
  transform: translateY(6px);
}

.content-fade-leave-to {
  opacity: 0;
}

@media (max-width: 959px) {
  .carousel-card {
    grid-template-columns: minmax(0, 1fr);
  }

  .carousel-content {
    border-top: 1px solid rgba(var(--v-border-color), 0.1);
    border-left: 0;
  }
}

@media (max-width: 374px) {
  .slide-footer {
    flex-wrap: wrap;
    gap: 0.5rem;
  }
  .slide-controls { margin-left: auto; }
}

@media (prefers-reduced-motion: reduce) {
  .media-fade-enter-active,
  .media-fade-leave-active,
  .content-fade-enter-active,
  .content-fade-leave-active {
    transition: none;
  }

  .content-fade-enter-from {
    transform: none;
  }
}
</style>
