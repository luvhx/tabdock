<template>
  <Teleport to="body">
    <Transition name="modal">
      <div v-if="open" class="modal-backdrop" @click.self="requestClose">
        <section class="modal-card" role="dialog" aria-modal="true" aria-labelledby="tag-form-title">
        <header class="modal-header">
          <div>
            <h2 id="tag-form-title">{{ editing ? '编辑标签' : '添加标签' }}</h2>
          </div>
          <button
            type="button"
            class="icon-button"
            title="关闭"
            aria-label="关闭"
            :disabled="saving || iconBusy"
            @click="requestClose"
          >
            <X :size="19" />
          </button>
        </header>

        <form class="tag-form" novalidate @submit.prevent="submit">
          <div class="modal-body">
            <div class="form-grid">
              <label class="field" :class="{ 'has-error': errors.name }">
                <span>名称 <em>必填</em></span>
                <input
                  ref="nameInput"
                  v-model="form.name"
                  type="text"
                  maxlength="80"
                  placeholder="例如：NAS"
                  autocomplete="off"
                  :disabled="saving"
                />
                <span v-if="errors.name" class="field-error">{{ errors.name }}</span>
              </label>

              <div class="field" :class="{ 'has-error': errors.iconUrl }">
                <span>
                  图标 URL <em>可选</em>
                  <button
                    type="button"
                    class="field-action"
                    :disabled="saving || iconBusy"
                    @click="iconPickerOpen = true"
                  >
                    <LayoutGrid :size="14" />
                    图标库
                  </button>
                </span>
                <span class="icon-input-row">
                  <TagIcon :src="form.iconUrl.trim()" :name="form.name || '?'" :size="38" />
                  <input
                    v-model="form.iconUrl"
                    type="url"
                    placeholder="https://example.com/icon.png"
                    autocomplete="off"
                    aria-label="图标 URL"
                    :disabled="saving || iconBusy"
                  />
                </span>
                <div class="icon-action-row">
                  <button
                    type="button"
                    class="field-action"
                    :disabled="saving || iconBusy"
                    @click="openIconUpload"
                  >
                    <Loader2 v-if="iconBusyAction === 'upload'" :size="14" class="spin" />
                    <Upload v-else :size="14" />
                    上传本地图标
                  </button>
                  <button
                    type="button"
                    class="field-action"
                    :disabled="saving || iconBusy"
                    title="使用当前主线路 URL 获取网站图标"
                    @click="fetchIconFromTagUrl"
                  >
                    <Loader2 v-if="iconBusyAction === 'fetch'" :size="14" class="spin" />
                    <Download v-else :size="14" />
                    从标签 URL 获取
                  </button>
                  <input
                    ref="iconFileInput"
                    type="file"
                    accept=".svg,.png,.jpg,.jpeg,.webp,.ico,.gif,image/svg+xml,image/png,image/jpeg,image/webp,image/x-icon,image/gif"
                    hidden
                    @change="handleIconFile"
                  />
                </div>
                <span class="field-hint">上传或从标签 URL 获取的图标会保存到服务端 data/icons。</span>
                <span v-if="iconActionError" class="field-error" role="alert">{{ iconActionError }}</span>
                <span v-if="errors.iconUrl" class="field-error">{{ errors.iconUrl }}</span>
              </div>

              <label class="field field--full" :class="{ 'has-error': errors.groupId }">
                <span>分组 <em>可选</em></span>
                <UiSelect
                  v-model="form.groupId"
                  :options="groupOptions"
                  :disabled="saving"
                  aria-label="分组"
                />
                <span v-if="errors.groupId" class="field-error">{{ errors.groupId }}</span>
              </label>

              <label class="field field--full">
                <span>打开方式 <em>可选</em></span>
                <UiSelect
                  v-model="form.openMode"
                  :options="openModeOptions"
                  :disabled="saving"
                  aria-label="打开方式"
                />
                <span class="field-hint">
                  跟随分组时使用分组默认方式；跨站自动会在目标站点与面板不同站时改在新窗口打开，减少 iframe 登录失败。
                </span>
              </label>

              <label class="field field--full" :class="{ 'has-error': errors.urlPrimary }">
                <span>主线路 URL <em>必填</em></span>
                <input
                  v-model="form.urlPrimary"
                  type="url"
                  placeholder="http://192.168.1.10:8080"
                  autocomplete="off"
                  :disabled="saving"
                />
                <span v-if="errors.urlPrimary" class="field-error">{{ errors.urlPrimary }}</span>
              </label>

              <label class="field field--full" :class="{ 'has-error': errors.urlBackup }">
                <span>备用线路 URL <em>可选</em></span>
                <input
                  v-model="form.urlBackup"
                  type="url"
                  placeholder="https://nas.example.com"
                  autocomplete="off"
                  :disabled="saving"
                />
                <span class="field-hint">留空时，切换到备用线路会沿用主线路地址。</span>
                <span v-if="errors.urlBackup" class="field-error">{{ errors.urlBackup }}</span>
              </label>
            </div>

            <fieldset class="status-mode-group">
              <legend>
                状态来源
              </legend>

              <div class="radio-grid">
                <label class="radio-card" :class="{ active: form.statusMode === 'none' }">
                  <input v-model="form.statusMode" type="radio" name="statusMode" value="none" :disabled="saving" />
                  <span class="radio-card-title"><Circle :size="16" /> 不显示状态</span>
                  <span class="radio-card-desc">不在侧边栏和快捷方式上显示状态点</span>
                </label>
                <label class="radio-card" :class="{ active: form.statusMode === 'onepanel' }">
                  <input v-model="form.statusMode" type="radio" name="statusMode" value="onepanel" :disabled="saving" />
                  <span class="radio-card-title"><Server :size="16" /> 1Panel 容器</span>
                  <span class="radio-card-desc">通过 1Panel API 判断容器是否运行</span>
                </label>
                <label class="radio-card" :class="{ active: form.statusMode === 'http' }">
                  <input v-model="form.statusMode" type="radio" name="statusMode" value="http" :disabled="saving" />
                  <span class="radio-card-title"><Globe2 :size="16" /> HTTP 探测</span>
                  <span class="radio-card-desc">后端探测当前线路 URL 是否可达</span>
                </label>
              </div>

              <p v-if="form.statusMode === 'http'" class="field-hint status-mode-hint">
                HTTP 探测会自动使用当前全局线路（主线路或备用线路）对应的标签 URL。
              </p>

              <div v-if="form.statusMode === 'onepanel'" class="container-picker">
                <div class="container-picker-head">
                  <div>
                    <strong>关联容器</strong>
                    <span>多个容器时全部运行才显示绿色</span>
                  </div>
                </div>

                <div v-if="containersLoading" class="container-loading">
                  <Loader2 :size="16" class="spin" />
                  <span>正在读取 1Panel 容器列表…</span>
                </div>
                <div v-else-if="containerOptions.length" class="container-options">
                  <label
                    v-for="item in containerOptions"
                    :key="item.name"
                    class="container-option"
                    :class="{ selected: form.containers.includes(item.name) }"
                  >
                    <input
                      v-model="form.containers"
                      type="checkbox"
                      :value="item.name"
                      :disabled="saving"
                    />
                    <span class="container-option-name">{{ item.name }}</span>
                    <span class="container-state" :class="containerStateClass(item.state)">
                      {{ containerStateLabel(item.state) }}
                    </span>
                  </label>
                </div>
                <div v-else class="container-empty">
                  没有从 1Panel 获取到容器列表，可在下方手动填写容器名。
                </div>

                <div v-if="containersError" class="inline-warning">
                  <AlertTriangle :size="16" />
                  <span>{{ containersError }}</span>
                </div>

                <label v-if="manualInputVisible" class="field field--small">
                  <span>手动容器名 <em>逗号分隔</em></span>
                  <input
                    v-model="manualContainers"
                    type="text"
                    placeholder="container-a, container-b"
                    autocomplete="off"
                    :disabled="saving"
                  />
                </label>

                <span v-if="errors.containers" class="field-error">{{ errors.containers }}</span>
              </div>
            </fieldset>

            <div v-if="serverError" class="form-error" role="alert">{{ serverError }}</div>
          </div>

          <footer class="modal-footer">
            <button
              type="button"
              class="btn btn-secondary"
              :disabled="saving || iconBusy"
              @click="requestClose"
            >
              取消
            </button>
            <button type="submit" class="btn btn-primary" :disabled="saving || iconBusy">
              <Loader2 v-if="saving" :size="17" class="spin" />
              <Check v-else :size="17" />
              <span>{{ editing ? '保存修改' : '添加标签' }}</span>
            </button>
          </footer>
        </form>
        </section>
      </div>
    </Transition>
  </Teleport>

  <IconLibraryModal
    :open="iconPickerOpen"
    :initial-query="form.name"
    :current-url="form.iconUrl.trim()"
    @close="iconPickerOpen = false"
    @select="applyIconUrl"
  />

  <IconCandidateModal
    :open="iconCandidateModalOpen"
    :candidates="iconCandidates"
    :busy="iconBusy"
    :error="iconCandidateError"
    @close="closeIconCandidates"
    @select="selectLocalIconCandidate"
  />
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import {
  AlertTriangle,
  Check,
  Circle,
  Download,
  Globe2,
  LayoutGrid,
  Loader2,
  Server,
  Upload,
  X,
} from '@lucide/vue';
import { api, ApiError } from '../api';
import { showToast } from '../toast';
import type {
  Group,
  LocalIconCandidate,
  OnePanelContainerOption,
  SelectOption,
  Tag,
  TagInput,
  TagOpenMode,
} from '../types';
import { isHttpUrl } from '../utils';
import IconCandidateModal from './IconCandidateModal.vue';
import IconLibraryModal from './IconLibraryModal.vue';
import TagIcon from './TagIcon.vue';
import UiSelect from './UiSelect.vue';

