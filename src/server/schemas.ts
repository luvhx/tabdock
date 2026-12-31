import { z } from 'zod';
import type { LineMode, StatusMode, TagInput } from './types.js';

export function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

export const lineModeSchema: z.ZodType<LineMode> = z.enum(['primary', 'backup']);
export const statusModeSchema: z.ZodType<StatusMode> = z.enum(['none', 'onepanel', 'http']);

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

const nameSchema = z.string().trim().min(1, '请输入名称').max(80, '名称不能超过 80 个字符');
const groupSchema = z.string().trim().max(60, '分组名不能超过 60 个字符').optional().default('');

const containersSchema = z
  .array(z.string().trim().min(1, '容器名不能为空').max(200, '容器名过长'))
  .max(50, '每个标签最多关联 50 个容器');

export const tagInputSchema = z
  .object({
    name: nameSchema,
    group: groupSchema,
    iconUrl: optionalUrl,
    urlPrimary: requiredUrl,
    urlBackup: optionalUrl,
    statusMode: statusModeSchema,
    containers: containersSchema.optional().default([]),
  })
  .strict() satisfies z.ZodType<TagInput>;

export const persistedTagSchema = tagInputSchema.extend({
  id: z.string().min(1),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});

export const panelDataSchema = z
  .object({
    version: z.literal(1),
    settings: z.object({ lineMode: lineModeSchema }).strict(),
    tabs: z.array(persistedTagSchema).max(500),
  })
  .strict();

export const loginSchema = z
  .object({
    username: z.string().trim().min(1, '请输入用户名').max(200),
    password: z.string().min(1, '请输入密码').max(500),
  })
  .strict();

export const lineModeUpdateSchema = z
  .object({
    lineMode: lineModeSchema,
  })
  .strict();

export const reorderSchema = z
  .object({
    ids: z.array(z.string().trim().min(1).max(100)).max(500),
  })
  .strict();
