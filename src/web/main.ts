import { createApp } from 'vue';
import App from './App.vue';
import { router } from './router';
import { initTheme } from './theme';
import './styles.css';

initTheme();
createApp(App).use(router).mount('#app');

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // PWA support is optional.
    });
  });
}
