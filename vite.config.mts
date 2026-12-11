// Utilities
import { fileURLToPath, URL } from 'node:url'
import Vue from '@vitejs/plugin-vue'
import AutoImport from 'unplugin-auto-import/vite'
import Components from 'unplugin-vue-components/vite'
import Fonts from 'unplugin-fonts/vite'
import { VueRouterAutoImports } from 'unplugin-vue-router'
import VueRouter from 'unplugin-vue-router/vite'
import { defineConfig, loadEnv } from 'vite'
import vueDevTools from 'vite-plugin-vue-devtools'
import Layouts from 'vite-plugin-vue-layouts-next'
import Vuetify, { transformAssetUrls } from 'vite-plugin-vuetify'
import { createAiListingNodeHandler } from './server/aiListingMiddleware.ts'
import { createAiTranslateNodeHandler } from './server/aiTranslateMiddleware.ts'

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  const serverEnv = loadEnv(mode, process.cwd(), '')
  const getServerAiEnv = () => ({
    groqApiKey: process.env.GROQ_API_KEY || serverEnv.GROQ_API_KEY,
    groqModel: process.env.GROQ_MODEL || serverEnv.GROQ_MODEL || 'qwen/qwen3.8-27b',
    supabaseUrl: process.env.VITE_SUPABASE_URL || serverEnv.VITE_SUPABASE_URL,
    supabaseAnonKey: process.env.VITE_SUPABASE_ANON_KEY || serverEnv.VITE_SUPABASE_ANON_KEY,
  })
  const aiListingMiddleware = createAiListingNodeHandler(getServerAiEnv)
  const aiTranslateMiddleware = createAiTranslateNodeHandler(getServerAiEnv)

  return {
  plugins: [
    {
      name: 'siklo-ai-endpoints',
      configureServer(server) {
        server.middlewares.use(aiListingMiddleware)
        server.middlewares.use(aiTranslateMiddleware)
      },
      configurePreviewServer(server) {
        server.middlewares.use(aiListingMiddleware)
        server.middlewares.use(aiTranslateMiddleware)
      },
    },
    VueRouter({
      dts: 'src/typed-router.d.ts',
    }),
    Layouts(),
    vueDevTools(),
    AutoImport({
      imports: [
        'vue',
        VueRouterAutoImports,
        {
          pinia: ['defineStore', 'storeToRefs'],
        },
      ],
      dts: 'src/auto-imports.d.ts',
      eslintrc: {
        enabled: true,
      },
      vueTemplate: true,
    }),
    Components({
      dts: 'src/components.d.ts',
    }),
    Vue({
      template: { transformAssetUrls },
    }),
    // https://github.com/vuetifyjs/vuetify-loader/tree/master/packages/vite-plugin#readme
    Vuetify({
      autoImport: true,
      styles: {
        configFile: 'src/styles/settings.scss',
      },
    }),
    Fonts({
      fontsource: {
        families: [
          {
            name: 'Roboto',
            weights: [100, 300, 400, 500, 700, 900],
            styles: ['normal', 'italic'],
          },
        ],
      },
    }),
  ],
  optimizeDeps: {
    exclude: [
      'vuetify',
      'vue-router',
      'unplugin-vue-router/runtime',
      'unplugin-vue-router/data-loaders',
      'unplugin-vue-router/data-loaders/basic',
    ],
  },
  define: { 'process.env': {} },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('src', import.meta.url)),
    },
    extensions: [
      '.js',
      '.json',
      '.jsx',
      '.mjs',
      '.ts',
      '.tsx',
      '.vue',
    ],
  },
  server: {
    port: 1212,
  },
  css: {
    preprocessorOptions: {
      sass: {
        api: 'modern-compiler',
      },
      scss: {
        api: 'modern-compiler',
      },
    },
  },
  }
})
