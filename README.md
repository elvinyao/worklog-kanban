# Worklog Personal Preview Extension

面向 **Focalboard** 与 **Kaneo** 看板的 Chromium 浏览器扩展：复用当前用户自己的浏览器登录会话，只读预览卡片关联的 **Jira**（摘要、状态、担当者、最新可见评论）与 **Mattermost**（单条消息正文、作者、频道、头像），无自建后端服务器、无凭据落库、无跨权限转发。

- **详情内联预览面板**：打开 Focalboard 卡片详情或 Kaneo 任务详情（页面或弹窗）时，自动汇总识别到的 Jira / Mattermost 链接并在 Shadow DOM 面板中展示。
- **看板卡片可选紧凑预览**：右下角悬浮栏提供“卡片预览”开关（默认关闭），开启后在包含链接的看板卡片上展示紧凑预览。
- **链接悬浮浮层**：悬停或聚焦页面内任意 Jira / Mattermost 链接弹出预览浮层。
- **安全边界**：所有预览仅存当前页内存，离开页面或权限撤销立即清空；裸 Jira 编号仅在配置前缀后识别，避免误判 Kaneo 自身任务号。

| 文档 | 内容 |
| --- | --- |
| [用户指导](docs/用户指导.md) | 扩展安装、Focalboard/Kaneo 站点与 Jira 前缀配置、使用与排错 |
| [程序架构](docs/程序架构.md) | 隔离内容脚本数据流、宿主适配、权限与安全边界 |
| [开发指导](docs/开发指导.md) | 本地模拟环境、构建生产扩展、单测与 Playwright E2E |
| [公司接入检查单](docs/公司接入检查单.md) | 真实 Focalboard / Kaneo / Jira / Mattermost 上线核对项 |
