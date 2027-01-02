<template>
  <div class="admin-shell">
    <header class="admin-topbar">
      <div class="brand admin-brand">
        <div class="brand-mark" aria-hidden="true">
          <BrandLogo />
        </div>
        <div class="brand-copy">
          <strong>{{ panelTitle }}</strong>
        </div>
      </div>
      <div class="admin-topbar-actions">
        <RouterLink class="btn btn-secondary btn-sm" to="/">
          <ArrowLeft :size="15" />
          <span>返回面板</span>
        </RouterLink>
        <ThemeMenu />
        <div class="admin-user" :title="user">
          <span class="avatar" aria-hidden="true">
            <UserRound :size="16" :stroke-width="1.7" />
          </span>
          <span>{{ user }}</span>
        </div>
        <button type="button" class="icon-button" title="退出登录" aria-label="退出登录" @click="logout">
          <LogOut :size="18" />
        </button>
      </div>
    </header>

    <main class="admin-main">
      <div class="admin-content">
      <div v-if="loading" class="page-loading">
        <Loader2 :size="28" class="spin" />
        <span>正在读取标签配置…</span>
      </div>

      <div v-else-if="loadError" class="page-error">
        <AlertTriangle :size="26" />
        <strong>无法读取标签配置</strong>
        <span>{{ loadError }}</span>
        <button type="button" class="btn btn-primary btn-sm" @click="loadInitial">
          <RefreshCw :size="15" />
          重试
        </button>
      </div>

      <template v-else>
        <div class="admin-heading">
          <div>
            <h1>标签管理</h1>
          </div>
          <div class="admin-heading-actions">
            <button
              type="button"
              class="btn btn-secondary"
              :class="{ 'is-active': selectionMode }"
              @click="toggleSelectionMode"
            >
              <ListChecks :size="17" />
              {{ selectionMode ? '退出多选' : '批量管理' }}
            </button>
            <button type="button" class="btn btn-primary" @click="openCreate()">
              <Plus :size="17" />
              添加标签
            </button>
          </div>
        </div>

        <div v-if="pageError" class="notice notice-danger" role="alert">
          <AlertTriangle :size="18" />
          <div>
            <strong>操作失败</strong>
            <span>{{ pageError }}</span>
          </div>
        </div>

        <div v-if="selectionMode" class="admin-bulk-bar" aria-label="批量操作">
          <label class="admin-bulk-check">
            <input type="checkbox" :checked="allSelected" :disabled="bulkBusy" @change="toggleSelectAll" />
            全选
          </label>
          <span class="admin-bulk-count">已选择 {{ selectedTagIds.length }} 个标签</span>
          <UiSelect
            v-model="bulkGroupId"
            class="admin-bulk-group"
            aria-label="批量移动到分组"
            :options="bulkGroupOptions"
            :disabled="bulkBusy"
          />
          <button
            type="button"
            class="btn btn-secondary btn-sm"
            :disabled="!selectedTagIds.length || bulkBusy"
            @click="bulkMove"
          >
            移动分组
          </button>
          <button
            type="button"
            class="btn btn-secondary btn-sm"
            :disabled="!selectedTagIds.length || bulkBusy"
            @click="bulkSetStatus('http')"
          >
            设为 HTTP 探测
          </button>
          <button
            type="button"
            class="btn btn-secondary btn-sm"
            :disabled="!selectedTagIds.length || bulkBusy"
            @click="bulkSetStatus('none')"
          >
            关闭状态监测
          </button>
          <button
            type="button"
            class="btn btn-danger btn-sm"
            :disabled="!selectedTagIds.length || bulkBusy"
            @click="bulkDelete"
          >
            删除
          </button>
        </div>

        <section class="admin-source-panel" aria-label="数据源状态">
          <div class="source-item">
            <span class="source-item-label">1Panel 主机状态</span>
            <span class="source-pill" :class="hostSourceClass">
              <span class="source-chip-dot" aria-hidden="true"></span>
              {{ hostSourceText }}
            </span>
          </div>
          <div class="source-item">
            <span class="source-item-label">1Panel 容器状态</span>
            <span class="source-pill" :class="containerSourceClass">
              <span class="source-chip-dot" aria-hidden="true"></span>
              {{ containerSourceText }}
            </span>
          </div>
          <div class="source-item">
            <span class="source-item-label">数据更新时间</span>
            <span class="source-item-value">{{ formatTimestamp(status?.system.updatedAt) }}</span>
          </div>
          <div class="source-item">
            <span class="source-item-label">当前线路</span>
            <span class="source-item-value">{{ lineModeLabel }}</span>
          </div>
        </section>

        <div v-if="statusError" class="notice notice-warning" role="status">
          <AlertTriangle :size="18" />
          <div>
            <strong>状态刷新失败</strong>
            <span>{{ statusError }}</span>
          </div>
        </div>

        <section class="admin-group-panel" aria-labelledby="admin-group-title">
          <div class="admin-group-panel-head">
            <div class="admin-group-panel-title">
              <h2 id="admin-group-title">分组</h2>
              <span>{{ groups.length }} 个分组</span>
            </div>
            <form class="group-create-form" @submit.prevent="createGroup">
              <input
                v-model="newGroupName"
                type="text"
                maxlength="60"
                placeholder="新分组名称"
                aria-label="新分组名称"
                :disabled="groupBusy"
              />
              <UiSelect
                v-model="newGroupOpenMode"
                class="group-create-mode"
                aria-label="分组默认打开方式"
                :options="openModeOptions"
                :disabled="groupBusy"
              />
              <button
                type="submit"
                class="btn btn-secondary btn-sm"
                :disabled="groupBusy || orderBusy || !newGroupName.trim()"
              >
                <Plus :size="15" />
                添加分组
              </button>
            </form>
          </div>

          <div v-if="adminSections.length" ref="groupListRef" class="admin-group-list">
            <section
              v-for="(section, sectionIndex) in adminSections"
              :key="section.id ?? '__ungrouped__'"
              class="admin-group-section"
            >
              <div
                class="admin-group-row"
                :class="{
                  'is-dragging': section.group && draggingGroupId === section.group.id,
                  'is-drop-target':
                    section.group && overGroupId === section.group.id && draggingGroupId !== section.group.id,
                }"
                :data-group-sort-id="section.group?.id"
              >
                <button
                  v-if="section.group"
                  type="button"
                  class="icon-button drag-handle"
                  title="拖拽排序；聚焦后可用上下方向键移动"
                  :aria-label="`拖拽排序分组：${section.group.name}`"
                  :disabled="groupSortDisabled"
                  @pointerdown="startGroupDrag($event, sectionIndex)"
                  @keydown="handleGroupSortKeydown($event, sectionIndex)"
                >
                  <GripVertical :size="18" />
                </button>
                <span v-else class="drag-spacer" aria-hidden="true"></span>

                <button
                  type="button"
                  class="icon-button group-toggle"
                  :class="{ expanded: isSectionExpanded(section.id) }"
                  :aria-expanded="isSectionExpanded(section.id)"
                  :aria-label="`${isSectionExpanded(section.id) ? '折叠' : '展开'}${section.title}`"
                  :title="isSectionExpanded(section.id) ? '折叠分组' : '展开分组'"
                  :disabled="section.group !== null && editingGroupId === section.group.id"
                  @click="toggleSection(section.id)"
                >
                  <ChevronRight :size="17" />
                </button>

                <div class="admin-group-identity">
                  <template v-if="section.group && editingGroupId === section.group.id">
                    <input
                      v-model="editingGroupName"
                      class="admin-group-input"
                      type="text"
                      maxlength="60"
                      :data-group-edit="section.group.id"
                      :disabled="groupBusy"
                      aria-label="分组名称"
                      @keydown.enter.prevent="saveGroupEdit(section.group)"
                      @keydown.esc.prevent="cancelGroupEdit"
                    />
                    <UiSelect
                      v-model="editingGroupOpenMode"
                      class="admin-group-mode"
                      aria-label="分组默认打开方式"
                      :options="openModeOptions"
                      :disabled="groupBusy"
                    />
                  </template>
                  <strong v-else>{{ section.title }}</strong>
                </div>

                <span class="admin-group-count">{{ section.tags.length }} 个标签</span>
                <span
                  v-if="section.group && section.group.openMode !== 'iframe'"
                  class="admin-group-mode-badge"
                >
                  {{ section.group.openMode === 'new-window' ? '新窗口' : '跨站自动' }}
                </span>

                <div v-if="section.group" class="admin-group-actions">
                  <button
                    type="button"
                    class="icon-button"
                    :title="`在分组“${section.title}”下添加标签`"
                    :aria-label="`在分组“${section.title}”下添加标签`"
                    :disabled="groupBusy || orderBusy"
                    @click="openCreate(section.group.id)"
                  >
                    <Plus :size="17" />
                  </button>
                  <template v-if="editingGroupId === section.group.id">
                    <button
                      type="button"
                      class="icon-button"
                      title="保存"
                      aria-label="保存分组名称"
                      :disabled="groupBusy"
                      @click="saveGroupEdit(section.group)"
                    >
                      <Check :size="17" />
                    </button>
                    <button
                      type="button"
                      class="icon-button"
                      title="取消"
                      aria-label="取消编辑分组"
                      :disabled="groupBusy"
                      @click="cancelGroupEdit"
                    >
                      <X :size="17" />
                    </button>
                  </template>
                  <template v-else>
                    <button
                      type="button"
                      class="icon-button"
                      title="重命名分组"
                      aria-label="重命名分组"
                      :disabled="groupBusy || orderBusy"
                      @click="startGroupEdit(section.group)"
                    >
                      <Pencil :size="17" />
                    </button>
                    <button
                      type="button"
                      class="icon-button icon-button--danger"
                      title="删除分组"
                      aria-label="删除分组"
                      :disabled="groupBusy || orderBusy"
                      @click="deleteGroup(section.group)"
                    >
                      <Trash2 :size="17" />
                    </button>
                  </template>
                </div>
              </div>

              <div v-if="isSectionExpanded(section.id)" class="admin-group-tags" data-tag-list>
                <article
                  v-for="(tag, tagIndex) in section.tags"
                  :key="tag.id"
                  class="admin-row"
                  aria-haspopup="menu"
                  tabindex="0"
                  :class="{
                    'is-dragging': draggingTagId === tag.id,
                    'is-drop-target': overTagId === tag.id && draggingTagId !== tag.id,
                    'is-selectable': selectionMode,
                    'is-selected': selectedTagIds.includes(tag.id),
                  }"
                  :data-tag-sort-id="tag.id"
                  @contextmenu="onAdminTagContextMenu($event, tag)"
                  @pointerdown="onAdminTagPointerDown($event, tag)"
                  @keydown="onAdminTagKeydown($event, tag)"
                  @dragstart.prevent
                >
                  <label v-if="selectionMode" class="admin-check" @click.stop @pointerdown.stop>
                    <input
                      type="checkbox"
                      :checked="selectedTagIds.includes(tag.id)"
                      :aria-label="`选择 ${tag.name}`"
                      :disabled="bulkBusy"
                      @change="toggleTagSelection(tag.id)"
                    />
                  </label>
                  <div class="admin-order">
                    <button
                      type="button"
                      class="icon-button drag-handle"
                      title="拖拽排序；聚焦后可用上下方向键移动"
                      :aria-label="`拖拽排序：${tag.name}`"
                      :disabled="orderBusy || groupBusy || selectionMode"
                      @pointerdown="beginTagDrag($event, tagIndex)"
                      @keydown="handleTagSortKeydown($event, tagIndex)"
                    >
                      <GripVertical :size="18" />
                    </button>
                  </div>

                  <div class="admin-identity">
                    <TagIcon :src="tag.iconUrl" :name="tag.name" :size="40" />
                    <div class="admin-name-block">
                      <strong>{{ tag.name }}</strong>
                      <span class="admin-meta">
                        <span class="admin-id">#{{ tag.id.slice(0, 8) }}</span>
                      </span>
                    </div>
                  </div>

                  <div class="admin-urls">
                    <span class="admin-url">
                      <em>主</em>
                      <code :title="tag.urlPrimary">{{ tag.urlPrimary }}</code>
                    </span>
                    <span class="admin-url">
                      <em>备</em>
                      <code v-if="tag.urlBackup" :title="tag.urlBackup">{{ tag.urlBackup }}</code>
                      <span v-else class="admin-url-empty">未设置备用地址</span>
                    </span>
                  </div>

                  <div class="admin-status">
                    <span class="status-mode-badge" :class="`mode-${tag.statusMode}`">
                      {{ statusModeLabel(tag.statusMode) }}
                    </span>
                    <span v-if="tag.statusMode === 'onepanel'" class="admin-status-detail" :title="tag.containers.join('、')">
                      {{ tag.containers.length ? tag.containers.join('、') : '未选择容器' }}
                    </span>
                    <span v-else-if="tag.statusMode === 'http'" class="admin-status-detail">跟随当前线路 URL</span>
                    <span v-else class="admin-status-detail">仅显示标签</span>
                  </div>

                  <div class="admin-row-actions">
                    <button
                      type="button"
                      class="icon-button"
                      title="状态历史"
                      aria-label="状态历史"
                      @click="openTagHistory(tag)"
                    >
                      <Clock3 :size="17" />
                    </button>
                    <button type="button" class="icon-button" title="编辑" aria-label="编辑" @click="openEdit(tag)">
                      <Pencil :size="17" />
                    </button>
                    <button
                      type="button"
                      class="icon-button icon-button--danger"
                      title="删除"
                      aria-label="删除"
                      @click="deleteTag(tag)"
                    >
                      <Trash2 :size="17" />
                    </button>
                  </div>
                </article>
                <div v-if="!section.tags.length" class="admin-group-empty-tags">这个分组还没有标签</div>
              </div>
            </section>
          </div>
          <div v-else class="admin-group-empty">还没有分组</div>
        </section>

        <div v-if="!tabs.length" class="empty-state empty-state--admin">
          <div class="empty-icon"><Plus :size="22" /></div>
          <strong>还没有标签</strong>
          <p>创建第一个标签后，它会同时出现在展示页侧边栏和总览快捷方式中。</p>
          <button type="button" class="btn btn-primary btn-sm" @click="openCreate()">
            <Plus :size="15" />
            添加标签
          </button>
        </div>

        <section class="admin-settings-grid" aria-label="系统设置">
          <article class="admin-setting-card">
            <div class="admin-setting-head">
              <h2>备份与恢复</h2>
            </div>
            <p>导出标签、分组、外观设置和本地图标；恢复会覆盖当前配置和本地图标。</p>
            <label class="admin-backup-mode">
              <span>导入方式</span>
              <UiSelect
                v-model="backupMode"
                class="admin-backup-select"
                aria-label="备份导入方式"
                :options="backupModeOptions"
                :disabled="backupBusy"
              />
            </label>
            <div class="admin-setting-actions">
              <button type="button" class="btn btn-secondary btn-sm" :disabled="backupBusy" @click="exportBackup">
                <Download :size="15" />
                导出备份
              </button>
              <label class="btn btn-secondary btn-sm" :class="{ 'is-disabled': backupBusy }">
                <Upload :size="15" />
                导入备份
                <input
                  class="sr-only"
                  type="file"
                  accept=".json,application/json"
                  :disabled="backupBusy"
                  @change="importBackup"
                />
              </label>
            </div>
            <p v-if="backupError" class="form-error" role="alert">{{ backupError }}</p>
          </article>

          <article class="admin-setting-card">
            <div class="admin-setting-head">
              <h2>状态告警</h2>
            </div>
            <p>标签状态进入异常或从异常恢复时，向 Webhook 发送 JSON 事件。</p>
            <form class="admin-setting-form" @submit.prevent="saveAlertWebhook">
              <input
                v-model="alertWebhookInput"
                type="url"
                placeholder="https://example.com/webhook"
                aria-label="状态告警 Webhook URL"
                :disabled="alertSaving"
              />
              <button type="submit" class="btn btn-primary btn-sm" :disabled="alertSaving">
                保存
              </button>
              <button
                type="button"
                class="btn btn-secondary btn-sm"
                :disabled="alertSaving || alertTesting"
                @click="testAlertWebhook"
              >
                <Loader2 v-if="alertTesting" :size="14" class="spin" />
                发送测试
              </button>
            </form>
            <div class="admin-alert-fields">
              <input
                v-model="alertWebhookTokenInput"
                type="password"
                autocomplete="off"
                placeholder="Bearer Token（可选）"
                aria-label="Webhook Bearer Token"
                :disabled="alertSaving"
              />
              <textarea
                v-model="alertWebhookHeadersInput"
                rows="2"
                placeholder="自定义请求头（可选，每行一个：Name: Value）"
                aria-label="Webhook 自定义请求头"
                :disabled="alertSaving"
              ></textarea>
            </div>
            <div class="admin-alert-events" aria-label="触发告警的事件">
              <label><input v-model="alertWebhookEventsInput" type="checkbox" value="tag_down" /> 异常</label>
              <label><input v-model="alertWebhookEventsInput" type="checkbox" value="tag_warning" /> 警告</label>
              <label><input v-model="alertWebhookEventsInput" type="checkbox" value="tag_recovered" /> 恢复</label>
            </div>
            <p v-if="alertError" class="form-error" role="alert">{{ alertError }}</p>
            <div class="admin-alert-log">
              <div class="admin-log-head">
                <span>最近告警事件</span>
                <button type="button" class="field-action" :disabled="alertLogLoading" @click="loadAlertLog">
                  刷新
                </button>
              </div>
              <p v-if="alertLogLoading">正在读取告警记录…</p>
              <p v-else-if="!alertLogEntries.length">暂无记录</p>
              <ul v-else>
                <li v-for="entry in alertLogEntries" :key="`${entry.at}-${entry.event}-${entry.tagId}`">
                  <span>{{ formatTimestamp(entry.at) }}</span>
                  <span>{{ alertEventLabel(entry.event) }}</span>
                  <strong v-if="entry.tagName">{{ entry.tagName }}</strong>
                  <span :class="{ 'is-failed': !entry.ok }">
                    {{ entry.ok ? `成功${entry.status ? ` ${entry.status}` : ''}` : '失败' }}
                  </span>
                </li>
              </ul>
            </div>
          </article>

          <article class="admin-setting-card">
            <div class="admin-setting-head">
              <h2>登录与安全</h2>
            </div>
            <p>修改密码后其他设备上的登录会话会立即失效；退出所有会话会让包括当前设备在内的所有设备下线。</p>
            <form class="admin-password-form" @submit.prevent="changePassword">
              <input
                v-model="currentPassword"
                type="password"
                autocomplete="current-password"
                placeholder="当前密码"
                aria-label="当前密码"
                :disabled="passwordSaving"
              />
              <input
                v-model="newPassword"
                type="password"
                autocomplete="new-password"
                placeholder="新密码（至少 8 位）"
                aria-label="新密码"
                :disabled="passwordSaving"
              />
              <input
                v-model="confirmPassword"
                type="password"
                autocomplete="new-password"
                placeholder="确认新密码"
                aria-label="确认新密码"
                :disabled="passwordSaving"
              />
              <button type="submit" class="btn btn-primary btn-sm" :disabled="passwordSaving">修改密码</button>
            </form>
            <p v-if="passwordError" class="form-error" role="alert">{{ passwordError }}</p>
            <button type="button" class="btn btn-danger btn-sm" :disabled="passwordSaving" @click="logoutAll">
              退出所有会话
            </button>
            <div class="admin-session-panel">
              <div class="admin-log-head">
                <span>活动会话</span>
                <button type="button" class="field-action" :disabled="sessionsLoading" @click="loadSessions">
                  刷新
                </button>
              </div>
              <p v-if="sessionsLoading">正在读取会话…</p>
              <p v-else-if="!sessions.length">暂无会话记录</p>
              <div v-else class="admin-session-list">
                <div v-for="item in sessions" :key="item.id" class="admin-session-item">
                  <div class="admin-session-copy">
                    <strong>
                      {{ sessionDeviceLabel(item.userAgent) }}
                      <span v-if="item.current" class="admin-session-current">当前</span>
                    </strong>
                    <small>登录于 {{ sessionTime(item.createdAt) }} · 最近活动 {{ sessionTime(item.lastSeenAt) }}</small>
                    <small v-if="item.ip">{{ item.ip }}</small>
                  </div>
                  <button
                    v-if="!item.current"
                    type="button"
                    class="btn btn-secondary btn-sm"
                    @click="revokeSession(item)"
                  >
                    退出
                  </button>
                </div>
              </div>
            </div>
          </article>
        </section>
      </template>
      </div>
    </main>

    <TagFormModal
      :open="modalOpen"
      :editing="editingTag"
      :initial-group-id="createInitialGroupId"
      :groups="groups"
      :containers="containerResponse?.containers ?? []"
      :containers-loading="containersLoading"
      :containers-error="containerResponse?.error ?? null"
      :saving="saving"
      :server-error="modalError"
      @close="closeModal"
      @save="saveTag"
    />

    <TagContextMenu
      :open="Boolean(adminTagMenu)"
      :x="adminTagMenu?.x ?? 0"
      :y="adminTagMenu?.y ?? 0"
      :title="adminTagMenu?.tag.name ?? ''"
      :items="adminMenuItems"
      @close="closeAdminTagMenu"
      @select="handleAdminTagMenuSelect"
    />

    <TagStatusHistoryModal
      :open="tagHistoryOpen"
      :tag="tagHistoryTag"
      @close="closeTagHistory"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { RouterLink, useRoute, useRouter } from 'vue-router';
