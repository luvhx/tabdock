<template>
  <Teleport to="body">
    <Transition name="modal">
      <div
        v-if="open"
        class="modal-backdrop icon-candidate-backdrop"
        @click.self="requestClose"
      >
        <section
          class="modal-card icon-candidate-card"
          role="dialog"
          aria-modal="true"
          aria-labelledby="icon-candidate-title"
          tabindex="-1"
        >
          <header class="modal-header">
            <div>
              <h2 id="icon-candidate-title">选择图标</h2>
              <p class="icon-candidate-subtitle">
                从标签页面找到 {{ candidates.length }} 个可用图标，请选择一个使用
              </p>
            </div>
            <button
              type="button"
              class="icon-button"
              title="关闭"
              aria-label="关闭"
              :disabled="busy"
              @click="requestClose"
            >
              <X :size="19" />
            </button>
          </header>

          <div class="modal-body icon-candidate-body">
            <div v-if="error" class="icon-candidate-error" role="alert">
              <AlertTriangle :size="18" />
              <span>{{ error }}</span>
            </div>
            <div v-if="candidates.length" class="icon-candidate-grid">
              <button
                v-for="candidate in candidates"
                :key="candidate.index"
                type="button"
                class="icon-candidate-item"
                :title="`${candidate.label} · ${candidateMeta(candidate)}`"
                :disabled="busy"
                @click="select(candidate.index)"
              >
                <span class="icon-candidate-preview">
                  <img
                    v-if="!failed[candidate.index]"
                    :src="candidate.previewUrl"
                    :alt="candidate.label"
                    decoding="async"
                    @error="failed[candidate.index] = true"
                  />
                  <span v-else class="icon-candidate-preview-fallback">
                    {{ candidate.label.slice(0, 1).toUpperCase() }}
                  </span>
                </span>
                <span class="icon-candidate-label">{{ candidate.label }}</span>
                <span class="icon-candidate-meta">{{ candidateMeta(candidate) }}</span>
              </button>
            </div>
            <div v-else class="icon-candidate-empty">没有可用的候选图标</div>
          </div>

          <footer class="modal-footer icon-candidate-footer">
            <p class="icon-candidate-note">
              <template v-if="busy">
                <Loader2 :size="14" class="spin" />
                正在保存选中的图标…
              </template>
              <template v-else>选择后会保存到服务端 data/icons，并填入标签图标。</template>
            </p>
            <button type="button" class="btn btn-secondary" :disabled="busy" @click="requestClose">
              取消
            </button>
          </footer>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue';
import { AlertTriangle, Loader2, X } from '@lucide/vue';
import type { LocalIconCandidate } from '../types';

const props = withDefaults(
  defineProps<{
    open: boolean;
    candidates?: LocalIconCandidate[];
    busy?: boolean;
    error?: string;
  }>(),
  {
    candidates: () => [],
    busy: false,
    error: '',
  },
);

const emit = defineEmits<{
  (event: 'close'): void;
  (event: 'select', index: number): void;
}>();

const failed = ref<Record<number, boolean>>({});

watch(
  () => props.open,
  (open) => {
    if (open) {
      failed.value = {};
    }
  },
);

watch(
  () => props.candidates,
  () => {
    failed.value = {};
  },
);

function formatType(type: string): string {
  switch (type.toLowerCase()) {
    case 'image/svg+xml':
      return 'SVG';
    case 'image/png':
      return 'PNG';
    case 'image/jpeg':
    case 'image/jpg':
      return 'JPEG';
    case 'image/webp':
      return 'WebP';
    case 'image/x-icon':
    case 'image/vnd.microsoft.icon':
      return 'ICO';
    case 'image/gif':
      return 'GIF';
    default:
      return type.replace(/^image\//i, '').toUpperCase();
  }
}

function candidateMeta(candidate: LocalIconCandidate): string {
  return [formatType(candidate.type), candidate.sizes].filter(Boolean).join(' · ');
}

function requestClose(): void {
  if (!props.busy) {
    emit('close');
  }
}

function select(index: number): void {
  if (!props.busy) {
    emit('select', index);
  }
}
</script>
