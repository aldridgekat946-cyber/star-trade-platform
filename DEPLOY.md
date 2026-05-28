# 星启外贸系统 - 部署指南

> 广东星星汽配科技有限公司  
> 一体化拓客·邮件触达平台  
> 技术栈：React 19 + Vite + DeepSeek API + Netlify Functions

---

## 一、准备工作

### 1.1 环境要求

| 工具 | 版本要求 | 安装方式 |
|------|---------|---------|
| Node.js | ≥ 18.0 | https://nodejs.org |
| Git | ≥ 2.0 | https://git-scm.com |
| Netlify 账号 | - | https://app.netlify.com (免费注册) |

### 1.2 获取 API Key

前往 [DeepSeek 开放平台](https://platform.deepseek.com) 注册并获取 API Key：
- 注册/登录 → API Keys → 创建新 Key
- 格式：`sk-xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx`

---

## 二、本地部署（开发测试）

### 2.1 安装依赖

```bash
cd star-trade-platform
npm install
```

### 2.2 配置环境变量

```bash
# 复制模板文件
cp .env.example .env
```

编辑 `.env` 文件，填入你的密钥：

```env
DEEPSEEK_API_KEY="sk-你的真实API密钥"
DEEPSEEK_BASE_URL="https://api.deepseek.com/v1"
VITE_DEEPSEEK_API_KEY="sk-你的真实API密钥"
```

### 2.3 启动开发服务器

```bash
npm run dev
```

打开浏览器访问 `http://localhost:3000`，你将看到：

```
🌟 星启外贸系统 (DeepSeek) → http://localhost:3000
   API: /api/prospects | /api/generate-email | /api/verify-email | /api/send-email
```

### 2.4 本地测试 Netlify 环境（可选）

```bash
npx netlify dev
```

这会同时启动：
- 前端：`http://localhost:8888`
- Netlify Functions：通过 `/.netlify/functions/*` 访问

---

## 三、Netlify 生产部署

### 3.1 准备工作

确保项目目录下已包含以下文件：

```
star-trade-platform/
├── netlify.toml              ← 部署配置
├── netlify/functions/        ← Serverless 函数
│   ├── prospects.mjs
│   ├── generate-email.mjs
│   ├── verify-email.mjs
│   ├── send-email.mjs
│   ├── bounce-stats.mjs
│   └── check-spam.mjs
└── package.json
```

### 3.2 初始化 Git（如果还没有）

```bash
git init
git add .
git commit -m "星启外贸系统 v1.0 - DeepSeek + Netlify"
```

### 3.3 方式一：通过 Netlify Git 自动部署（推荐）

#### Step 1：推送代码到 GitHub/GitLab

```bash
# 创建 GitHub 仓库后
git remote add origin https://github.com/你的用户名/star-trade-platform.git
git branch -M main
git push -u origin main
```

#### Step 2：在 Netlify 中连接仓库

1. 登录 https://app.netlify.com
2. 点击 **Add new site** → **Import an existing project**
3. 选择 Git 提供商（GitHub / GitLab / Bitbucket）
4. 搜索并选择 `star-trade-platform` 仓库
5. Netlify 会自动读取 `netlify.toml`，构建配置已预设：

   | 配置项 | 值 |
   |--------|-----|
   | Build command | `npm run build` |
   | Publish directory | `dist` |
   | Functions directory | `netlify/functions` |

6. 点击 **Deploy site**

#### Step 3：设置环境变量

部署成功后，进入 **Site configuration** → **Environment variables**：

| 变量名 | 值 | 说明 |
|--------|-----|------|
| `DEEPSEEK_API_KEY` | `sk-xxx...` | DeepSeek API 密钥 |

添加后，点击 **Redeploy** 使环境变量生效。

### 3.4 方式二：通过 Netlify CLI 手动部署

```bash
# 安装 Netlify CLI（已包含在 devDependencies）
npm install

# 登录 Netlify
npx netlify login

# 初始化（关联站点）
npx netlify init

# 构建
npm run build

# 部署到生产环境
npx netlify deploy --prod
```

### 3.5 设置自定义域名（可选）

Netlify Dashboard → Domain settings → Add custom domain → 配置 DNS：
- 方式 A：Netlify DNS（推荐，自动 HTTPS）
- 方式 B：自有 DNS（添加 CNAME 记录指向 `xxx.netlify.app`）

---

## 四、配置 SMTP 发件邮箱

应用启动后，在侧边栏点击 **SMTP** 按钮配置：

| 邮箱服务商 | Host | Port | 说明 |
|-----------|------|------|------|
| 腾讯企业邮 | smtp.exmail.qq.com | 465 | 需开启安全登录，使用授权码 |
| 阿里企业邮 | smtp.mxhichina.com | 465 | 使用客户端专用密码 |
| 网易企业邮 | smtp.qiye.163.com | 465 | 使用授权码 |
| Gmail | smtp.gmail.com | 465 | 需开启 App Passwords |
| Outlook | smtp.office365.com | 587 | 使用账号密码 |

> ⚠️ 密码字段通常不是登录密码，而是邮箱服务商生成的「授权码」或「客户端专用密码」。

---

## 五、使用流程

```
┌──────────┐    ┌──────────┐    ┌──────────┐
│ 拓客搜索  │ →  │ 邮件工作台 │ →  │ 数据追踪  │
└──────────┘    └──────────┘    └──────────┘
```

### 5.1 拓客搜索

1. 切换到「拓客搜索」Tab
2. 输入目标国家/地区（如：巴西、中东、德国）
3. 选择模式：混合穿透 / 正规企业 / 个体户
4. 点击「生成新拓客清单」
5. DeepSeek AI 返回 50 家潜在买家（含公司名、官网、邮箱、决策人等信息）
6. 点击「加入邮件队列」

### 5.2 邮件工作台

1. 切换到「邮件工作台」Tab
2. （可选）点击「批量验证」对邮箱进行 MX 记录 + 一次性邮箱检测
3. 点击「AI 生成开发信」为每位客户生成个性化英文邮件
4. 可点击「预览」查看邮件内容和垃圾词检测结果
5. 确认 SMTP 已配置后，点击「发送邮件」

### 5.3 数据追踪

1. 切换到「数据追踪」Tab
2. 实时查看：
   - 今日发送量 / 总发送量
   - 退信率（< 5% 绿色，5-15% 黄色，> 15% 红色）
   - 发送器状态（正常 / 已暂停）
   - 最近退信记录
3. 连续退信 5 封自动暂停，点击「手动恢复发送」继续

---

## 六、常见问题

### Q: 发送失败提示 "DeepSeek API error: 401"
> API Key 无效或未设置。检查 Netlify 环境变量 `DEEPSEEK_API_KEY`。

### Q: 退信率很高怎么办？
> 系统内置了多层防护：
> 1. 导入数据时自动 MX 验证，过滤无效域名
> 2. AI 生成邮件时自动垃圾词检测
> 3. 发送限速：50封/小时、200封/天
> 4. 连续退信 5 封自动暂停
>
> 额外建议：先小批量（10-20封）测试，确认送达率后再批量发送。

### Q: 如何在本地调试 Netlify Functions？
> ```bash
> npx netlify dev
> ```
> 这会在本地启动完整的 Netlify 环境，包括 Functions 和 Redirects。

### Q: Netlify 免费额度够用吗？
> Netlify 免费计划包含：
> - 125K Function 调用/月
> - 100GB 带宽/月
> - 300 分钟构建/月
>
> 对于外贸开发信场景（每天几百封邮件），绰绰有余。

### Q: 怎么升级 DeepSeek 模型？
> 编辑 `netlify/functions/prospects.mjs` 和 `generate-email.mjs` 中的 `model` 字段：
> ```js
> model: "deepseek-chat",  // 可改为 deepseek-reasoner 等
> ```
> 重新 `git push` 即可自动部署。

---

## 七、项目结构速查

```
star-trade-platform/
├── netlify.toml              # Netlify 构建和路由配置
├── netlify/functions/        # Serverless 后端（6 个函数）
├── server.ts                 # 本地开发 Express 服务器
├── src/
│   ├── App.tsx               # 主应用（Tab 导航 + 数据池）
│   ├── lib/
│   │   ├── deepseek.ts       # DeepSeek AI 客户端
│   │   ├── email-verify.ts   # 多层邮箱验证
│   │   ├── excel.ts          # Excel 解析
│   │   └── utils.ts          # 工具函数
│   └── components/
│       ├── ProspectSearch.tsx # 拓客搜索面板
│       ├── DataTracker.tsx   # 数据追踪面板
│       └── ui/               # shadcn UI 组件
├── .env.example              # 环境变量模板
├── package.json
└── vite.config.ts
```

---

## 八、技术支持

- DeepSeek API 文档：https://platform.deepseek.com/api-docs
- Netlify 文档：https://docs.netlify.com
- 项目问题：提交 Issue 到 GitHub 仓库