import {
  AlertTriangle,
  ArrowUpRight,
  ArrowLeft,
  Check,
  ChevronRight,
  Clock3,
  Copy,
  Download,
  ExternalLink,
  GripVertical,
  ListChecks,
  Loader2,
  LogOut,
  Pencil,
  PictureInPicture2,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
  UserRound,
  X,
} from '@lucide/vue';
import { api, ApiError } from '../api';
import { syncServerBackground } from '../backgroundSync';
import { useBranding } from '../branding';
import { showToast } from '../toast';
import type {
  AlertEvent,
  AlertLogEntry,
  AuthSession,
  BackupBundle,
  BackupRestoreMode,
  BootstrapResponse,
  ContextMenuItem,
  ContainerOptionsResponse,
  Group,
  LineMode,
  OpenMode,
  SelectOption,
  StatusMode,
  StatusResponse,
  Tag,
  TagMenuAction,
  TagInput,
} from '../types';
import { copyToClipboard, currentTagUrl, formatTimestamp } from '../utils';
import { useTagMenu } from '../useTagMenu';
import { shouldOpenTagExternally } from '../openMode';
import BrandLogo from '../components/BrandLogo.vue';
import TagContextMenu from '../components/TagContextMenu.vue';
import TagFormModal from '../components/TagFormModal.vue';
import TagIcon from '../components/TagIcon.vue';
import TagStatusHistoryModal from '../components/TagStatusHistoryModal.vue';
import ThemeMenu from '../components/ThemeMenu.vue';
import UiSelect from '../components/UiSelect.vue';
import { useSortableDrag } from '../useSortableDrag';

