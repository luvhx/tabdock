<template>
  <div class="login-page">
    <div class="login-orb login-orb--one" aria-hidden="true"></div>
    <div class="login-orb login-orb--two" aria-hidden="true"></div>

    <main class="login-card">
      <div class="login-theme">
        <ThemeMenu :background-editable="false" :branding-editable="false" />
      </div>
      <div class="login-brand">
        <div class="brand-mark brand-mark--large" aria-hidden="true">
          <BrandLogo />
        </div>
        <span>{{ branding.panelTitle }}</span>
      </div>

      <h1>登录到 {{ branding.panelTitle }}</h1>

      <form class="login-form" @submit.prevent="submit">
        <label class="field">
          <span>用户名</span>
          <input
            v-model="username"
            type="text"
            name="username"
            autocomplete="username"
            placeholder="admin"
            autofocus
            :disabled="submitting"
          />
        </label>
        <label class="field">
          <span>密码</span>
          <input
            v-model="password"
            type="password"
            name="password"
            autocomplete="current-password"
            placeholder="输入访问密码"
            :disabled="submitting"
          />
        </label>

        <p v-if="error" class="form-error" role="alert">{{ error }}</p>

        <button
          type="submit"
          class="btn btn-primary btn-block login-submit"
          :disabled="submitting || !username || !password"
        >
          <Loader2 v-if="submitting" :size="18" class="spin" aria-hidden="true" />
          <LogIn v-else :size="18" aria-hidden="true" />
          <span>{{ submitting ? '正在登录…' : '登录' }}</span>
        </button>
      </form>

    </main>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { Loader2, LogIn } from '@lucide/vue';
import { api, ApiError } from '../api';
import { syncPublicBackground } from '../backgroundSync';
import { useBranding } from '../branding';
import BrandLogo from '../components/BrandLogo.vue';
import ThemeMenu from '../components/ThemeMenu.vue';

const route = useRoute();
const username = ref('');
const password = ref('');
const submitting = ref(false);
const error = ref('');
const { branding, setBranding } = useBranding();

const redirectTarget = computed(() => {
  const value = route.query.redirect;
  if (typeof value === 'string') {
    try {
      const url = new URL(value, window.location.origin);
      if (url.origin === window.location.origin && !url.pathname.startsWith('/login')) {
        return `${url.pathname}${url.search}${url.hash}`;
      }
    } catch {
      // Fall through to the default destination.
    }
  }
  return '/';
});

async function submit(): Promise<void> {
  if (submitting.value || !username.value || !password.value) {
    return;
  }

  submitting.value = true;
  error.value = '';
  try {
    await api.login(username.value.trim(), password.value);
    window.location.assign(redirectTarget.value);
  } catch (caught) {
    error.value = caught instanceof ApiError ? caught.message : '登录失败，请稍后重试';
  } finally {
    submitting.value = false;
  }
}

onMounted(() => {
  void api
    .getPublicBranding()
    .then((response) => setBranding(response))
    .catch(() => {
      // The login page can still use the default branding.
    });
  void api
    .getPublicBackground()
    .then((response) => syncPublicBackground(response.backgroundUrl))
    .catch(() => {
      // The login page can still use the cached background.
    });
});

watch(
  () => branding.panelTitle,
  (title) => {
    document.title = `登录 · ${title}`;
  },
  { immediate: true },
);
</script>
