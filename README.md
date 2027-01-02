<p align="center"><img src="public/logo.png" width="112" alt="TabQuay logo"></p>

# TabQuay

[![Build and publish multi-arch image](https://github.com/luvhx/tabquay/actions/workflows/container.yml/badge.svg)](https://github.com/luvhx/tabquay/actions/workflows/container.yml)

TabQuay 是一个自托管的标签导航面板：左侧分组侧边栏，右侧 iframe 展示，把 NAS、家庭影院、Web 工具和其他内网服务集中到一个入口；同时可以通过 1Panel 状态接口展示宿主机指标、容器状态，并为每个标签配置主备线路和状态来源。

## 界面预览

![总览](docs/screenshots/overview.png)

| 标签右键菜单 | 悬浮窗口（可同时打开多个） |
| --- | --- |
| ![标签右键菜单](docs/screenshots/context-menu.png) | ![悬浮窗口](docs/screenshots/floating-windows.png) |

## 主要特性

- 标签支持名称、自定义图标 URL、主备两个线路 URL；
- 分组独立于标签管理并支持拖拽排序；标签和分组都可以拖拽排序，侧边栏和总览快捷方式按分组展示；
- 标签编辑页可搜索 Iconify 与 Dashboard Icons 图标库，选择图标后自动填入在线图标 URL；
- 标签支持上传本地图标或从标签 URL 获取图标，图标文件保存在服务端并持久化；
- 浏览器前进/后退会切换已访问过的标签页，而不是直接离开面板；
- 检测到目标页面禁止 iframe 嵌入时，会显示明确提示，并提供新窗口打开和重新检测；
- 面板与标签页面不在同一站点时，会提示 iframe 中可能无法保存登录 Cookie，并提供新窗口打开；
- 标签和分组可配置“面板内打开 / 新窗口打开 / 跨站自动新窗口”；
- 侧栏、总览快捷方式和管理页标签支持右键菜单和触屏长按菜单；桌面端可拖动侧栏标签创建多个可拖动的悬浮窗口；
- 支持标签快速搜索与命令面板（`Ctrl/Cmd+K`）、记住上次标签和最近使用标签；
- 管理页支持多选批量操作，以及完整配置和本地图标的导出与恢复；
- 备份导入前显示数量确认，支持覆盖式恢复和合并导入；
- 管理页支持基于状态的标签可用性历史、告警事件日志和按事件类型筛选；
- 管理页支持查看活动会话、单独退出其他设备会话和退出全部会话；
- 侧栏分组可折叠，常用标签可固定到顶部；支持 `Ctrl+Shift+1…9` 和 `Ctrl+Shift+←/→` 切换标签；
- 支持 PWA 清单、安装图标和离线应用外壳；
- 可保存悬浮窗口位置和大小，支持移动端顶部栏滑动切换标签、触摸拖动和缩放悬浮窗口；
- 总览页展示 24 小时状态历史，支持 Webhook 状态告警；
- 支持在管理页修改登录密码、使其他设备会话失效和退出所有会话；
- 全局“主线路 / 备用线路”切换，所有标签、iframe 和 HTTP 探测同时跟随；
- 总览页展示同机 1Panel 的宿主机状态、容器状态、标签快捷方式和服务状态；
- 支持自定义 Logo URL、全局面板名称、全局背景图片、主题色、明暗模式、毛玻璃和可调节宽度的侧边栏；
- 独立登录页位于展示页之前，展示页和管理页共用同一个登录状态；
- 面板容器不需要特权模式、宿主 `/proc` 挂载或 Docker Socket，只向后端暴露固定的 1Panel 只读状态接口。

预构建镜像：

- 镜像：`ghcr.io/luvhx/tabquay:latest`
- 架构：`linux/amd64`、`linux/arm64`
- 推送 `v*` tag 时自动构建版本标签并更新 `latest`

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

- 浏览器不直接访问 1Panel API，内网地址和 API Key 不会暴露给外网用户；
- 标签 iframe 仍由浏览器直接加载目标地址：外网访问时，目标地址必须外网可达；
- 1Panel 只用于状态读取，面板后端不做通用反向代理。

## 部署方式

先准备 `.env` 文件：

```bash
curl -fsSL https://raw.githubusercontent.com/luvhx/tabquay/main/.env.example -o .env
```

如果已经克隆了仓库，也可以直接复制：

```bash
cp .env.example .env
```

编辑 `.env`，至少设置：

- `PANEL_PASSWORD`：面板登录密码；
- `SESSION_SECRET`：用 `openssl rand -hex 32` 生成；
- `ONEPANEL_BASE_URL`：面板后端访问 1Panel 的内网地址，例如 `http://host.docker.internal:10086`；不需要 1Panel 状态时留空；
- `ONEPANEL_API_KEY`：1Panel API Key；不需要 1Panel 状态时留空；
- `TRUST_PROXY`：反向代理在最前面时保持 `1`。

`.env` 已在 `.gitignore` 中，不要把真实密码和 API Key 提交到仓库。

### 方式一：Docker Compose（预构建镜像，推荐）

在存放 `.env` 的目录创建 `docker-compose.yml`：

```yaml
services:
  panel:
    image: ghcr.io/luvhx/tabquay:${TABQUAY_TAG:-latest}
    container_name: tabquay
    restart: unless-stopped
    env_file:
      - .env
    ports:
      - "${PANEL_BIND_IP:-127.0.0.1}:${PANEL_PORT:-8090}:8090"
    extra_hosts:
      - "host.docker.internal:host-gateway"
    volumes:
      - panel-data:/app/data
    security_opt:
      - no-new-privileges:true
    environment:
      HOST: "0.0.0.0"
      PORT: "8090"

volumes:
  panel-data:
```

启动：

```bash
docker compose pull
docker compose up -d
```

默认只监听宿主机 `127.0.0.1:8090`。首次验证：

```bash
curl -I http://127.0.0.1:8090/login
```

固定版本可在 `.env` 中设置：

```env
TABQUAY_TAG=2.12.0
```

如果从仓库自带的 Compose 迁移，保留原来的项目目录或继续使用同一个数据卷名称，避免 `/app/data` 配置和本地图标丢失。

### 方式二：Docker Run

```bash
docker run -d --name tabquay \
  --restart unless-stopped \
  --env-file .env \
  -p 127.0.0.1:8090:8090 \
  --add-host host.docker.internal:host-gateway \
  --security-opt no-new-privileges:true \
  -v panel-data:/app/data \
  ghcr.io/luvhx/tabquay:latest
```

- 固定版本时把 `latest` 改为 `2.12.0` 或具体镜像 digest；
- 端口映射的左侧是宿主机端口，右侧是容器端口；
- Linux 上使用 `--add-host` 让容器内的 `host.docker.internal` 指向宿主机；Windows/macOS Docker Desktop 可以直接使用该主机名；
- 如果 `.env` 中修改了 `PANEL_PORT`，同步修改 `-p` 左侧端口；
- 数据卷 `panel-data` 保存配置和本地图标，更新镜像时不会丢失。

### 方式三：Docker Compose 本地构建

```bash
git clone https://github.com/luvhx/tabquay.git
cd tabquay
cp .env.example .env
# 编辑 .env
docker compose up -d --build
docker compose logs -f panel
```

仓库自带的 `docker-compose.yml` 使用 `build: .` 本地构建，适合修改源码或想自行编译镜像的情况。需要 Docker 和 Docker Compose。

### 方式四：Node.js 直接运行

要求 Node.js 22+：

```bash
git clone https://github.com/luvhx/tabquay.git
cd tabquay
cp .env.example .env
# 编辑 .env
npm ci
npm run build
set -a
. ./.env
set +a
NODE_ENV=production HOST=0.0.0.0 PORT=8090 npm start
```

- 直接运行 Node 时，应用不会自动读取 `.env`，需要像上面一样导入环境变量，或由 systemd、supervisor 注入；
- `DATA_DIR` 默认是项目下的 `data/`，可通过环境变量指定；
- 生产环境建议使用 systemd 或其他进程管理器托管 `npm start`。

### 环境变量

常用变量：

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `PANEL_TITLE` | `TabQuay` | 默认面板名称；在“外观与主题 → 站点标识”保存后以界面设置为准 |
| `PANEL_USERNAME` | `admin` | 登录用户名 |
| `PANEL_PASSWORD` / `PANEL_PASSWORD_FILE` | 无 | 首次启动或重置时的登录密码；页面修改后以 `data/auth.json` 哈希为准 |
| `SESSION_SECRET` / `SESSION_SECRET_FILE` | 自动生成 | 会话签名密钥；更换后现有会话失效 |
| `TRUST_PROXY` | `0` | 位于反向代理之后时设为 `1` |
| `PANEL_BIND_IP` | `127.0.0.1` | 宿主机监听地址；Compose 使用 |
| `PANEL_PORT` | `8090` | 宿主机端口；Compose 使用 |
| `TABQUAY_TAG` | `latest` | Compose 拉取镜像时使用的标签 |
| `ONEPANEL_BASE_URL` | 空 | 1Panel 内网地址，不要附加 `/api/v2` |
| `ONEPANEL_API_KEY` | 空 | 1Panel API Key；留空或保持占位符时禁用 1Panel 状态 |
| `ONEPANEL_TIMEOUT_MS` | `6000` | 1Panel 请求超时 |
| `SYSTEM_POLL_MS` | `5000` | 系统指标轮询间隔 |
| `CONTAINER_POLL_MS` | `15000` | 容器列表轮询间隔 |
| `HTTP_POLL_MS` | `30000` | HTTP 探测轮询间隔 |
| `NODE_EXTRA_CA_CERTS` | 无 | 1Panel 使用自签 HTTPS 时挂载 CA 的路径 |

### HTTPS 反向代理

面板本身不终止 TLS，外网访问请使用 1Panel 的网站反向代理或 Nginx/Caddy：

- 上游：`http://127.0.0.1:8090`
- 转发 `Host`、`X-Real-IP`、`X-Forwarded-For`、`X-Forwarded-Proto`
- 使用有效 HTTPS 证书
- 建议把 `/admin` 限制在可信来源或登录保护下

Nginx 示例：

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

`TRUST_PROXY=1` 时，面板会按代理转发的客户端 IP 和协议设置登录 Cookie（HTTPS 时带 `Secure`）。如果面板端口直接暴露给公网浏览器，请把 `TRUST_PROXY` 设为 `0`，并避免用 HTTP 传输登录密码。

## 使用说明

### 登录与路由

- `/login`：独立登录页，未登录访问其他页面会自动跳转到这里；
- `/`：展示页，默认打开内置总览，也可以通过 `/?tab=<id>` 直达某个标签；
- `/admin`：标签管理页，没有单独的管理员密码，与展示页共用登录会话；
- 默认会话有效期 7 天；修改 `SESSION_SECRET` 后需要重新登录；在管理页修改密码后其他设备会话失效，当前设备保持登录。
- 登录后可在管理页“登录与安全”修改密码、查看活动会话并单独退出其他设备；密码哈希保存在 `data/auth.json`，此后 `PANEL_PASSWORD` 只作为首次启动或删除 `auth.json` 后的重置值。

登录页会读取服务端公开的站点标识设置，显示自定义 Logo 和面板名称；站点标识修改入口只在登录后显示。

### 标签、图标和分组

每个标签支持以下设置：

- 名称（必填）；
- 分组（可选；编辑标签时只能选择已有分组，留空表示未分组）；
- 图标 URL（可选；配置后按原图比例透明显示，加载失败或留空时显示浅色渐变首字母图标）；
- 主线路 URL（必填）、备用线路 URL（可选；留空时沿用主线路）；
- 状态来源：不显示、1Panel 容器、HTTP 探测。
- 打开方式：跟随分组、在面板内打开、始终在新窗口打开、跨站时自动新窗口。

图标 URL 可以直接填写，也可以在标签编辑弹窗中点击“图标库”搜索并选取：

- Iconify：SVG Logos、Simple Icons、Skill Icons、Devicon、Lucide、Tabler、Phosphor、Remix Icon、Material Design Icons、Material Symbols、Font Awesome 等；
- Dashboard Icons：面向自托管应用和服务的图标集；
- 选中后直接填入对应的 Iconify 或 Dashboard Icons 在线地址，不需要上传文件；
- 搜索由面板后端代理请求 Iconify 和 Dashboard Icons 并缓存，需要服务器能够访问外网；
- 已识别的 Iconify / Dashboard Icons 图标在面板内通过同源缓存代理显示；自定义外部图标 URL 仍由浏览器直接加载；
- 图标来源与许可由各图标库提供，请遵守对应许可。

本地图标：

- 点击“上传本地图标”可以选择 SVG、PNG、JPEG、WebP、ICO 或 GIF 文件，单个文件不超过 2MB；
- 点击“从标签 URL 获取”会请求当前主线路 URL，从页面 `<link rel="icon">` 或常见的 `/apple-touch-icon.png`、`/favicon.ico` 中提取图标；如果 URL 本身就是图片也会直接保存；目标站点需要登录或无法被服务器访问时可能获取失败；
- 如果找到多个可用图标，会显示候选图标列表，选择后才保存；只有一个可用图标时直接保存；
- 文件保存在服务端 `/app/data/icons/`，重启后仍然保留；
- 标签编辑的图标库中可以切换到“本地图标”分组，选择之前上传或获取的图标；
- 本地图标引用使用 `/api/public/icons/local/<文件名>`，配置保存在 `data/config.json`，所有设备共享。
- 替换标签图标或删除标签后，如果旧本地图标不再被任何标签或站点标识使用，会自动删除；仍被其他标签共享的图标会保留；
- 本地图标分组提供“清理未使用”按钮，可删除未被任何标签或站点标识引用的本地图标；当前正在编辑的标签图标会被保留；
- 如果图标文件仍残留在 `/app/data/icons/`，也可以通过清理按钮或手动删除。

分组行为：

- 管理页独立创建、重命名、删除和拖拽排序分组；
- 分组可设置默认打开方式（面板内 / 新窗口 / 跨站自动新窗口），标签设为“跟随分组”时继承该设置；
- 管理页支持多选标签后批量移动到分组、批量删除、批量设为 HTTP 探测或关闭状态监测；
- 管理页每个分组标题栏提供添加标签按钮，创建标签时会自动选中该分组；
- 分组顺序决定侧边栏和总览快捷方式中的顺序，空分组不会出现在展示页；
- 标签在管理页按分组折叠展示，默认全部折叠；展开后可以拖拽排序，也可以聚焦拖拽手柄后用上下方向键移动；
- 删除分组后，该分组下的标签变为未分组；
- 旧版配置中按标签保存的分组名会在启动时迁移为独立分组，并保留分组顺序和标签归属。

### 标签菜单、拖动与悬浮窗口

- 桌面端在侧栏、总览快捷方式或管理页标签上点击右键打开标签菜单；触屏端长按约 0.5 秒打开同一菜单，移动超过一定距离或滚动会取消长按；
- 菜单包含打开、悬浮打开、在新窗口打开、复制链接、编辑标签；管理页标签额外提供删除标签；
- 侧栏标签菜单额外支持“固定到顶部 / 取消固定”；固定标签显示在侧栏顶部“已固定”分组；
- 从侧栏或总览快捷方式选择“编辑标签”时，直接在当前页面弹出编辑窗口，不跳转到管理页；
- 侧栏标签区的“+”按钮和空状态“添加第一个标签”会直接打开新建标签窗口，不跳转到管理页；
- 桌面端按住侧栏标签拖动，拖动时只显示标签卡片，不加载实时页面预览；拖到主内容区域松手后创建悬浮窗口；
- 触屏端不支持直接拖动，使用长按菜单中的“悬浮打开”；
- 可同时打开多个悬浮窗口，最多 8 个；同一标签再次打开会聚焦已有窗口；
- 点击悬浮窗口内容区域或标题栏都可以将该窗口置顶；
- 悬浮窗口支持拖动、调整大小、刷新、最小化到顶栏、在新窗口打开和关闭，内部页面同样会执行嵌入检测；
- 最小化后的窗口保留在顶栏，点击顶栏标签恢复；窗口较多时顶栏标签会自动换行显示；

- 在“外观与主题”中开启“记住悬浮窗口”后，刷新页面会恢复已打开的悬浮窗口位置、大小和最小化状态；关闭后刷新不恢复悬浮窗口；
- 移动端可在顶部栏左右滑动切换上一个或下一个标签；悬浮窗口标题栏支持触摸拖动，右下角支持触摸缩放；
- 管理页的右键菜单同样支持打开、悬浮打开、复制链接、编辑和删除；
- 总览页默认显示 CPU、内存、负载和运行时间摘要，网络、磁盘和状态历史通过“展开详细指标”查看；
- 总览快捷方式卡片的右侧箭头表示“打开到当前面板”，不使用外部链接图标。
- 侧栏分组标题可点击折叠或展开，折叠状态保存在当前浏览器。

### 快速搜索、最近使用和上次标签

- 按 `Ctrl/Cmd+K` 或点击顶部搜索按钮打开命令面板；
- 可按标签名称、分组和 URL 搜索标签，也可执行“打开总览、管理标签、新建标签、刷新当前页面和状态”命令；
- 标签结果按 `Enter` 打开，`Ctrl/Cmd+Enter` 悬浮打开，`Alt+Enter` 编辑；
- 侧栏顶部会显示“最近使用”分组；当前浏览器刷新后会自动恢复上次打开的标签，切换到总览后刷新仍保持总览。

### 跨站登录提示

- 面板会比较当前页面与标签主/备线路地址的站点；如果不在同一站点，会在页面右下方弹出跨站登录提示，不挤占内容区域；
- 提示说明在 iframe 中可能出现登录后跳回登录页或密码错误，并提供“在新窗口打开”按钮；
- 提示可以关闭，关闭状态在当前浏览器会话内按标签和目标站点记住；
- 关闭提示或修改为同站线路后不会影响标签正常加载。

### 页面嵌入检测

切换到标签时，服务端会检查目标 URL 的 `X-Frame-Options` 和 `Content-Security-Policy` 的 `frame-ancestors`，并跟随 HTTP 重定向和页面的 meta refresh：

- 如果目标站点禁止当前面板嵌入，标签区域会显示禁止嵌入提示、拦截原因，以及“在新窗口打开”和“重新检测”按钮；
- 如果被检查的 URL 在根页面后通过 meta refresh 跳转到登录页，会继续检查最终页面的响应头；
- 检测结果缓存 5 分钟；“重新检测”会强制刷新检查结果；
- 页面返回 401 Basic Auth 或连接失败不属于禁止嵌入，不会显示该提示；
- 修改目标站点的反向代理响应头后，点击“重新检测”即可刷新 iframe。

### 线路与状态

全局线路开关位于展示页顶部。切换后：

- 已打开或待打开的标签 iframe 改用对应线路 URL；
- HTTP 探测标签立即改用当前线路 URL；
- 1Panel 容器状态判定与线路无关；
- 线路选择保存在服务端 `data/config.json`，所有访问者共享。

状态来源：

| 选择 | 数据来源 | 说明 |
| --- | --- | --- |
| 不显示 | 无 | 不显示状态点 |
| 1Panel 容器 | 1Panel `/api/v2/containers/list` | 容器 `running` 为绿；多个容器需全部运行；1Panel 不可用或容器未找到为未知 |
| HTTP 探测 | 面板后端定时 GET 当前线路 URL | 2xx/3xx 可达；401/403 视为可达但需登录；5xx/超时/连接失败为异常 |

系统指标默认每 5 秒、容器列表每 15 秒、HTTP 探测每 30 秒刷新一次，所有数据由后端缓存。1Panel 不可用时，容器型标签显示未知，HTTP 标签仍会继续工作。

### 状态历史与 Webhook 告警

- 总览页展示最近 24 小时的 CPU 使用率、内存使用率和 1 分钟负载曲线，每分钟采样一次；
- 历史数据保存在 `data/status-history.json`，重启后继续保留；
- 管理页每个标签提供“状态历史”按钮，可查看最近 24 小时的状态变化、可用率、异常时长和最近一次异常；
- 标签状态历史保存在 `data/tag-history.json`；
- 在管理页“状态告警”中填写 Webhook URL 后，标签状态进入异常或从异常恢复时会向该地址发送 `POST` JSON；
- 支持 Bearer Token、自定义请求头，以及按异常、警告、恢复筛选触发事件；
- 支持“发送测试”并查看最近告警事件记录，告警记录保存在 `data/alert-log.json`；
- 事件类型包括 `tag_down`、`tag_warning` 和 `tag_recovered`，请求体包含事件、时间、面板名称以及标签状态详情；
- Webhook 发送失败会写入服务端日志，不会阻塞状态轮询。

### 外观、站点标识与侧边栏

登录页、展示页和管理页都有“外观与主题”设置。

侧边栏：

- 顶部按钮可以收起/展开；收起后只保留图标列；
- 分组标题可折叠/展开；标签右键菜单可固定到顶部；
- 快捷键：`Ctrl+Shift+1…9` 打开排序后的前 9 个标签，`Ctrl+Shift+←/→` 切换上一个/下一个标签；
- 展开时可以拖动右边缘调整宽度，聚焦调整条后也可用左右方向键修改，范围 `196–320px`，默认 `232px`；
- 折叠状态和宽度保存在当前浏览器，不影响其他设备；
- 移动端使用抽屉，宽度固定。

主题和站点标识：

- 外观模式支持“跟随系统 / 浅色 / 深色”；
- 主题色提供青蓝、翡翠、紫罗兰、琥珀、玫瑰、海蓝、樱花预设，也可以自定义颜色；
- 毛玻璃默认开启，可在“外观与主题”中关闭；
- 背景图片支持填写 `http://` 或 `https://` 图片 URL，由访问端浏览器直接加载，不经过面板后端代理；
- 图片 API 背景会在每次页面加载时自动附加缓存参数；带签名参数的 URL 不会追加参数，避免破坏签名；
- “记住悬浮窗口”开关保存在当前浏览器，控制刷新后是否恢复悬浮窗口；
- Logo URL 和面板名称保存在服务端 `data/config.json`，所有设备共享；登录后可在“外观与主题 → 站点标识”修改；
- Logo 支持 `http://`、`https://` 或站内 `/` 开头的路径，留空使用默认 Logo；面板名称留空使用 `PANEL_TITLE` 环境变量；
- 背景图片 URL 也保存在服务端配置中，所有设备共享；背景和站点标识修改仅在登录后开放；
- “恢复默认”只恢复外观模式、主题色和毛玻璃，不会清除背景或站点标识设置；
- 外观模式、主题色、毛玻璃、侧边栏折叠状态和宽度保存在当前浏览器，不会同步到其他设备。
- 支持 PWA 清单和离线应用外壳，静态资源由 Service Worker 缓存，API 始终走网络。

## 1Panel 集成

### 准备 API Key

1Panel 2.6.2 中，打开左下角用户菜单 →「API 接口」，启用 API 访问并创建 API Key。

- 官方接口说明：[1Panel API 接口](https://docs.fit2cloud.com/1panel/dev_manual/api_manual)
- 来源 IP 白名单要包含面板容器访问 1Panel 时的来源地址或网段，通常是 Compose 的 Docker 网段；可以在 2.6.2 的 API Key 访问记录中确认来源 IP；
- 设置合适的有效期；API Key 过期后，系统状态和容器状态会变为不可用，HTTP 探测不受影响；
- API Key 权限较高，请妥善保存；如支持子账号或只读角色，建议使用最低权限账号创建；
- 1Panel API 端口不要直接暴露到公网，只让本机或内网访问。

### 请求方式

- 使用 1Panel 2.6.2 的 v2 API 和 API Key；
- 宿主机指标：`GET /api/v2/dashboard/current/all/all` 和 `GET /api/v2/dashboard/base/all/all`；
- 容器状态：`POST /api/v2/containers/list`；
- 签名请求头：`1Panel-Timestamp`、`1Panel-Token`，使用 `HMAC-SHA256(API Key, "1panel:" + 时间戳)`；
- 请求由面板后端发出，API Key 不会返回给前端。

如果 1Panel 使用自签 HTTPS 证书，可以让 Node 信任 CA，而不是关闭证书校验。增加一个 `compose.override.yml`：

```yaml
services:
  panel:
    volumes:
      - ./1panel-ca.crt:/etc/ssl/certs/1panel-ca.crt:ro
    environment:
      NODE_EXTRA_CA_CERTS: /etc/ssl/certs/1panel-ca.crt
```

使用 `host.docker.internal` 时，请确认 1Panel 在该地址上可达；如果 1Panel 只监听特定网卡，请把 `ONEPANEL_BASE_URL` 改为对应的内网地址。

## 数据与备份

配置保存在 Docker 命名卷中的 `/app/data/config.json`，本地图标保存在 `/app/data/icons/`。登录密码哈希保存在 `/app/data/auth.json`，会话记录保存在 `/app/data/sessions.json`，状态历史保存在 `/app/data/status-history.json`，标签状态历史保存在 `/app/data/tag-history.json`，告警记录保存在 `/app/data/alert-log.json`。

管理页“备份与恢复”可以导出包含标签、分组、设置和本地图标的 JSON 文件。导入前会显示备份与当前配置的标签、分组和图标数量，并可选择：

- 覆盖式恢复：替换设置、标签、分组和本地图标；
- 合并导入：保留当前设置，用备份中的标签和分组更新或补充当前配置。

登录凭据、会话、状态历史和告警日志不包含在备份中；恢复后会刷新管理页。

也可以手工复制数据文件：

```bash
docker compose cp panel:/app/data/config.json ./config.backup.json
docker compose cp panel:/app/data/icons ./icons.backup
```

恢复时把配置和图标文件夹复制回容器 `/app/data/` 并重启。不要频繁手工编辑配置文件；服务会在内存中维护配置并原子写入。

配置当前为 v2：

- `groups` 和标签的 `groupId`；
- `settings.lineMode`、`settings.backgroundUrl`；
- `settings.panelTitle`、`settings.logoUrl`。
- `settings.alertWebhookUrl`；
- `settings.alertWebhookToken`、`settings.alertWebhookHeaders`、`settings.alertWebhookEvents`；
- 标签的 `openMode` 和分组的 `openMode`；

启动时会自动迁移 v1 配置；旧版 v2 文件缺少背景、站点标识字段时按空值处理，由服务端默认值兜底。

如果忘记登录密码，可以删除 `/app/data/auth.json` 并重启，让服务重新使用 `PANEL_PASSWORD` 初始化密码；如果设置了 `PANEL_PASSWORD_FILE`，从文件读取。

## 开发与测试

要求 Node.js 22+（当前开发使用 Node 24）。

```bash
npm install
cp .env.example .env
npm run typecheck
npm test
npm run build
npm start
```

前端开发可以开两个终端：

```bash
npm run dev:server
npm run dev:web
```

Vite 在 `5173` 启动，并把 `/api` 代理到本地 `8090`。生产/测试请使用 `npm run build && npm start`，让后端直接托管 `dist/web`。

测试覆盖：

- 1Panel HMAC 签名和 API 响应解析；
- 线路 URL 解析、HTTP 状态分类和容器状态聚合；
- 配置持久化、排序、删除、设置保存和 v1/v2 迁移；
- 批量标签操作、配置替换、密码修改和会话版本、状态历史保存；
- 标签/分组打开方式、Webhook 鉴权和事件发送、标签级状态历史、会话存储、备份合并；
- 标签、分组和站点标识设置的数据校验；
- 图标库搜索、Dashboard Icons 匹配和图标代理路径映射；
- 本地图标格式校验、上传/读取、搜索、SVG 安全检查、标签页面图标提取、多候选选择与未引用图标清理；
- 页面嵌入检测：X-Frame-Options、CSP frame-ancestors、meta refresh 跳转与同源判定；
- 主题和背景 URL 工具。

本地联调可以运行伪 1Panel 服务：

```bash
node test/mock-onepanel.mjs
```

## 排错

- **系统状态一直不可用**：检查 `ONEPANEL_BASE_URL` 是否能被面板容器访问、1Panel API 是否启用、API Key 是否过期；2.6.2 的访问记录可以查看来源 IP 和失败原因。
- **提示 `source IP not allowed` 或白名单错误**：白名单填的是面板容器访问 1Panel 时网络层看到的来源 IP，不一定是浏览器或公网 IP；可把 Compose 网络网段加入白名单。
- **容器状态一直未知**：确认标签绑定的是 1Panel 容器列表中的准确名称；宿主机直接部署的服务请改用 HTTP 探测。
- **登录后被踢回登录页**：使用反向代理时，确认转发了 `Host`、`X-Forwarded-For`、`X-Forwarded-Proto`，并设置 `TRUST_PROXY=1`。
- **iframe 白屏**：目标站可能发送了 `X-Frame-Options` 或 CSP `frame-ancestors`，也可能因为面板 HTTPS 而目标为 HTTP 被混合内容拦截；请使用“新窗口打开”或调整目标服务。
- **图标搜索没有结果**：确认服务器可以访问 `api.iconify.design`、`dashboardicons.com` 和 `cdn.jsdelivr.net`；也可以直接粘贴图标 URL。若自定义 Logo 加载失败，会自动回退到默认 Logo。
- **HTTP 状态有延迟**：默认每 30 秒探测一次；可以调整 `CONTAINER_POLL_MS` 和 `HTTP_POLL_MS`。

## 安全与已知限制

- 被 `X-Frame-Options` 或 CSP `frame-ancestors` 禁止的网站无法嵌入，面板会提示并提供“新窗口打开”；
- 面板使用 HTTPS 时，iframe 中的 HTTP 页面会被浏览器按混合内容拦截；
- 外网访问时，iframe 地址和自定义背景、图标、Logo 必须能被访问端加载；面板后端代理 1Panel 状态不等于代理所有标签页面；
- 1Panel API Key 是较高权限凭据，只放在后端；如果不希望面板容器持有它，可以另行增加只读状态采集器作为隔离层；
- 标签 iframe、自定义图标和背景由浏览器直接加载外部地址，只添加可信 URL；面板只能保护自己的登录和状态数据，不能替外部站点完成认证；
- HTTP 探测由管理员配置的标签 URL 触发，属于服务端请求能力；只给可信管理员开放管理页，并限制后台外网访问范围；
- 状态告警 Webhook 由管理员配置，后端会向该地址发起请求；请只填写可信地址，并注意内网服务的访问边界；
- Webhook Bearer Token 和自定义请求头保存在 `data/config.json` 中，请保护数据卷并避免把配置备份公开分享；
- 登录密码以 scrypt 哈希保存在 `/app/data/auth.json`，不会写入备份；请保护数据卷权限；
- 在线图标搜索和代理依赖服务器访问 `api.iconify.design`、`dashboardicons.com`、`cdn.jsdelivr.net`；图标版权和许可由对应图标库提供；
- 不提供多用户、角色权限、systemd 进程级探测、通用反向代理或 iframe 跨站登录态修复。