interface AdminSection {
  id: string | null;
  title: string;
  group: Group | null;
  tags: Tag[];
}

const UNGROUPED_SECTION_KEY = '__ungrouped__';

const route = useRoute();
const router = useRouter();
const bootstrap = ref<BootstrapResponse | null>(null);
const status = ref<StatusResponse | null>(null);
const loading = ref(true);
const loadError = ref('');
const pageError = ref('');
const statusError = ref('');
const modalOpen = ref(false);
const editingTag = ref<Tag | null>(null);
const createInitialGroupId = ref<string | null>(null);
const modalError = ref('');
const saving = ref(false);
const orderBusy = ref(false);
const groupBusy = ref(false);
const containersLoading = ref(false);
const containerResponse = ref<ContainerOptionsResponse | null>(null);
const groupListRef = ref<HTMLElement | null>(null);
const newGroupName = ref('');
const newGroupOpenMode = ref<OpenMode>('iframe');
const editingGroupId = ref<string | null>(null);
const editingGroupName = ref('');
const editingGroupOpenMode = ref<OpenMode>('iframe');
const selectionMode = ref(false);
const selectedTagIds = ref<string[]>([]);
const bulkGroupId = ref('');
const bulkBusy = ref(false);
const backupBusy = ref(false);
const backupError = ref('');
const backupMode = ref<BackupRestoreMode>('replace');
const openModeOptions: SelectOption<OpenMode>[] = [
  { value: 'iframe', label: '面板内打开' },
  { value: 'new-window', label: '新窗口打开' },
  { value: 'auto', label: '跨站自动新窗口' },
];
const backupModeOptions: SelectOption<BackupRestoreMode>[] = [
  { value: 'replace', label: '覆盖当前配置' },
  { value: 'merge', label: '合并导入（保留当前设置）' },
];
const alertWebhookInput = ref('');
const alertWebhookTokenInput = ref('');
const alertWebhookHeadersInput = ref('');
const alertWebhookEventsInput = ref<AlertEvent[]>([
  'tag_down',
  'tag_warning',
  'tag_recovered',
]);
const alertSaving = ref(false);
const alertError = ref('');
const alertTesting = ref(false);
const alertLogEntries = ref<AlertLogEntry[]>([]);
const alertLogLoading = ref(false);
const sessions = ref<AuthSession[]>([]);
const sessionsLoading = ref(false);
const currentPassword = ref('');
const newPassword = ref('');
const confirmPassword = ref('');
const passwordSaving = ref(false);
const passwordError = ref('');
const tagHistoryOpen = ref(false);
const tagHistoryTag = ref<Tag | null>(null);
let statusTimer: number | undefined;