const props = withDefaults(
  defineProps<{
    open: boolean;
    editing?: Tag | null;
    initialGroupId?: string | null;
    groups?: Group[];
    containers?: OnePanelContainerOption[];
    containersLoading?: boolean;
    containersError?: string | null;
    saving?: boolean;
    serverError?: string;
  }>(),
  {
    editing: null,
    initialGroupId: null,
    groups: () => [],
    containers: () => [],
    containersLoading: false,
    containersError: null,
    saving: false,
    serverError: '',
  },
);

const emit = defineEmits<{
  (event: 'close'): void;
  (event: 'save', input: TagInput): void;
}>();

const form = reactive<TagInput>({
  name: '',
  groupId: null,
  iconUrl: '',
  urlPrimary: '',
  urlBackup: '',
  statusMode: 'none',
  containers: [],
  openMode: 'inherit',
});
const errors = reactive<Record<string, string>>({});
const manualContainers = ref('');
const groupOptions = computed<SelectOption<string | null>[]>(() => [
  { value: null, label: '未分组' },
  ...props.groups.map((group) => ({ value: group.id, label: group.name })),
]);
const openModeOptions: SelectOption<TagOpenMode>[] = [
  { value: 'inherit', label: '跟随分组' },
  { value: 'iframe', label: '在面板中打开' },
  { value: 'new-window', label: '始终在新窗口打开' },
  { value: 'auto', label: '跨站时自动新窗口' },
];
const nameInput = ref<HTMLInputElement | null>(null);
const iconPickerOpen = ref(false);
const iconFileInput = ref<HTMLInputElement | null>(null);
const iconBusy = ref(false);
const iconBusyAction = ref<'upload' | 'fetch' | 'select' | null>(null);
const iconActionError = ref('');
const iconCandidates = ref<LocalIconCandidate[]>([]);
const iconCandidateToken = ref('');
const iconCandidateModalOpen = ref(false);
const iconCandidateError = ref('');
let bodyWasLocked = false;
let previousOverflow = '';

