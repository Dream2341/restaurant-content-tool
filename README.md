# 商家自媒体运营管家 v1.0

面向中小餐饮商家的社媒文案一键生成工具。商家填写门店基础信息，工具自动生成适配小红书、抖音、视频号的完整内容套餐，包含标题、正文、标签、评论区引导、首图文案、发布时间建议共 7 个模块。

---

## 当前版本定位

**本地内部测试版 / 小范围试用版**，尚未进入公网部署阶段。

当前阶段目标：
- 在本地把功能、体验、生成质量跑顺
- 交给 1-2 位信任的真实商家本地试用，收集反馈
- 找出高频问题和体验瓶颈，再决定下一步方向

公网部署、用户系统、支付功能均不在当前阶段范围内。

---

## 功能概览

- **三平台适配**：小红书 / 抖音 / 视频号，各自独立的语气、结构、长度规则
- **15 种内容分类**：套餐推荐、菜品推荐、探店推荐、门店环境、节日活动、日常营业、本地推荐、反差型、场景型、情绪型、城市名片、话题型、隐藏吃法、老板视角、顾客口吻
- **7 种方言版**：粤语、川渝话、东北话、湖南话、上海话、闽南语、陕西话（可选）
- **有图增强**：上传最多 3 张菜品/环境图，AI 提取视觉细节写入文案
- **失败降级**：有图生成失败自动降级为纯文字生成；API 不可用时返回 mock 数据，前端不报错

---

## 技术架构

项目目录名：`restaurant-content-tool/`（代码目录名保持不变）

```
restaurant-content-tool/
├── index.html          # 首页（产品介绍 + 套餐入口）
├── create.html         # 创建页（表单填写 + 图片上传）
├── result.html         # 结果页（展示生成内容 + 复制）
├── account.html        # 个人中心（收藏、版本信息、数据管理）
├── css/
│   └── style.css       # 全站样式（含移动端适配）
├── js/
│   ├── app.js          # 首页逻辑
│   ├── create.js       # 创建页逻辑（表单 + 图片 + API 调用）
│   └── result.js       # 结果页逻辑（渲染 + 复制 + 重新生成）
├── api/
│   ├── generator.js    # AI 生成核心（Prompt 组装 + API 调用 + 解析）
│   └── rules.js        # 规则层（5 层规则：行业 / 平台 / 分类 / 方言 / 格式）
├── server.js           # Express 服务（静态文件 + /api/generate 路由）
├── .env                # 本地环境变量（不提交）
├── .env.example        # 环境变量模板
└── package.json
```

**技术栈**

| 层 | 技术 |
|---|---|
| 前端 | 纯 HTML5 + CSS3 + Vanilla JS，无框架无构建 |
| 服务端 | Node.js 18+ + Express 4 |
| AI 接口 | DeepSeek API（Anthropic 兼容格式），通过 `@anthropic-ai/sdk` 调用 |
| 数据传递 | `sessionStorage`（创建页 → 结果页），无数据库 |
| 图片处理 | 浏览器端 FileReader 转 base64，随 JSON 请求体提交 |

---

## 本地启动

**前置条件**