const tabs = computed(() => bootstrap.value?.tabs ?? []);
const groups = computed<Group[]>(() => bootstrap.value?.groups ?? []);
const bulkGroupOptions = computed<SelectOption<string>[]>(() => [
  { value: '', label: '未分组' },
  ...groups.value.map((group) => ({ value: group.id, label: group.name })),
]);
const adminSections = computed<AdminSection[]>(() => {
  const tagsByGroup = new Map<string, Tag[]>();
  const ungrouped: Tag[] = [];
  const knownGroupIds = new Set(groups.value.map((group) => group.id));

  for (const tag of tabs.value) {
    if (tag.groupId && knownGroupIds.has(tag.groupId)) {
      const existing = tagsByGroup.get(tag.groupId);
      if (existing) {
        existing.push(tag);
      } else {
        tagsByGroup.set(tag.groupId, [tag]);
      }
    } else {
      ungrouped.push(tag);
    }
  }

  const sections: AdminSection[] = groups.value.map((group) => ({
    id: group.id,
    title: group.name,
    group,
    tags: tagsByGroup.get(group.id) ?? [],
  }));
  if (ungrouped.length) {
    sections.push({ id: null, title: '未分组', group: null, tags: ungrouped });
  }
  return sections;
});

const adminMenuItems: ContextMenuItem[] = [
  { id: 'open', label: '打开', icon: ArrowUpRight },
  { id: 'float', label: '悬浮打开', icon: PictureInPicture2 },
  { id: 'new-window', label: '在新窗口打开', icon: ExternalLink },
  { id: 'copy-link', label: '复制链接', icon: Copy },
  { id: 'edit', label: '编辑标签', icon: Pencil, separatorBefore: true },
  { id: 'delete', label: '删除标签', icon: Trash2, danger: true, separatorBefore: true },
];

