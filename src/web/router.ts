import { createRouter, createWebHistory } from 'vue-router';
import LoginView from './views/LoginView.vue';
import DisplayView from './views/DisplayView.vue';
import AdminView from './views/AdminView.vue';

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/login', name: 'login', component: LoginView },
    { path: '/', name: 'display', component: DisplayView },
    { path: '/admin', name: 'admin', component: AdminView },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
});
