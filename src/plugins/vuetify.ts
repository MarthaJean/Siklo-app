/**
 * plugins/vuetify.ts
 *
 * Framework documentation: https://vuetifyjs.com`
 */

// Composables
import { createVuetify } from 'vuetify'

// Styles
import '@mdi/font/css/materialdesignicons.css'
import 'vuetify/styles'

// Create vuetify instance with minimal initial configuration
// Theme will be loaded dynamically from external-page.json
const vuetify = createVuetify({
  theme: {
    defaultTheme: 'light',
    themes: {
      light: {
        dark: false,
        colors: {
          // Temporary minimal theme - will be replaced by dynamic loading
          primary: '#38684E',
          secondary: '#E1EBDD',
          background: '#F7F5EC',
          surface: '#FFFCF5',
          'surface-light': '#F0F1E7',
          'surface-variant': '#E1EBDD',
          'on-background': '#273D31',
          'on-surface': '#273D31',
          'on-surface-variant': '#58695E',
        },
      },
      dark: {
        dark: true,
        colors: {
          // Temporary minimal theme - will be replaced by dynamic loading
          primary: '#9CC7A6',
          secondary: '#34483B',
          background: '#18231D',
          surface: '#223128',
          'surface-light': '#2B3D31',
          'surface-variant': '#385040',
          'on-background': '#F2F6F0',
          'on-surface': '#F2F6F0',
          'on-surface-variant': '#B9C9BC',
        },
      },
    },
  },
})

// Export vuetify instance for dynamic theme updates
export { vuetify }

// https://vuetifyjs.com/en/introduction/why-vuetify/#feature-guides
export default vuetify