const {
  menu: adminTagMenu,
  closeMenu: closeAdminTagMenu,
  onContextMenu: onAdminTagContextMenuRaw,
  onPointerDown: onAdminTagMenuPointerDown,
  onKeydown: onAdminTagKeydown,
} = useTagMenu();

const adminLineMode = computed<LineMode>(
  () => status.value?.lineMode ?? bootstrap.value?.settings.lineMode ?? 'primary',
);
const allSelected = computed(
  () => tabs.value.length > 0 && selectedTagIds.value.length === tabs.value.length,
);

function onAdminTagContextMenu(event: MouseEvent, tag: Tag): void {
  onAdminTagContextMenuRaw(event, tag);
}

function onAdminTagPointerDown(event: PointerEvent, tag: Tag): void {
  const target = event.target as HTMLElement | null;
  if (target?.closest('button, a, input, select, textarea')) {
    return;
  }
  onAdminTagMenuPointerDown(event, tag);
}

function handleAdminTagMenuSelect(action: TagMenuAction): void {
  const tag = adminTagMenu.value?.tag;
  closeAdminTagMenu();
  if (!tag) {
    return;
  }
  if (action === 'open') {
    if (shouldOpenTagExternally(tag, groups.value, adminLineMode.value, window.location.origin)) {
      window.open(currentTagUrl(tag, adminLineMode.value), '_blank', 'noopener,noreferrer');
    } else {
      void router.push({ path: '/', query: { tab: tag.id } });
    }
  } else if (action === 'float') {
    void router.push({ path: '/', query: { float: tag.id } });
  } else if (action === 'new-window') {
    window.open(currentTagUrl(tag, adminLineMode.value), '_blank', 'noopener,noreferrer');
  } else if (action === 'copy-link') {
    const url = currentTagUrl(tag, adminLineMode.value);
    void copyToClipboard(url).then((copied) => {
      showToast(copied ? '已复制标签链接' : '复制链接失败', copied ? 'success' : 'error');
    });
  } else if (action === 'edit') {
    openEdit(tag);
  } else if (action === 'delete') {
    void deleteTag(tag);
  }
}

function toggleSelectionMode(): void {
  selectionMode.value = !selectionMode.value;
  if (!selectionMode.value) {
    selectedTagIds.value = [];
  }
}

function toggleTagSelection(id: string): void {
  selectedTagIds.value = selectedTagIds.value.includes(id)
    ? selectedTagIds.value.filter((item) => item !== id)
    : [...selectedTagIds.value, id];
}

function toggleSelectAll(): void {
  selectedTagIds.value = allSelected.value ? [] : tabs.value.map((tag) => tag.id);
}
const groupSortDisabled = computed(
  () => orderBusy.value || groupBusy.value || editingGroupId.value !== null,
);
const expandedSections = ref<string[]>([]);

function sectionKey(groupId: string | null): string {
  return groupId ?? UNGROUPED_SECTION_KEY;
}

function isSectionExpanded(groupId: string | null): boolean {
  return expandedSections.value.includes(sectionKey(groupId));
}

function toggleSection(groupId: string | null): void {
  const key = sectionKey(groupId);
  expandedSections.value = expandedSections.value.includes(key)
    ? expandedSections.value.filter((item) => item !== key)
    : [...expandedSections.value, key];
}

function expandSection(groupId: string | null): void {
  const key = sectionKey(groupId);
  if (!expandedSections.value.includes(key)) {
    expandedSections.value = [...expandedSections.value, key];
  }
}

function groupTagCount(groupId: string): number {
  return tabs.value.reduce((count, tag) => count + (tag.groupId === groupId ? 1 : 0), 0);
}

function groupNameExists(name: string, excludeId?: string): boolean {
  const normalized = name.toLocaleLowerCase();
  return groups.value.some(
    (group) => group.id !== excludeId && group.name.toLocaleLowerCase() === normalized,
  );
}

const {
  draggingId: draggingTagId,
  overId: overTagId,
  start: startTagDragRaw,
  onKeydown: onTagKeydownRaw,
} = useSortableDrag({
  itemSelector: '[data-tag-sort-id]',
  disabled: () => orderBusy.value || groupBusy.value,
  onReorder: (ids) => reorderTagSubset(ids),
});

function tagListForEvent(event: Event): HTMLElement | null {
  return (
    (event.currentTarget as HTMLElement | null)?.closest<HTMLElement>('[data-tag-list]') ?? null
  );
}

function tagIdsIn(container: HTMLElement): string[] {
  return Array.from(container.querySelectorAll<HTMLElement>('[data-tag-sort-id]'))
    .map((element) => element.dataset.tagSortId)
    .filter((id): id is string => Boolean(id));
}

function beginTagDrag(event: PointerEvent, index: number): void {
  const container = tagListForEvent(event);
  if (!container) {
    return;
  }
  startTagDragRaw(event, index, { container, ids: tagIdsIn(container) });
}

function handleTagSortKeydown(event: KeyboardEvent, index: number): void {
  const container = tagListForEvent(event);
  if (!container) {
    return;
  }
  onTagKeydownRaw(event, index, { container, ids: tagIdsIn(container) });
}

const {
  draggingId: draggingGroupId,
  overId: overGroupId,
  start: startGroupDrag,
  onKeydown: handleGroupSortKeydown,
} = useSortableDrag({
  container: groupListRef,
  ids: () => groups.value.map((group) => group.id),
  itemSelector: '[data-group-sort-id]',
  disabled: () => groupSortDisabled.value,
  onReorder: (ids) => reorderGroupIds(ids),
});

const { branding, setBranding } = useBranding();
const panelTitle = computed(() => branding.panelTitle);
const user = computed(() => bootstrap.value?.user ?? '');
const lineModeLabel = computed(() => {
  const mode = status.value?.lineMode ?? bootstrap.value?.settings.lineMode;
  if (!mode) {
    return '—';
  }
  return mode === 'backup' ? '备用线路' : '主线路';
});

const hostSourceText = computed(() => {
  if (!status.value) {
    return '读取中';
  }
  if (!status.value.system.configured) {
    return '未配置 1Panel';
  }
  if (status.value.system.ok) {
    return '正常';
  }
  if (!status.value.system.error && !status.value.system.updatedAt) {
    return '读取中';
  }
  return status.value.system.stale ? '数据已过期' : '不可用';
});

const hostSourceClass = computed(() => {
  if (!status.value || !status.value.system.configured) {
    return 'is-offline';
  }
  if (status.value.system.ok) {
    return 'is-online';
  }
  return status.value.system.stale ? 'is-stale' : 'is-offline';
});

