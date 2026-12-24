import '@fontsource-variable/inter';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import '@fontsource/ibm-plex-mono/600.css';
import { createApp } from 'vue';
import App from './App.vue';
import { reportError, startErrorReports } from './errors';
import { router } from './router';
import './style.css';

const app = createApp(App);

if (startErrorReports(import.meta.env.VITE_OOOPS_ENDPOINT, import.meta.env.VITE_OOOPS_KEY, __RELEASE__)) {
  // In production, Vue only prints its errors, so error reports would miss them.
  app.config.errorHandler = reportError;
}

app.use(router).mount('#app');