const containerOptions = computed(() => {
  const options = new Map<string, OnePanelContainerOption>();
  for (const item of props.containers) {
    options.set(item.name, item);
  }
  for (const name of form.containers) {
    if (!options.has(name)) {
      options.set(name, { name, state: 'unknown' });
    }
  }
  return [...options.values()];
});

const manualInputVisible = computed(
  () =>
    !props.containersLoading &&
    (Boolean(props.containersError) || props.containers.length === 0),
);

function resetForm(): void {
  for (const key of Object.keys(errors)) {
    delete errors[key];
  }
  manualContainers.value = '';
  iconActionError.value = '';
  clearIconCandidateState(true);

  if (props.editing) {
    form.name = props.editing.name;
    form.groupId = props.editing.groupId ?? null;
    form.iconUrl = props.editing.iconUrl;
    form.urlPrimary = props.editing.urlPrimary;
    form.urlBackup = props.editing.urlBackup;
    form.statusMode = props.editing.statusMode;
    form.containers = [...props.editing.containers];
    form.openMode = props.editing.openMode ?? 'inherit';
  } else {
    form.name = '';
    form.groupId =
      props.initialGroupId && props.groups.some((group) => group.id === props.initialGroupId)
        ? props.initialGroupId
        : null;
    form.iconUrl = '';
    form.urlPrimary = '';
    form.urlBackup = '';
    form.statusMode = 'none';
    form.containers = [];
    form.openMode = 'inherit';
  }
}