const containerSourceText = computed(() => {
  if (!status.value) {
    return '读取中';
  }
  if (!status.value.containers.configured) {
    return '未配置 1Panel';
  }
  if (status.value.containers.ok) {
    return `${status.value.containers.running}/${status.value.containers.total} 运行中`;
  }
  if (!status.value.containers.error && !status.value.containers.updatedAt) {
    return '读取中';
  }
  return status.value.containers.stale ? '数据已过期' : '不可用';
});

const containerSourceClass = computed(() => {
  if (!status.value || !status.value.containers.configured) {
    return 'is-offline';
  }
  if (status.value.containers.ok) {
    return 'is-online';
  }
  return status.value.containers.stale ? 'is-stale' : 'is-offline';
});

function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    return error.message;
  }
  return error instanceof Error ? error.message : '未知错误';
}

function statusModeLabel(mode: StatusMode): string {
  switch (mode) {
    case 'onepanel':
      return '1Panel 容器';
    case 'http':
      return 'HTTP 探测';
    default:
      return '不显示状态';
  }
}

async function loadInitial(): Promise<void> {
  loading.value = true;
  loadError.value = '';
  try {
    const response = await api.getBootstrap();
    bootstrap.value = response;
    alertWebhookInput.value = response.settings.alertWebhookUrl ?? '';
    alertWebhookTokenInput.value = response.settings.alertWebhookToken ?? '';
    alertWebhookHeadersInput.value = response.settings.alertWebhookHeaders ?? '';
    alertWebhookEventsInput.value = response.settings.alertWebhookEvents ?? [
      'tag_down',
      'tag_warning',
      'tag_recovered',
    ];
    setBranding({ panelTitle: response.panelTitle, logoUrl: response.logoUrl });
    void syncServerBackground(response.settings.backgroundUrl);
    document.title = `标签管理 · ${response.panelTitle}`;
    try {
      status.value = await api.getStatus();
      statusError.value = '';
    } catch (caught) {
      statusError.value = errorMessage(caught);
    }
  } catch (caught) {
    loadError.value = errorMessage(caught);
  } finally {
    loading.value = false;
  }
  if (!loadError.value) {
    applyEditQuery();
    void loadAlertLog();
    void loadSessions();
  }
}

async function loadAlertLog(): Promise<void> {
  alertLogLoading.value = true;
  try {
    const response = await api.getAlertLog();
    alertLogEntries.value = response.entries;
  } catch {
    // The log is secondary; keep the settings usable if it cannot be loaded.
  } finally {
    alertLogLoading.value = false;
  }
}

async function loadSessions(): Promise<void> {
  sessionsLoading.value = true;
  try {
    const response = await api.getSessions();
    sessions.value = response.sessions;
  } catch {
    // Session metadata is best-effort.
  } finally {
    sessionsLoading.value = false;
  }
}

function sessionDeviceLabel(userAgent: string): string {
  const lower = userAgent.toLowerCase();
  const browser = lower.includes('edg/')
    ? 'Edge'
    : lower.includes('firefox')
      ? 'Firefox'
      : lower.includes('chrome')
        ? 'Chrome'
        : lower.includes('safari')
          ? 'Safari'
          : '浏览器';
  const system = lower.includes('android')
    ? 'Android'
    : lower.includes('iphone') || lower.includes('ipad')
      ? 'iOS'
      : lower.includes('windows')
        ? 'Windows'
        : lower.includes('mac os')
          ? 'macOS'
          : lower.includes('linux')
            ? 'Linux'
            : '未知系统';
  return `${browser} · ${system}`;
}

function sessionTime(timestamp: number): string {
  return formatTimestamp(new Date(timestamp).toISOString());
}

function openTagHistory(tag: Tag): void {
  tagHistoryTag.value = tag;
  tagHistoryOpen.value = true;
}

function closeTagHistory(): void {
  tagHistoryOpen.value = false;
  tagHistoryTag.value = null;
}

function alertEventLabel(event: AlertLogEntry['event']): string {
  if (event === 'tag_down') {
    return '异常';
  }
  if (event === 'tag_warning') {
    return '警告';
  }
  if (event === 'tag_recovered') {
    return '恢复';
  }
  return '测试';
}

async function revokeSession(session: AuthSession): Promise<void> {
  if (session.current) {
    return;
  }
  if (!window.confirm('确定退出该设备的登录会话吗？')) {
    return;
  }
  try {
    await api.revokeSession(session.id);
    await loadSessions();
    showToast('已退出该设备会话', 'success');
  } catch (caught) {
    pageError.value = errorMessage(caught);
  }
}

function applyEditQuery(): void {
  const editId = typeof route.query.edit === 'string' ? route.query.edit : '';
  if (!editId) {
    return;
  }
  const tag = tabs.value.find((item) => item.id === editId);
  if (tag) {
    openEdit(tag);
  }
  const query = { ...route.query };
  delete query.edit;
  void router.replace({ path: '/admin', query });
}

async function refreshStatus(): Promise<void> {
  try {
    status.value = await api.getStatus();
    statusError.value = '';
  } catch (caught) {
    statusError.value = errorMessage(caught);
  }
}

async function loadContainers(): Promise<void> {
  containersLoading.value = true;
  try {
    containerResponse.value = await api.getContainers();
  } catch (caught) {
    containerResponse.value = {
      ok: false,
      error: errorMessage(caught),
      updatedAt: null,
      containers: [],
    };
  } finally {
    containersLoading.value = false;
  }
}

function openCreate(groupId: string | null = null): void {
  editingTag.value = null;
  createInitialGroupId.value = groupId;
  modalError.value = '';
  modalOpen.value = true;
  void loadContainers();
}

function openEdit(tag: Tag): void {
  expandSection(tag.groupId);
  editingTag.value = tag;
  createInitialGroupId.value = null;
  modalError.value = '';
  modalOpen.value = true;
  void loadContainers();
}

function closeModal(): void {
  if (saving.value) {
    return;
  }
  modalOpen.value = false;
  editingTag.value = null;
  createInitialGroupId.value = null;
  modalError.value = '';
}

async function saveTag(input: TagInput): Promise<void> {
  if (saving.value || !bootstrap.value) {
    return;
  }

  saving.value = true;
  modalError.value = '';
  pageError.value = '';
  try {
    if (editingTag.value) {
      const updated = await api.updateTab(editingTag.value.id, input);
      bootstrap.value = {
        ...bootstrap.value,
        tabs: bootstrap.value.tabs.map((tag) => (tag.id === updated.id ? updated : tag)),
      };
      expandSection(updated.groupId);
    } else {
      const created = await api.createTab(input);
      bootstrap.value = {
        ...bootstrap.value,
        tabs: [...bootstrap.value.tabs, created],
      };
      expandSection(created.groupId);
    }
    modalOpen.value = false;
    editingTag.value = null;
    await refreshStatus();
  } catch (caught) {
    modalError.value = errorMessage(caught);
  } finally {
    saving.value = false;
  }
}

