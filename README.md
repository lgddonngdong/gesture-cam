# 手势识别（手机浏览器）

这是一个**纯前端本地推理**的手势识别小应用：手机浏览器直接调用摄像头，使用 MediaPipe Hands 识别 21 个关键点，并用简单规则分类 4 个基础手势：

- 张开手掌
- 握拳
- 点赞
- V 手势

> 注意：手机浏览器使用摄像头通常需要 **HTTPS**（`localhost` 例外）。所以下面推荐的部署方式都是 HTTPS。

## 本地运行（电脑/手机同一局域网调试）

在项目目录启动一个静态服务器即可（任选其一）：

### 方式 A：Python

```bash
python3 -m http.server 5173
```

然后打开：
- 电脑：`http://localhost:5173/`
- 手机（同 Wi‑Fi）：`http://你的电脑局域网IP:5173/`

### 方式 B：Node

```bash
npx serve -l 5173
```

## 公网部署（推荐）

### 方案 1：GitHub Pages（完全免费，静态站点）

1. 新建一个 GitHub 仓库（例如 `gesture-cam`）
2. 把本目录文件上传到仓库根目录（至少包含 `index.html / main.js / style.css`）
3. GitHub 仓库 → **Settings** → **Pages**
4. Build and deployment：选择 `Deploy from a branch`
5. Branch：选择 `main` 和 `/ (root)`，保存
6. 等待几分钟，会得到一个 `https://xxx.github.io/gesture-cam/` 的地址

### 方案 2：Vercel（免费层，静态站点）

1. 把代码推到 GitHub
2. Vercel 导入仓库
3. Framework 选择 `Other`，Build 命令留空（静态站点）
4. Deploy 后会给你一个 HTTPS 域名

### 方案 3：Netlify（免费层，静态站点）

1. 把代码推到 GitHub
2. Netlify 新建站点并选择该仓库
3. Build command 留空，Publish directory 设为仓库根目录

## 想加更多手势？

目前 `main.js` 里是基于关键点的简单规则判断。你如果想加：
- OK 手势 / 666 / 比心 / 数字手势
- 双手手势
- 训练一个更稳的分类模型

告诉我你要的手势列表和“判定标准”，我可以把分类模块升级（例如：规则 + 平滑、或做一个小型分类器）。

