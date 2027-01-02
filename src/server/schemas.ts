import { z } from 'zod';
import type { LineMode, OpenMode, StatusMode, TagInput, TagOpenMode } from './types.js';

export function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

export function isLocalAssetUrl(value: string): boolean {
  return value.startsWith('/') && !value.startsWith('//');
}

export const lineModeSchema: z.ZodType<LineMode> = z.enum(['primary', 'backup']);
export const statusModeSchema: z.ZodType<StatusMode> = z.enum(['none', 'onepanel', 'http']);
export const openModeSchema: z.ZodType<OpenMode> = z.enum(['iframe', 'new-window', 'auto']);
export const tagOpenModeSchema: z.ZodType<TagOpenMode> = z.enum([
  'inherit',
  'iframe',
  'new-window',
  'auto',
]);

const requiredUrl = z
  .string()
  .trim()
  .min(1, '请输入地址')
  .max(2048, '地址过长')
  .refine(isHttpUrl, '请输入 http:// 或 https:// 开头的地址');

const optionalUrl = z
  .string()
  .trim()
  .max(2048, '地址过长')
  .refine((value) => value === '' || isHttpUrl(value), '请输入 http:// 或 https:// 开头的地址');

const optionalLogoUrl = z
  .string()
  .trim()
  .max(2048, '地址过长')
  .refine(
    (value) => value === '' || isHttpUrl(value) || isLocalAssetUrl(value),
    '请输入 http://、https:// 或 / 开头的图片地址',
  );

const optionalPanelTitle = z.string().trim().max(80, '面板名称不能超过 80 个字符');

const settingsSchema = z
  .object({
    lineMode: lineModeSchema,
    backgroundUrl: optionalUrl.optional().default(''),
    panelTitle: optionalPanelTitle.optional().default(''),
    logoUrl: optionalLogoUrl.optional().default(''),
    alertWebhookUrl: optionalUrl.optional().default(''),
    alertWebhookToken: z.string().max(500, 'Token 过长').optional().default(''),
    alertWebhookHeaders: z.string().max(4000, '自定义请求头过长').optional().default(''),
    alertWebhookEvents: z
      .array(z.enum(['tag_down', 'tag_warning', 'tag_recovered']))
      .max(3)
      .refine((events) => new Set(events).size === events.length, '告警事件存在重复项')
      .optional()
      .default(['tag_down', 'tag_warning', 'tag_recovered']),
  })
  .strict();

const nameSchema = z.string().trim().min(1, '请输入名称').max(80, '名称不能超过 80 个字符');
const groupNameSchema = z
  .string()
  .trim()
  .min(1, '请输入分组名称')
  .max(60, '分组名不能超过 60 个字符');
const legacyGroupSchema = z
  .string()
  .trim()
  .max(60, '分组名不能超过 60 个字符')
  .optional()
  .default('');
const groupIdSchema = z
  .string()
  .trim()
  .min(1, '分组不存在')
  .max(100, '分组标识过长')
  .nullable()
  .optional()
  .default(null);

const containersSchema = z
  .array(z.string().trim().min(1, '容器名不能为空').max(200, '容器名过长'))
  .max(50, '每个标签最多关联 50 个容器');

export const tagInputSchema = z
  .object({
    name: nameSchema,
    groupId: groupIdSchema,
    iconUrl: optionalLogoUrl,
    urlPrimary: requiredUrl,
    urlBackup: optionalUrl,
    statusMode: statusModeSchema,
    containers: containersSchema.optional().default([]),
    openMode: tagOpenModeSchema.optional().default('inherit'),
  })
  .strict() satisfies z.ZodType<TagInput>;

export const persistedTagSchema = tagInputSchema.extend({
  id: z.string().min(1),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});

export const groupInputSchema = z
  .object({
    name: groupNameSchema,
    openMode: openModeSchema.optional(),
  })
  .strict();

const persistedGroupSchema = groupInputSchema.extend({
  id: z.string().min(1).max(100),
  openMode: openModeSchema.optional().default('iframe'),
});

