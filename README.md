# PatentAgent v2.0 — 智能专利撰写工作台

**PatentAgent v2.0** 是面向专利代理师与研发工程师的现代化全栈智能专利撰写工作台。基于原版中国发明专利撰写提示词规范完整升级，采用 **React + TypeScript + Tailwind CSS + Express + `@google/genai`** 全栈架构，支持实时流式生成、跨章节术语与附图标记一致性保持、Mermaid 黑白专利附图渲染及多项目本地持久化。

## 核心特性

- **完整传承原版专利撰写提示词与标准章节体系**
  - 原汁原味保留原版中国发明专利提示词资产（`src/lib/prompts.ts`）与 8 大标准专利章节结构（`src/lib/patentStructure.ts`）：发明名称、技术领域、背景技术、发明内容、权利要求书、附图说明、具体实施方式、说明书摘要。
- **三步闭环工作流 + 实时流式输出（SSE）**
  1. **技术构思输入**：结构化采集发明主题、技术领域、背景与痛点、核心技术方案要点及补充说明。
  2. **专利纲要审阅与确认**：实时流式生成涵盖权利要求布局、统一术语表及附图规划的 Markdown 纲要，支持分屏在线编辑与确认锁定。
  3. **分章节撰写与精修**：支持单章流式生成/重新生成、**一键依次生成全部未完成章节**、全局深度重构润色、历史版本回退，以及源码编辑 / 渲染预览 / 分屏对照三种模式。
- **跨章节全局上下文一致性**
  - 生成任意章节时，服务端自动汇总「技术构思 + 已确认纲要 + 已生成的关键前序章节（优先注入权利要求书、发明内容与附图说明）」，确保全文模块名称、步骤编号与附图标记前后严格一致。
- **Mermaid 专利附图渲染与导出**
  - 在线实时渲染符合专利黑白线框规范的 Mermaid 架构图与流程图，支持一键导出高分辨率 PNG 与 SVG 矢量图。
- **多项目草稿管理与一键导出**
  - 支持创建、切换、删除多个专利草稿项目，自动持久化至浏览器 `localStorage`；支持单章复制、全文复制及一键下载完整 Markdown（`.md`）申请文件。
- **多模型后端与安全服务端代理**
  - 所有模型调用均由 Node.js Express 后端安全代理，**默认采用第三方 OpenAI 兼容协议**（支持任意自定义 Base URL、API Key 与 Model ID，如 DeepSeek、硅基流动、OpenRouter、OneAPI/NewAPI、通义千问等），支持在线一键测试连接，同时也保留 Google Gemini 原生协议可供切换。

## 技术栈

- **前端**：React 19、TypeScript、Vite 6、Tailwind CSS v4、Lucide Icons、`react-markdown`、`remark-gfm`、`mermaid`
- **后端**：Node.js 22、Express、Server-Sent Events (SSE) 流式响应、`@google/genai` SDK
- **测试与质量**：Node 内置 `node:test` 单元测试、ESLint 9、TypeScript 严格类型检查

## 目录结构

```text
PatentAgent/
├── server.ts                       # Express + Vite 全栈服务入口（监听 0.0.0.0:3000）
├── server/
│   └── llm.ts                      # 服务端 @google/genai 流式调用封装
├── src/
│   ├── lib/
│   │   ├── prompts.ts              # 完整迁移的专利提示词资产与流式指令构建器
│   │   ├── patentStructure.ts      # 标准中国发明专利章节结构与类型定义
│   │   ├── patentLogic.ts          # 表单校验、跨章节一致性上下文组装与导出逻辑
│   │   ├── patentLogic.test.ts     # 核心逻辑单元测试
│   │   └── streamClient.ts         # 前端 SSE 流式消费客户端
│   ├── components/                 # 工作台分栏组件、编辑器、Mermaid 渲染器与弹窗
│   ├── data/
│   │   └── demoProjects.ts         # 内置完整示例专利草稿与示例构思
│   ├── utils/
│   │   └── mermaidExport.ts        # Mermaid SVG 转高分辨率 PNG / SVG 导出工具
│   ├── App.tsx                     # 应用主状态编排与本地持久化
│   └── index.css                   # Tailwind CSS v4 样式与专利排版规范
├── .env.example                    # 服务端环境变量示例
├── package.json
└── README.md
```

## 本地开发启动

### 环境要求

- Node.js >= 22.0.0
- npm >= 10

### 安装与运行

1. 安装依赖：

```bash
npm install
```

2. 配置服务端环境变量（复制 `.env.example` 为 `.env` 并填入密钥）：

```bash
cp .env.example .env
```

在 `.env` 中设置：

```ini
PORT=3000

# 方式一（默认）：第三方 OpenAI 兼容接口（无厂商绑定变量名）
LLM_BASE_URL=https://api.deepseek.com/v1
LLM_API_KEY=your_api_key
LLM_MODEL=deepseek-chat

# 方式二（可选）：Google Gemini 原生接口
GEMINI_API_KEY=your_gemini_api_key
GEMINI_MODEL=gemini-4-hydrogen
```

> 也可直接在界面右上角「模型与接口参数设置」中填写自定义 Base URL、API Key 与模型名称并一键测试连通性；当界面留空时将自动使用服务端配置的 `LLM_BASE_URL`、`LLM_API_KEY` 与 `LLM_MODEL`。

3. 启动开发服务器：

```bash
npm run dev
```

打开浏览器访问 `http://localhost:3000` 即可使用。

## 构建与生产部署

```bash
# 运行核心逻辑单元测试
npx tsx --test src/lib/patentLogic.test.ts

# 代码规范检查与生产构建
npm run lint
npm run build

# 启动生产服务（监听 0.0.0.0:3000）
npm start
```

部署至云平台（Cloud Run / Docker / VPS）时，只需在服务端运行环境中注入 `LLM_BASE_URL`、`LLM_API_KEY` 与 `LLM_MODEL`（或可选配置 `GEMINI_API_KEY`），执行 `npm run build` 后运行 `npm start` 即可。