function validate(): boolean {
  for (const key of Object.keys(errors)) {
    delete errors[key];
  }

  if (!form.name.trim()) {
    errors.name = '请输入标签名称';
  } else if (form.name.trim().length > 80) {
    errors.name = '名称不能超过 80 个字符';
  }
  if (form.groupId && !props.groups.some((group) => group.id === form.groupId)) {
    errors.groupId = '分组不存在';
  }
  const iconUrlValue = form.iconUrl.trim();
  if (
    iconUrlValue &&
    !isHttpUrl(iconUrlValue) &&
    !(iconUrlValue.startsWith('/') && !iconUrlValue.startsWith('//'))
  ) {
    errors.iconUrl = '请输入 http://、https:// 或 / 开头的图标地址';
  }
  if (!isHttpUrl(form.urlPrimary.trim())) {
    errors.urlPrimary = '请输入 http:// 或 https:// 开头的主线路地址';
  }
  if (form.urlBackup.trim() && !isHttpUrl(form.urlBackup.trim())) {
    errors.urlBackup = '请输入 http:// 或 https:// 开头的备用线路地址';
  }
  if (form.statusMode === 'onepanel' && collectContainers().length === 0) {
    errors.containers = '至少选择一个容器，或手动填写容器名';
  }

  return Object.keys(errors).length === 0;
}

function parseManualContainers(): string[] {
  return manualContainers.value
    .split(/[,，\n]/)
    .map((value) => value.trim())
    .filter(Boolean);
}

function collectContainers(): string[] {
  return [...new Set([...form.containers, ...parseManualContainers()])];
}

function submit(): void {
  if (props.saving || iconBusy.value || !validate()) {
    return;
  }

  emit('save', {
    name: form.name.trim(),
    groupId: form.groupId,
    iconUrl: form.iconUrl.trim(),
    urlPrimary: form.urlPrimary.trim(),
    urlBackup: form.urlBackup.trim(),
    statusMode: form.statusMode,
    containers: form.statusMode === 'onepanel' ? collectContainers() : [],
    openMode: form.openMode,
  });
}

function applyIconUrl(url: string): void {
  form.iconUrl = url;
  delete errors.iconUrl;
  iconActionError.value = '';
  iconPickerOpen.value = false;
  iconCandidateModalOpen.value = false;
}

function requestClose(): void {
  if (iconCandidateModalOpen.value) {
    closeIconCandidates();
    return;
  }
  if (!props.saving && !iconBusy.value) {
    iconPickerOpen.value = false;
    emit('close');
  }
}

function clearIconCandidateState(discard: boolean): void {
  const token = iconCandidateToken.value;
  iconCandidateToken.value = '';
  iconCandidates.value = [];
  iconCandidateError.value = '';
  iconCandidateModalOpen.value = false;
  if (discard && token) {
    void api.discardLocalIconCandidates(token).catch(() => {});
  }
}

function closeIconCandidates(): void {
  if (iconBusy.value) {
    return;
  }
  clearIconCandidateState(true);
}

function iconOperationError(error: unknown, fallback: string): string {
  if (error instanceof ApiError) {
    return error.message;
  }
  return error instanceof Error ? error.message : fallback;
}

function openIconUpload(): void {
  if (props.saving || iconBusy.value) {
    return;
  }
  iconActionError.value = '';
  iconFileInput.value?.click();
}

async function handleIconFile(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file || props.saving || iconBusy.value) {
    return;
  }
  if (file.size > 2 * 1024 * 1024) {
    iconActionError.value = '图标文件不能超过 2MB';
    return;
  }
  iconActionError.value = '';
  iconBusy.value = true;
  iconBusyAction.value = 'upload';
  try {
    const response = await api.uploadLocalIcon(file);
    applyIconUrl(response.iconUrl);
  } catch (caught) {
    iconActionError.value = iconOperationError(caught, '上传图标失败');
  } finally {
    iconBusy.value = false;
    iconBusyAction.value = null;
  }
}