async function deleteTag(tag: Tag): Promise<void> {
  if (!window.confirm(`确定删除标签“${tag.name}”吗？该操作不可撤销。`)) {
    return;
  }
  pageError.value = '';
  try {
    await api.deleteTab(tag.id);
    if (bootstrap.value) {
      bootstrap.value = {
        ...bootstrap.value,
        tabs: bootstrap.value.tabs.filter((item) => item.id !== tag.id),
      };
    }
    selectedTagIds.value = selectedTagIds.value.filter((id) => id !== tag.id);
    await refreshStatus();
  } catch (caught) {
    pageError.value = errorMessage(caught);
  }
}

async function applyBulkTabs(
  payload:
    | { action: 'move'; ids: string[]; groupId: string | null }
    | { action: 'delete'; ids: string[] }
    | { action: 'set-status'; ids: string[]; statusMode: 'none' | 'http' },
): Promise<void> {
  if (bulkBusy.value || !bootstrap.value || !payload.ids.length) {
    return;
  }
  bulkBusy.value = true;
  pageError.value = '';
  try {
    const response = await api.batchTabs(payload);
    bootstrap.value = { ...bootstrap.value, tabs: response.tabs };
    selectedTagIds.value = [];
    await refreshStatus();
  } catch (caught) {
    pageError.value = errorMessage(caught);
  } finally {
    bulkBusy.value = false;
  }
}

function bulkMove(): void {
  if (!selectedTagIds.value.length) {
    return;
  }
  const groupId = bulkGroupId.value || null;
  const groupName = groupId
    ? groups.value.find((group) => group.id === groupId)?.name ?? '未知分组'
    : '未分组';
  if (!window.confirm(`将 ${selectedTagIds.value.length} 个标签移动到“${groupName}”？`)) {
    return;
  }
  void applyBulkTabs({ action: 'move', ids: [...selectedTagIds.value], groupId });
}

function bulkSetStatus(statusMode: 'none' | 'http'): void {
  if (!selectedTagIds.value.length) {
    return;
  }
  const label = statusMode === 'http' ? '设为 HTTP 探测' : '关闭状态监测';
  if (!window.confirm(`确定对 ${selectedTagIds.value.length} 个标签执行“${label}”吗？`)) {
    return;
  }
  void applyBulkTabs({ action: 'set-status', ids: [...selectedTagIds.value], statusMode });
}

function bulkDelete(): void {
  if (!selectedTagIds.value.length) {
    return;
  }
  if (
    !window.confirm(`确定删除选中的 ${selectedTagIds.value.length} 个标签吗？该操作不可撤销。`)
  ) {
    return;
  }
  void applyBulkTabs({ action: 'delete', ids: [...selectedTagIds.value] });
}