const legacyTagInputSchema = z
  .object({
    name: nameSchema,
    group: legacyGroupSchema,
    iconUrl: optionalLogoUrl,
    urlPrimary: requiredUrl,
    urlBackup: optionalUrl,
    statusMode: statusModeSchema,
    containers: containersSchema.optional().default([]),
    openMode: tagOpenModeSchema.optional().default('inherit'),
  })
  .strict();

const legacyPersistedTagSchema = legacyTagInputSchema.extend({
  id: z.string().min(1),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});

export const panelDataSchema = z
  .object({
    version: z.literal(2),
    settings: settingsSchema,
    groups: z.array(persistedGroupSchema).max(200),
    tabs: z.array(persistedTagSchema).max(500),
  })
  .strict();

export const legacyPanelDataSchema = z
  .object({
    version: z.literal(1),
    settings: settingsSchema,
    tabs: z.array(legacyPersistedTagSchema).max(500),
  })
  .strict();

export const loginSchema = z
  .object({
    username: z.string().trim().min(1, '请输入用户名').max(200),
    password: z.string().min(1, '请输入密码').max(500),
  })
  .strict();

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, '请输入当前密码').max(500, '密码过长'),
    newPassword: z
      .string()
      .min(8, '新密码至少需要 8 个字符')
      .max(500, '密码过长'),
  })
  .strict();

export const lineModeUpdateSchema = z
  .object({
    lineMode: lineModeSchema,
  })
  .strict();

export const backgroundUpdateSchema = z
  .object({
    backgroundUrl: optionalUrl,
  })
  .strict();

export const brandingUpdateSchema = z
  .object({
    panelTitle: optionalPanelTitle,
    logoUrl: optionalLogoUrl,
  })
  .strict();

export const alertUpdateSchema = z
  .object({
    alertWebhookUrl: optionalUrl,
    alertWebhookToken: z.string().max(500, 'Token 过长').optional().default(''),
    alertWebhookHeaders: z.string().max(4000, '自定义请求头过长').optional().default(''),
    alertWebhookEvents: z
      .array(z.enum(['tag_down', 'tag_warning', 'tag_recovered']))
      .max(3)
      .refine((events) => new Set(events).size === events.length, '告警事件存在重复项')
      .optional()
      .default(['tag_down', 'tag_warning', 'tag_recovered']),
  })
  .strict();

export const reorderSchema = z
  .object({
    ids: z.array(z.string().trim().min(1).max(100)).max(500),
  })
  .strict();

export const groupReorderSchema = z
  .object({
    ids: z.array(z.string().trim().min(1).max(100)).max(200),
  })
  .strict();

const batchTagIdsSchema = z
  .array(z.string().trim().min(1, '标签标识不能为空').max(100))
  .min(1, '请至少选择一个标签')
  .max(500, '一次最多操作 500 个标签')
  .refine((ids) => new Set(ids).size === ids.length, '标签列表中包含重复项');

export const batchTagActionSchema = z.discriminatedUnion('action', [
  z
    .object({
      action: z.literal('move'),
      ids: batchTagIdsSchema,
      groupId: groupIdSchema,
    })
    .strict(),
  z
    .object({
      action: z.literal('delete'),
      ids: batchTagIdsSchema,
    })
    .strict(),
  z
    .object({
      action: z.literal('set-status'),
      ids: batchTagIdsSchema,
      statusMode: z.enum(['none', 'http']),
    })
    .strict(),
]);

export const backupBundleSchema = z
  .object({
    format: z.literal('tabquay-backup'),
    version: z.literal(1),
    exportedAt: z.string(),
    data: panelDataSchema,
    icons: z.record(z.string(), z.string()).optional().default({}),
  })
  .strict();

export const backupRestoreSchema = z
  .object({
    bundle: backupBundleSchema,
    mode: z.enum(['replace', 'merge']).default('replace'),
  })
  .strict();
