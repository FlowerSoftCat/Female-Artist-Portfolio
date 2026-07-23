# Female Artist Portfolio

> 女演员作品浏览平台 — 纯前端 SPA，一键部署到 Cloudflare Pages

[![License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

---

## 这是什么？

这是一个 **干净的项目骨架**，上传到 GitHub 后可直接导入 Cloudflare Pages 部署。

**注意**：此目录**不含任何数据和媒体文件**。首次打开时页面为空白状态，只有标题栏和设置入口。你需要通过管理员面板手动添加内容，或配置远程数据源。

---

## 项目结构

```
├─ index.html          # 入口页面
├─ README.md
├─ .gitignore
├─ config/
│   └─ config.json     # 站点配置（标题/样式/远程数据地址）
├─ css/
│   ├─ style.css       # 主样式
│   ├─ components.css  # 组件样式
│   └─ admin.css       # 管理面板样式
└─ js/
    ├─ defaults.js     # 默认空数据模板
    ├─ storage.js      # 数据加载（支持 remoteDataUrl）
    ├─ filestore.js    # 媒体文件管理
    ├─ app.js          # 路由 & 视图
    ├─ admin.js        # 管理员模式
    └─ ...
```

## 如何部署到 Cloudflare Pages

1. **将此文件夹推送到 GitHub 仓库**
   ```bash
   git init
   git add -A
   git commit -m "init: Female Artist Portfolio"
   git remote add origin https://github.com/你的用户名/仓库名.git
   git push -u origin main
   ```

2. **登录 Cloudflare Dashboard** → Workers & Pages → Create → Pages → Connect to Git

3. **选择你的 GitHub 仓库**，构建设置留空（无需构建命令），部署目录选 `/`（根目录）

4. **点击部署** — 几十秒后你的站点就上线了

## 如何让页面显示内容？

部署后页面是空的，有三种方式添加数据：

### 方式一：在线编辑（推荐）
1. 访问站点 → 点击右上角 🛡️ 图标
2. 输入默认密码 `admin` 登录
3. 在管理面板中手动添加演员和作品
4. 数据会保存在浏览器的 localStorage 中

### 方式二：配置远程数据源
1. 将 `云端导入数据/` 文件夹中的 `project-data.json` 和媒体文件上传到 GitHub 或对象存储
2. 在 `config/config.json` 中填写：
   ```json
   "remoteDataUrl": "https://raw.githubusercontent.com/xxx/data-repo/main/project-data.json",
   "mediaBaseUrl": "https://raw.githubusercontent.com/xxx/data-repo/main/媒体文件/"
   ```
3. 重新部署站点

### 方式三：导入备份
管理员面板支持 JSON 备份导入导出（含图片 base64）

---

## 本地开发

如果你需要在本地调试：

```bash
node server.js
# 访问 http://localhost:8123
```

> `server.js` 不包含在此目录中。如需本地服务器，请从完整项目中获取。
