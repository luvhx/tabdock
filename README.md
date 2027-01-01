<p align="center"><img src="public/logo.png" width="112" alt="TabQuay logo"></p>

# TabQuay

[![Build and publish multi-arch image](https://github.com/luvhx/tabquay/actions/workflows/container.yml/badge.svg)](https://github.com/luvhx/tabquay/actions/workflows/container.yml)

一个自托管的标签导航面板，主要特性：

- 左侧标签栏 + 右侧 iframe 嵌入，标签支持名称、自定义图标 URL（在线图标库搜索）、主备两个线路 URL；
- 标签页面只保留一条顶栏，状态、刷新和新窗口入口合并到顶栏，iframe 获得更多垂直空间；
- 分组独立于标签管理并支持排序，标签和分组都支持拖拽排序；侧边栏和总览快捷方式按分组展示；
- 侧边栏可以收起为一列图标并调整展开宽度，主题支持跟随系统/浅色/深色、自定义主题色、自定义 Logo 与面板名称、毛玻璃和通过 URL 设置全局背景；
- 弹窗、侧边栏收起、标签切换、页面进入和主题切换带平滑过渡，并遵循系统的减少动效偏好；
- 一个全局的“主线路 / 备用线路”切换，所有标签和 HTTP 探测同时跟随；
- 独立的登录页位于展示页之前，展示页和管理页共用同一个登录状态；
- 总览页默认打开，展示同机 1Panel 的宿主机状态、标签快捷方式和服务状态；
- 每个标签可单独选择状态来源：不显示、1Panel 容器、HTTP 探测（自动使用当前线路 URL）。

预构建镜像发布在 GitHub Container Registry：

- 镜像：`ghcr.io/luvhx/tabquay:latest`
- 架构：`linux/amd64`、`linux/arm64`
- 版本标签在推送 `v*` Git tag 时自动生成，同时更新 `latest`

## 架构

```text
外网浏览器
   │ HTTPS（只访问面板域名）
   ▼
面板页面 / 管理页
   │ 同源 /api/*
   ▼
面板后端（本 Compose 项目）
   │ 内网 HTTP(S) + 1Panel API Key
   ▼
1Panel API（同机，默认 http://host.docker.internal:10086）
```

- 浏览器不直接访问 1Panel API，内网地址不会暴露给外网用户。
- 标签 iframe 仍由浏览器直接加载目标地址：外网访问时，标签的 iframe 地址必须外网可达；只有 1Panel 的状态数据走后端内网代理。
- 面板容器不需要 `privileged`、宿主 `/proc` 挂载或 Docker Socket。

## 快速开始

### 1. 在 1Panel 中准备 API Key

1Panel 2.6.2 中，打开左下角用户菜单 →「API 接口」，启用 API 访问并创建 API Key。

- 官方接口说明：[1Panel API 接口](https://docs.fit2cloud.com/1panel/dev_manual/api_manual)
- 来源 IP 白名单要包含面板容器访问 1Panel 时的来源地址/网段。通常是 Compose 的 Docker 网段；可以在 2.6.2 的 API Key 访问记录中确认实际来源 IP。
- 设置一个合适的有效期。API Key 过期后，系统状态和容器状态会变为不可用；HTTP 探测不受影响。
- API Key 权限较高，请妥善保存；如果当前版本支持子账号或只读角色，建议使用权限最低的账号创建。
- 1Panel 的 API 端口不要直接暴露到公网，只让本机/内网访问。

### 2. 配置环境变量

```bash
cp .env.example .env
```

编辑 `.env`，至少设置：

- `PANEL_PASSWORD`：面板登录密码；
- `SESSION_SECRET`：建议用 `openssl rand -hex 32` 生成；
- `ONEPANEL_BASE_URL`：面板后端访问 1Panel 的内网地址，例如 `http://host.docker.internal:10086`；
- `ONEPANEL_API_KEY`：1Panel API Key；
- `TRUST_PROXY`：反向代理在最前面时保持 `1`。

`.env` 已在 `.gitignore` 中，不要把真实密码和 API Key 提交到仓库。

### 3. 启动

使用预构建多架构镜像：

```bash
docker compose pull
docker compose up -d
```

或者在本机完整构建（修改源码后推荐）：

```bash
docker compose up -d --build
docker compose logs -f panel
```

可以通过 `.env` 中的 `TABQUAY_TAG` 固定版本，例如 `TABQUAY_TAG=2.2.1`。

默认情况下，面板只绑定宿主机的 `127.0.0.1:8090`。如果 1Panel 网站的 OpenResty/Nginx 反向代理在同一台宿主机上，这已经足够。首次验证可以在服务器上执行：

```bash
curl -I http://127.0.0.1:8090/login
```

### 4. 配置 HTTPS 反向代理

面板本身不终止 TLS，外网访问请使用 1Panel 的网站反向代理或 Nginx/Caddy：

- 上游：`http://127.0.0.1:8090`
- 转发 `Host`、`X-Real-IP`、`X-Forwarded-For`、`X-Forwarded-Proto`
- 使用有效 HTTPS 证书
- 建议把 `/admin` 限制在可信来源或登录保护下

Nginx 示例（证书路径按实际情况替换）：

```nginx
server {
    listen 443 ssl http2;
    server_name panel.example.com;

    ssl_certificate     /path/to/fullchain.pem;
    ssl_certificate_key /path/to/privkey.pem;

    location / {
        proxy_pass http://127.0.0.1:8090;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

设置 `TRUST_PROXY=1` 后，面板会按代理转发的客户端 IP 和协议设置登录 Cookie（HTTPS 时带 `Secure`）。如果面板端口直接暴露给公网浏览器，请把 `TRUST_PROXY` 设为 `0`，并强烈建议不要用 HTTP 传输登录密码。

## 登录与访问

- `/login`：独立登录页，未登录访问其他页面会自动跳到这里；
- `/`：展示页，默认打开内置的“总览”，也可以通过 `/?tab=<id>` 直达某个标签；
- `/admin`：标签管理页，**没有单独的管理员密码**，与展示页共用同一个登录会话；
- 默认会话有效期 7 天。修改 `PANEL_PASSWORD` 或更换 `SESSION_SECRET` 后，建议重启服务并重新登录。

## 标签与线路

每个标签支持：

- 名称（必填）、分组（可选，从已配置分组中选择）、图标 URL（可选，加载失败或留空时使用浅色渐变首字母图标）；
- 主线路 URL（必填）、备用线路 URL（可选）；
- 状态来源单选：不显示、1Panel 容器、HTTP 探测。

标签图标：

- 图标 URL 可以直接填写，也可以在编辑弹窗中点击“图标库”搜索并选取；
- 图标库通过 Iconify 聚合，提供 SVG Logos、Simple Icons、Skill Icons、Devicon、Lucide、Tabler、Phosphor、Remix Icon、Material Design Icons、Material Symbols、Font Awesome 等图标集；
- 选中图标后会直接填入 `https://api.iconify.design/...` 在线地址，标签配置不需要上传文件；
- 搜索请求由访问端浏览器直接发往 `api.iconify.design`，需要访问端能够访问外网；图标本身也以在线 URL 形式加载；
- 图标来源及许可由各图标库提供，请遵守对应许可。

全局线路开关位于展示页顶部。切换后：

- 所有已打开/待打开的标签 iframe 都改用对应线路的 URL；
- 所有 HTTP 探测标签立即改用当前线路的 URL 探测；
- 1Panel 容器状态的判定与线路无关；
- 线路选择保存在服务端 `data/config.json` 中，所有访问者共享当前线路。

备用 URL 留空时，备用线路会沿用主 URL。

分组行为：

- 管理页的“分组”区域独立创建、重命名、删除和拖拽排序分组；
- 标签编辑弹窗只从已配置分组中选择，不能直接输入新分组名；留空表示未分组；
- 分组的排序决定侧边栏和总览快捷方式中的分组顺序，空分组不会出现在展示页；
- 标签在管理页按分组折叠展示，默认全部折叠；展开分组后可以拖拽排序组内标签，也可以聚焦拖拽手柄后使用上下方向键移动；
- 拖拽标签时会显示跟随光标的浮层，标签顺序影响组内标签和快捷方式顺序；
- 删除分组后，该分组下的标签变为未分组；
- 旧版配置中的分组名会在启动时自动迁移为独立分组实体，并保留原来的分组顺序和标签归属。

## 侧边栏与主题

登录页、展示页和标签管理页都有“外观与主题”按钮。

侧边栏：

- 顶部按钮可以收起/展开侧边栏；收起后只保留图标列，方便快速切换标签；
- 展开状态下可以拖动侧边栏右边缘调整宽度，聚焦调整条后也可用左右方向键修改；宽度范围 220–380px；
- 收起状态会隐藏分组标题，但保留分组分隔线和标签状态点；
- 鼠标悬停在图标上仍可看到完整标签名和分组名；
- 折叠状态和展开宽度保存在当前浏览器，不影响其他设备；移动端抽屉保持固定宽度。

主题：

- 外观支持“跟随系统 / 浅色 / 深色”；跟随系统时会随系统外观实时切换；
- 毛玻璃默认开启，顶栏、侧边栏、卡片、列表行和弹窗使用大半径模糊、柔和玻璃高光和半透明表面，可在外观设置中关闭；
- 主题色提供青蓝、翡翠、紫罗兰、琥珀、玫瑰、海蓝、樱花预设，也可以使用颜色选择器自定义；
- 主题色会应用到按钮、高亮边框、侧边栏选中态、状态来源徽标和页面光晕；
- 背景图片支持填写 `http://` 或 `https://` 图片 URL，浏览器会直接加载并固定在视口上铺满，不随列表滚动，同时叠加适配当前明暗模式的遮罩；
- 背景图片 URL 保存在服务端 `data/config.json`，所有设备共享；登录后可在“外观与主题”中修改或清除，登录页也会显示已配置的背景；
- 背景图片由访问端浏览器请求，不经过 TabQuay 后端代理；请确保访问端能直接访问该地址，HTTPS 页面建议使用 HTTPS 图片地址；
- Logo URL 和面板名称保存在服务端 `data/config.json`，所有设备共享；登录后可在“外观与主题”的“品牌”区域修改，登录页也会使用公开的品牌设置；
- Logo 支持 `http://`、`https://` 或站内 `/` 开头的图片路径，留空使用默认 Logo；面板名称留空使用服务端默认名称；
- 未在品牌设置中保存面板名称时，使用 `.env` 的 `PANEL_TITLE`，默认值为 `TabQuay`；
- “恢复默认”会恢复外观模式和主题色，并重新开启毛玻璃；背景图片使用背景区域中的“清除”按钮单独清除，品牌设置通过品牌区域单独保存；
- 外观模式、主题色和毛玻璃设置保存在当前浏览器，不会写入 `data/config.json`，也不会同步到其他设备；
- 切换主题不会影响 iframe 内网站自身的配色；
- 首屏会读取浏览器缓存的主题，减少刷新时的闪烁。

## 状态来源

| 选择 | 数据来源 | 说明 |
| --- | --- | --- |
| 不显示 | 无 | 侧边栏和快捷方式不显示状态点 |
| 1Panel 容器 | 1Panel `/api/v2/containers/list` | 容器 `running` 为绿；多个容器需全部运行；1Panel 不可用或容器未找到为灰/未知 |
| HTTP 探测 | 面板后端定时 GET 当前线路 URL | 2xx/3xx 可达；401/403 视为可达但需登录；5xx/超时/连接失败为异常 |

实现细节：

- 系统指标每 5 秒、容器列表每 15 秒、HTTP 探测每 30 秒轮询一次；所有数据由后端缓存；
- 1Panel 不可用时，容器型标签显示“未知”，HTTP 标签仍会继续工作；
- 宿主机直接部署、没有 Docker 容器的服务使用 HTTP 探测。HTTP 探测判断的是 URL 可达性，不等同于 systemd 进程是否存在；
- 容器状态为 `running` 也不代表应用 URL 一定正常；需要区分时可以为该标签选择 HTTP 探测；
- 1Panel 状态通过后端服务端调用获取，不会从浏览器请求 1Panel。

## 1Panel 数据源

- 使用 1Panel 2.6.2 的 v2 API 与 API Key；
- 读取宿主机指标的接口：`GET /api/v2/dashboard/current/all/all` 和 `GET /api/v2/dashboard/base/all/all`；
- 读取容器状态的接口：`POST /api/v2/containers/list`；
- 签名请求头：`1Panel-Timestamp`、`1Panel-Token`，使用官方推荐的 `HMAC-SHA256(API Key, "1panel:" + 时间戳)`；
- 请求由面板后端发出，API Key 不会返回给前端；
- 不做通用反向代理，只调用固定的只读状态接口。

如果 1Panel 使用自签 HTTPS 证书，可以让 Node 信任 CA，而不是关闭证书校验：把 CA 证书挂载到容器，并设置 `NODE_EXTRA_CA_CERTS`。使用 `extra_hosts` 的 `host.docker.internal` 时，请确认 1Panel 在该地址上可达；如果 1Panel 只监听特定网卡，请把 `ONEPANEL_BASE_URL` 改为对应的内网地址。

例如增加一个 `compose.override.yml`：

```yaml
services:
  panel:
    volumes:
      - ./1panel-ca.crt:/etc/ssl/certs/1panel-ca.crt:ro
    environment:
      NODE_EXTRA_CA_CERTS: /etc/ssl/certs/1panel-ca.crt
```

## 数据备份

配置保存在 Docker 命名卷中的 `/app/data/config.json`。备份可以使用：

```bash
docker compose cp panel:/app/data/config.json ./config.backup.json
```

恢复时把文件复制回容器 `/app/data/config.json` 并重启。不要频繁手工编辑该文件；当前服务会在内存中维护配置并原子写入。

`config.json` 的版本为 v2（`groups` + 标签 `groupId` + `settings.backgroundUrl` + `settings.panelTitle` + `settings.logoUrl`）；启动时会自动迁移 v1 配置，旧版文件中缺少背景、品牌字段时按空值处理，由服务端默认值兜底。

## 开发与测试

要求 Node.js 22+（本地开发当前使用 Node 24）。

```bash
npm install
cp .env.example .env
npm run typecheck
npm test
npm run build
npm start
```

前端开发时可开两个终端：

```bash
npm run dev:server
npm run dev:web
```

`vite` 在 `5173` 端口启动，并把 `/api` 代理到本地 `8090`。生产/测试请使用 `npm run build && npm start`，让后端直接托管 `dist/web`。

测试包含：

- 1Panel HMAC 签名和 API 响应解析（本地伪 1Panel HTTP 服务）；
- 线路 URL 解析、HTTP 状态分类、容器状态聚合；
- 配置持久化、排序、删除和线路保存；
- 请求数据校验。

本项目也包含一个用于本地联调的伪 1Panel 接口服务，可按需运行：

```bash
node test/mock-onepanel.mjs
```

## 排错

- **系统状态一直不可用**：检查 `ONEPANEL_BASE_URL` 是否能被面板容器访问、1Panel API 是否启用、API Key 是否过期。2.6.2 的 API Key 访问记录可以查看来源 IP 与失败原因。
- **提示 `source IP not allowed` 或 IP 白名单错误**：白名单填的是面板容器访问 1Panel 时网络层看到的来源 IP，不一定是浏览器/公网 IP；可把 Compose 网络网段加入白名单。
- **容器状态一直未知**：确认标签绑定的是 1Panel 容器列表中的准确名称；宿主机直接部署的服务请改用 HTTP 探测。
- **登录后又被踢回登录页**：如果使用了反向代理，确认转发了 `Host`、`X-Forwarded-For`、`X-Forwarded-Proto`，并设置 `TRUST_PROXY=1`。
- **iframe 白屏**：目标站可能发送了 `X-Frame-Options` / CSP `frame-ancestors`，或者面板为 HTTPS 而目标为 HTTP（混合内容）。请使用“新窗口打开”或调整目标服务。
- **HTTP 标签状态有延迟**：容器列表默认 15 秒、HTTP 探测默认 30 秒刷新一次；可以调整 `CONTAINER_POLL_MS` 和 `HTTP_POLL_MS`。

## 已知限制与安全事项

- 被 `X-Frame-Options` 或 CSP `frame-ancestors` 禁止的网站无法嵌入，面板会提示并提供“新窗口打开”；
- 面板使用 HTTPS 时，iframe 中的 HTTP 页面会被浏览器按混合内容拦截；
- 外网访问时，iframe 的 URL 必须外网可达；面板后端代理 1Panel 状态不等于代理所有标签页面；
- 1Panel API Key 是较高权限凭据，只放在后端；如果不希望面板容器持有它，可以另外加一个只读状态采集器作为隔离层；
- 标签 iframe 和自定义图标由浏览器直接加载外部地址，只添加可信 URL；面板只能保护自己的登录和状态数据，不能替外部站点完成认证；
- HTTP 探测由管理员配置的标签 URL 触发，属于服务端请求能力。只给可信管理员开放管理页，并限制后台的外网访问范围；
- 不提供多用户、角色权限、systemd 进程级探测、通用反向代理或 iframe 跨站登录态修复。
