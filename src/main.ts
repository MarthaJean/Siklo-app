/**
 * main.ts
 *
 * Bootstraps Vuetify and other plugins then mounts the App`
 */

// Plugins
import { registerPlugins } from '@/plugins'
import "vue-toastification/dist/index.css";
// Components
import App from './App.vue'
import { tx } from '@/stores/locale'

// Composables
import { createApp } from 'vue'
// Styles
import 'unfonts.css'

const app = createApp(App)

registerPlugins(app)
app.config.globalProperties.$tx = tx

app.mount('#app')