async function fetchIconFromTagUrl(): Promise<void> {
  if (props.saving || iconBusy.value) {
    return;
  }
  const url = form.urlPrimary.trim();
  if (!isHttpUrl(url)) {
    iconActionError.value = '请先填写有效的主线路 URL';
    showToast(iconActionError.value, 'error');
    return;
  }
  iconActionError.value = '';
  iconBusy.value = true;
  iconBusyAction.value = 'fetch';
  try {
    const response = await api.fetchLocalIconCandidates(url);
    if (response.candidates.length === 0) {
      throw new Error('未在标签页面找到可用图标');
    }
    if (response.candidates.length === 1) {
      iconBusyAction.value = 'select';
      const saved = await api.saveLocalIconCandidate(response.token, response.candidates[0]!.index);
      applyIconUrl(saved.iconUrl);
    } else {
      iconCandidateToken.value = response.token;
      iconCandidates.value = response.candidates;
      iconCandidateError.value = '';
      iconCandidateModalOpen.value = true;
    }
  } catch (caught) {
    iconActionError.value = iconOperationError(caught, '获取标签图标失败');
    showToast(iconActionError.value, 'error');
  } finally {
    iconBusy.value = false;
    iconBusyAction.value = null;
  }
}

async function selectLocalIconCandidate(index: number): Promise<void> {
  if (props.saving || iconBusy.value || !iconCandidateToken.value) {
    return;
  }
  const token = iconCandidateToken.value;
  iconCandidateError.value = '';
  iconBusy.value = true;
  iconBusyAction.value = 'select';
  try {
    const saved = await api.saveLocalIconCandidate(token, index);
    iconCandidateToken.value = '';
    iconCandidates.value = [];
    iconCandidateError.value = '';
    iconCandidateModalOpen.value = false;
    applyIconUrl(saved.iconUrl);
  } catch (caught) {
    iconCandidateError.value = iconOperationError(caught, '保存图标失败');
  } finally {
    iconBusy.value = false;
    iconBusyAction.value = null;
  }
}

function containerStateLabel(state: string): string {
  switch (state) {
    case 'running':
      return '运行中';
    case 'exited':
      return '已停止';
    case 'dead':
      return '异常';
    case 'paused':
      return '已暂停';
    case 'restarting':
      return '重启中';
    case 'created':
      return '已创建';
    case 'removing':
      return '移除中';
    case 'unknown':
      return '未在列表';
    default:
      return state;
  }
}

function containerStateClass(state: string): string {
  if (state === 'running') {
    return 'up';
  }
  if (['paused', 'restarting', 'created', 'removing'].includes(state)) {
    return 'warn';
  }
  if (['exited', 'dead'].includes(state)) {
    return 'down';
  }
  return 'unknown';
}

function lockBody(): void {
  if (bodyWasLocked) {
    return;
  }
  previousOverflow = document.body.style.overflow;
  document.body.style.overflow = 'hidden';
  bodyWasLocked = true;
}

function unlockBody(): void {
  if (!bodyWasLocked) {
    return;
  }
  document.body.style.overflow = previousOverflow;
  bodyWasLocked = false;
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape' && props.open) {
    if (iconCandidateModalOpen.value) {
      closeIconCandidates();
      return;
    }
    if (iconPickerOpen.value) {
      iconPickerOpen.value = false;
      return;
    }
    if (!props.saving && !iconBusy.value) {
      requestClose();
    }
  }
}

watch(
  () => props.open,
  (open) => {
    if (open) {
      resetForm();
      iconPickerOpen.value = false;
      lockBody();
      void nextTick(() => nameInput.value?.focus());
    } else {
      iconPickerOpen.value = false;
      clearIconCandidateState(true);
      unlockBody();
    }
  },
  { immediate: true },
);

watch(
  () => form.iconUrl,
  () => {
    if (iconActionError.value) {
      iconActionError.value = '';
    }
  },
);

onMounted(() => {
  window.addEventListener('keydown', onKeydown);
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown);
  unlockBody();
});
</script>