- Node.js 18 或以上
- DeepSeek API Key（[platform.deepseek.com](https://platform.deepseek.com)）

**步骤**

```bash
# 1. 安装依赖
npm install

# 2. 配置环境变量
cp .env.example .env
# 编辑 .env，填入你的 DeepSeek API Key

# 3. 启动服务
npm start
# 开发模式（文件变更自动重启）：npm run dev

# 4. 打开浏览器
# http://localhost:3000
```

---

## .env 配置说明

```env
ANTHROPIC_BASE_URL=https://api.deepseek.com/anthropic   # DeepSeek 兼容端点，一般不需要改
ANTHROPIC_API_KEY=sk-xxxxx                               # 你的 DeepSeek API Key
ANTHROPIC_MODEL=deepseek-chat                            # 模型 ID，可改为 deepseek-reasoner
PORT=3000                                                # 服务监听端口
```

切换为真实 Claude API 只需修改这三项：
```env
ANTHROPIC_BASE_URL=https://api.anthropic.com
ANTHROPIC_API_KEY=sk-ant-xxxxx
ANTHROPIC_MODEL=claude-sonnet-4-6
```

---

## Prompt 规则层说明

规则集中在 `api/rules.js`，分 5 层：

| 层 | 文件位置 | 说明 |
|---|---|---|
| Layer 1 行业基础规则 | `INDUSTRY_RULES` | 禁用词 30+、真实写法 5 条、场景提示 |
| Layer 2 平台规则 | `PLATFORM_RULES` | 3 平台各自的语气 / 结构 / 长度 / emoji 用量 |
| Layer 3 内容分类规则 | `CATEGORY_RULES` | 15 分类各自的叙事角度 / 开篇方式 / 必备元素 / 禁忌写法 |
| Layer 4 方言规则 | `DIALECT_RULES` | 7 种方言的代表词汇 / 语气特点 / 写作指引 |
| Layer 5 格式规则 | `FORMAT_RULES` | 7 个输出字段各自的质量标准 |

System Prompt 在模块加载时组装一次（固定不变），User Message 每次请求动态拼接，仅注入当前请求相关的平台规则和分类规则，避免无关干扰。

---

## API 接口

`POST /api/generate`

请求体（JSON）：

```json
{
  "storeName": "老王炒饭",
  "city": "成都",
  "featured": "招牌蛋炒饭 18元",
  "extraInfo": "开了10年的老店，中午排队",
  "platformName": "小红书",
  "category": "探店推荐",
  "hasDialect": true,
  "dialectType": "sichuan",
  "images": [
    { "mediaType": "image/jpeg", "data": "base64字符串..." }
  ]
}
```

成功响应：

```json
{
  "ok": true,
  "normal": {
    "title": "...",
    "body": "...",
    "tags": "...",
    "comment": "...",
    "coverText": "...",
    "timing": "...",
    "reminder": "..."
  },
  "dialect": { ...同上，title/body 为方言版 }
}
```

`images` 为空数组或不传则纯文字生成。`dialect` 为 `null` 表示未请求方言版。

---

## 生成流程与降级逻辑

```
前端提交表单
    │
    ├─ 有图片 → generateWithImages()
    │               │
    │               └─ 失败 → 自动重试 generateTextOnly()
    │
    └─ 无图片 → generateTextOnly()
                    │
                    └─ API 500 → 前端显示 mock 数据（不报错给用户）
```

- 有图失败（模型不支持视觉 / 图片格式异常）：服务端自动 fallback，用户无感知
- API 完全不可用：`create.js` 前端有 mock 数据兜底，结果页正常展示

---

## 测试方式

**功能测试**

1. 填写表单 → 不上传图片 → 生成 → 检查 7 个字段是否完整
2. 上传 1-3 张图片 → 生成 → 检查正文是否提到图片中的视觉细节
3. 勾选方言版 → 生成 → 检查是否出现方言词汇
4. 切换平台（小红书 / 抖音 / 视频号）→ 对比正文长度和语气差异

**降级测试**

1. 将 `.env` 中 API Key 改为无效值 → 提交表单 → 应显示 mock 内容，不显示错误
2. 将 `ANTHROPIC_BASE_URL` 改为不可达地址 → 同上

**移动端测试**

浏览器 DevTools → 切换为移动端视口（375px）→ 检查表单、结果页布局和复制功能

---

## 已知限制

| 限制 | 说明 |
|---|---|
| 无用户系统 | 无登录、无历史记录、无多用户隔离 |
| 无支付 | 个人中心套餐信息为展示页，无实际收费逻辑 |
| 无内容存储 | 刷新页面结果丢失（仅 sessionStorage） |
| 图片大小 | 单次请求 body 限制 25MB，3 张图约 8MB/张以内 |
| 并发 | 无队列、无限流，高并发时 DeepSeek API 可能超时 |
| 图片识别 | deepseek-chat 视觉能力弱于 Claude，复杂图片识别准确率有限 |
| 方言质量 | 方言版依赖模型能力，粤语质量相对最好，其他方言可能偶有不自然 |

---

## 依赖版本

```json
{
  "@anthropic-ai/sdk": "^0.39.0",
  "dotenv": "^16.4.7",
  "express": "^4.19.2"
}
```

Node.js 推荐 18 LTS 或 20 LTS。
