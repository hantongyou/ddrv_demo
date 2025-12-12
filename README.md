# 智能访前报告助手

一个支持多人实时协作、选中内容评论、AI改写/续写的智能访前报告生成工具。

## 功能特性

- 📝 **富文本编辑**：基于 React Quill 的强大编辑器
- 👥 **多人协作**：实时同步文档内容（WebSocket）
- 💬 **评论系统**：选中文本添加评论
- 🤖 **AI 辅助**：右键菜单支持改写和续写（需要 OpenAI API）
- 🎨 **克莱因蓝主题**：优雅的蓝白配色方案

## 技术栈

### 前端
- React 18
- TypeScript
- Vite
- React Quill
- Socket.IO Client
- Axios

### 后端
- FastAPI
- Python Socket.IO
- OpenAI API

## 安装和运行

### 前置要求

- Node.js 16+ 
- Python 3.8+
- OpenAI API Key（可选，用于 AI 功能）

### 1. 安装前端依赖

```bash
npm install
```

### 2. 安装后端依赖

```bash
pip install -r requirements.txt
```

### 3. 配置环境变量（可选）

如果需要使用 AI 改写/续写功能，请设置 OpenAI API Key：

```bash
# Windows
set OPENAI_API_KEY=your_api_key_here

# Linux/Mac
export OPENAI_API_KEY=your_api_key_here
```

### 4. 启动后端服务

```bash
cd backend
python main.py
```

后端服务将在 `http://localhost:8000` 启动。

### 5. 启动前端服务

```bash
npm run dev
```

前端应用将在 `http://localhost:3000` 启动。

## 使用说明

### 创建文档

1. 点击右上角"新建文档"按钮
2. 文档将自动添加到左侧文档列表

### 编辑文档

1. 从左侧文档列表选择要编辑的文档
2. 使用工具栏进行格式化（加粗、斜体、列表等）
3. 编辑内容会自动保存并同步给其他用户

### 添加评论

1. 选中要评论的文本
2. 右键点击，选择"添加评论"
3. 在弹出的对话框中输入评论内容
4. 评论将显示在右侧评论面板

### AI 改写/续写

1. 选中要处理的文本
2. 右键点击，选择"改写"或"续写"
3. 系统将调用 AI 接口处理文本
4. 结果将自动插入到文档中

**注意**：AI 功能需要配置 OpenAI API Key，否则会提示错误。

### 多人协作

- 多个用户打开同一文档时，编辑内容会实时同步
- 所有用户可以看到实时的文档更新
- 评论也会实时同步给所有用户

## 项目结构

```
.
├── backend/              # FastAPI 后端
│   ├── main.py          # 主应用文件
│   └── __init__.py
├── src/                 # React 前端
│   ├── components/      # React 组件
│   │   ├── DocumentEditor.tsx
│   │   ├── DocumentList.tsx
│   │   ├── ContextMenu.tsx
│   │   └── CommentPanel.tsx
│   ├── services/        # API 服务
│   │   └── api.ts
│   ├── App.tsx          # 主应用组件
│   ├── main.tsx         # 入口文件
│   └── *.css            # 样式文件
├── package.json         # 前端依赖
├── requirements.txt     # 后端依赖
└── README.md           # 说明文档
```

## API 接口

### 文档接口

- `GET /api/documents` - 获取所有文档
- `GET /api/documents/{id}` - 获取单个文档
- `POST /api/documents` - 创建文档
- `PUT /api/documents/{id}` - 更新文档

### 评论接口

- `POST /api/comments` - 创建评论
- `GET /api/documents/{id}/comments` - 获取文档评论

### AI 接口

- `POST /api/ai/process` - AI 处理文本（改写/续写）

### WebSocket 事件

- `join_document` - 加入文档
- `document_change` - 文档变更
- `document_updated` - 文档更新通知
- `new_comment` - 新评论通知

## 注意事项

1. **数据存储**：当前版本使用内存存储，重启服务后数据会丢失。生产环境应使用数据库（如 PostgreSQL、MongoDB）。

2. **AI 功能**：需要有效的 OpenAI API Key，会产生 API 调用费用。

3. **安全性**：当前版本未实现用户认证和授权，生产环境需要添加。

4. **性能**：多人协作时，建议限制文档大小和并发用户数。

## 开发计划

- [ ] 数据库持久化
- [ ] 用户认证系统
- [ ] 文档版本历史
- [ ] 更多 AI 功能（翻译、摘要等）
- [ ] 文件上传（图片、附件）
- [ ] 导出功能（PDF、Word）

## 许可证

MIT License

