import { createRouter, createWebHistory } from 'vue-router';
import { normalizedDashboardRoute } from './dashboard-data';
import DashboardView from './DashboardView.vue';
import Sites from './Sites.vue';

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/dashboard', name: 'dashboard', component: DashboardView },
    { path: '/dashboard/sites', name: 'dashboard-sites', component: Sites },
    { path: '/:pathMatch(.*)*', redirect: '/dashboard' },
  ],
});

router.beforeEach((to) => {
  const normalized = normalizedDashboardRoute(to.path, to.query);

  if (normalized) {
    return {
      ...normalized,
      hash: to.hash,
      replace: true,
    };
  }

  return true;
});