async function exportBackup(): Promise<void> {
  if (backupBusy.value) {
    return;
  }
  backupBusy.value = true;
  backupError.value = '';
  try {
    const bundle = await api.getBackup();
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `tabquay-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    showToast('备份已导出', 'success');
  } catch (caught) {
    backupError.value = errorMessage(caught);
  } finally {
    backupBusy.value = false;
  }
}

async function importBackup(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) {
    return;
  }
  let parsed: BackupBundle;
  try {
    parsed = JSON.parse(await file.text()) as BackupBundle;
  } catch {
    backupError.value = '备份文件不是有效的 JSON';
    return;
  }
  const backupTabs = parsed.data?.tabs?.length ?? 0;
  const backupGroups = parsed.data?.groups?.length ?? 0;
  const backupIcons = Object.keys(parsed.icons ?? {}).length;
  const modeLabel = backupMode.value === 'merge' ? '合并导入' : '覆盖式恢复';
  const modeDescription =
    backupMode.value === 'merge'
      ? '合并导入会保留当前设置，并用备份中的标签、分组更新或补充当前配置。'
      : '覆盖式恢复会用备份替换当前设置、标签、分组和本地图标。';
  if (
    !window.confirm(
      `${modeLabel}将处理备份中的 ${backupTabs} 个标签、${backupGroups} 个分组、${backupIcons} 个本地图标；当前有 ${tabs.value.length} 个标签、${groups.value.length} 个分组。\n\n${modeDescription}\n\n确定继续吗？`,
    )
  ) {
    return;
  }
  backupBusy.value = true;
  backupError.value = '';
  try {
    await api.restoreBackup(parsed, backupMode.value);
    window.location.reload();
  } catch (caught) {
    backupError.value = errorMessage(caught);
    backupBusy.value = false;
  }
}

async function saveAlertWebhook(): Promise<boolean> {
  if (alertSaving.value) {
    return false;
  }
  alertSaving.value = true;
  alertError.value = '';
  try {
    const response = await api.setAlertWebhook({
      alertWebhookUrl: alertWebhookInput.value.trim(),
      alertWebhookToken: alertWebhookTokenInput.value.trim(),
      alertWebhookHeaders: alertWebhookHeadersInput.value.trim(),
      alertWebhookEvents: [...alertWebhookEventsInput.value],
    });
    if (bootstrap.value) {
      bootstrap.value = {
        ...bootstrap.value,
        settings: { ...bootstrap.value.settings, ...response },
      };
    }
    alertWebhookInput.value = response.alertWebhookUrl;
    alertWebhookTokenInput.value = response.alertWebhookToken;
    alertWebhookHeadersInput.value = response.alertWebhookHeaders;
    alertWebhookEventsInput.value = [...response.alertWebhookEvents];
    showToast('告警设置已保存', 'success');
    return true;
  } catch (caught) {
    alertError.value = errorMessage(caught);
    return false;
  } finally {
    alertSaving.value = false;
  }
}

async function testAlertWebhook(): Promise<void> {
  if (alertTesting.value || alertSaving.value) {
    return;
  }
  alertError.value = '';
  if (!(await saveAlertWebhook())) {
    return;
  }
  alertTesting.value = true;
  try {
    const result = await api.testAlertWebhook();
    if (result.ok) {
      showToast('测试告警已发送', 'success');
    } else {
      alertError.value = result.error ?? '测试告警发送失败';
    }
    await loadAlertLog();
  } catch (caught) {
    alertError.value = errorMessage(caught);
  } finally {
    alertTesting.value = false;
  }
}

async function changePassword(): Promise<void> {
  if (passwordSaving.value) {
    return;
  }
  passwordError.value = '';
  if (newPassword.value.length < 8) {
    passwordError.value = '新密码至少需要 8 个字符';
    return;
  }
  if (newPassword.value !== confirmPassword.value) {
    passwordError.value = '两次输入的新密码不一致';
    return;
  }
  passwordSaving.value = true;
  try {
    await api.changePassword(currentPassword.value, newPassword.value);
    currentPassword.value = '';
    newPassword.value = '';
    confirmPassword.value = '';
    void loadSessions();
    showToast('密码已修改，其他设备上的会话已失效', 'success');
  } catch (caught) {
    passwordError.value = errorMessage(caught);
  } finally {
    passwordSaving.value = false;
  }
}

async function logoutAll(): Promise<void> {
  if (passwordSaving.value) {
    return;
  }
  if (!window.confirm('确定退出所有会话吗？当前设备也需要重新登录。')) {
    return;
  }
  passwordSaving.value = true;
  passwordError.value = '';
  try {
    await api.logoutAll();
    window.location.assign('/login');
  } catch (caught) {
    passwordError.value = errorMessage(caught);
  } finally {
    passwordSaving.value = false;
  }
}

async function reorderTagIds(ids: string[]): Promise<void> {
  if (orderBusy.value || groupBusy.value || !bootstrap.value) {
    return;
  }

  orderBusy.value = true;
  pageError.value = '';
  try {
    const response = await api.reorderTabs(ids);
    if (bootstrap.value) {
      bootstrap.value = { ...bootstrap.value, tabs: response.tabs };
    }
  } catch (caught) {
    pageError.value = errorMessage(caught);
  } finally {
    orderBusy.value = false;
  }
}

async function reorderTagSubset(ids: string[]): Promise<void> {
  if (orderBusy.value || groupBusy.value || !bootstrap.value) {
    return;
  }
  const current = tabs.value;
  const wanted = new Set(ids);
  const byId = new Map(current.map((tag) => [tag.id, tag]));
  const positions: number[] = [];
  for (let index = 0; index < current.length; index += 1) {
    const tag = current[index];
    if (tag && wanted.has(tag.id)) {
      positions.push(index);
    }
  }
  if (positions.length !== ids.length) {
    return;
  }

  const nextTabs = [...current];
  for (let index = 0; index < positions.length; index += 1) {
    const tag = byId.get(ids[index]!);
    if (!tag) {
      return;
    }
    nextTabs[positions[index]!] = tag;
  }
  await reorderTagIds(nextTabs.map((tag) => tag.id));
}

async function reorderGroupIds(ids: string[]): Promise<void> {
  if (orderBusy.value || groupBusy.value || !bootstrap.value) {
    return;
  }

  orderBusy.value = true;
  pageError.value = '';
  try {
    const response = await api.reorderGroups(ids);
    if (bootstrap.value) {
      bootstrap.value = { ...bootstrap.value, groups: response.groups };
    }
  } catch (caught) {
    pageError.value = errorMessage(caught);
  } finally {
    orderBusy.value = false;
  }
}

async function createGroup(): Promise<void> {
  if (groupBusy.value || orderBusy.value) {
    return;
  }
  const name = newGroupName.value.trim();
  if (!name) {
    return;
  }
  if (groupNameExists(name)) {
    pageError.value = '分组名称已存在';
    return;
  }

  groupBusy.value = true;
  pageError.value = '';
  try {
    const group = await api.createGroup(name, newGroupOpenMode.value);
    if (bootstrap.value) {
      bootstrap.value = {
        ...bootstrap.value,
        groups: [...bootstrap.value.groups, group],
      };
    }
    newGroupName.value = '';
    newGroupOpenMode.value = 'iframe';
  } catch (caught) {
    pageError.value = errorMessage(caught);
  } finally {
    groupBusy.value = false;
  }
}

function startGroupEdit(group: Group): void {
  if (groupBusy.value || orderBusy.value) {
    return;
  }
  pageError.value = '';
  editingGroupId.value = group.id;
  editingGroupName.value = group.name;
  editingGroupOpenMode.value = group.openMode ?? 'iframe';
  void nextTick(() => {
    const input = document.querySelector<HTMLInputElement>(`[data-group-edit="${group.id}"]`);
    input?.focus();
    input?.select();
  });
}

function cancelGroupEdit(): void {
  editingGroupId.value = null;
  editingGroupName.value = '';
  editingGroupOpenMode.value = 'iframe';
}

async function saveGroupEdit(group: Group): Promise<void> {
  if (groupBusy.value || orderBusy.value) {
    return;
  }
  const name = editingGroupName.value.trim();
  if (!name) {
    pageError.value = '请输入分组名称';
    return;
  }
  if (name === group.name && editingGroupOpenMode.value === (group.openMode ?? 'iframe')) {
    cancelGroupEdit();
    return;
  }
  if (groupNameExists(name, group.id)) {
    pageError.value = '分组名称已存在';
    return;
  }

  groupBusy.value = true;
  pageError.value = '';
  try {
    const updated = await api.updateGroup(group.id, name, editingGroupOpenMode.value);
    if (bootstrap.value) {
      bootstrap.value = {
        ...bootstrap.value,
        groups: bootstrap.value.groups.map((item) => (item.id === updated.id ? updated : item)),
      };
    }
    cancelGroupEdit();
  } catch (caught) {
    pageError.value = errorMessage(caught);
  } finally {
    groupBusy.value = false;
  }
}

async function deleteGroup(group: Group): Promise<void> {
  if (groupBusy.value || orderBusy.value) {
    return;
  }
  const count = groupTagCount(group.id);
  const message =
    count > 0
      ? `确定删除分组“${group.name}”吗？该分组下的 ${count} 个标签会变成未分组。`
      : `确定删除分组“${group.name}”吗？`;
  if (!window.confirm(message)) {
    return;
  }

  groupBusy.value = true;
  pageError.value = '';
  try {
    await api.deleteGroup(group.id);
    if (bootstrap.value) {
      bootstrap.value = {
        ...bootstrap.value,
        groups: bootstrap.value.groups.filter((item) => item.id !== group.id),
        tabs: bootstrap.value.tabs.map((tag) =>
          tag.groupId === group.id ? { ...tag, groupId: null } : tag,
        ),
      };
    }
    if (editingGroupId.value === group.id) {
      cancelGroupEdit();
    }
    expandedSections.value = expandedSections.value.filter((key) => key !== group.id);
    if (count > 0) {
      expandSection(null);
    }
  } catch (caught) {
    pageError.value = errorMessage(caught);
  } finally {
    groupBusy.value = false;
  }
}

async function logout(): Promise<void> {
  try {
    await api.logout();
    window.location.assign('/login');
  } catch (caught) {
    pageError.value = errorMessage(caught);
  }
}

watch(
  () => branding.panelTitle,
  (title) => {
    document.title = `标签管理 · ${title}`;
  },
  { immediate: true },
);

onMounted(() => {
  void loadInitial();
  statusTimer = window.setInterval(() => {
    if (!document.hidden && !modalOpen.value) {
      void refreshStatus();
    }
  }, 15000);
});

onBeforeUnmount(() => {
  if (statusTimer !== undefined) {
    window.clearInterval(statusTimer);
  }
});
</script>
