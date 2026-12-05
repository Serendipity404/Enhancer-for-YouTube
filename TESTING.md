# 测试入口

**1.1.0 评论与直播弹幕** 的数据来源、真实页面验证、支持边界与安装结果见 [docs/DANMAKU.md](docs/DANMAKU.md)，结构化观测见 [docs/danmaku-evidence.json](docs/danmaku-evidence.json)。

1.0.4 滑条实时数值反馈修复及原生拖动观测见 [docs/SLIDER-LIVE-FEEDBACK.md](docs/SLIDER-LIVE-FEEDBACK.md)。1.0.3 卡片式界面与 MCP 实测见 [docs/UI-REDESIGN.md](docs/UI-REDESIGN.md)。1.0.2 首页悬停预览点击修复及旧验收结论纠正见 [docs/FOREGROUND-TABS.md](docs/FOREGROUND-TABS.md)。界面与反馈优化的历史验收见 [docs/UI-REFINEMENT.md](docs/UI-REFINEMENT.md)，历史 1.0.0 功能验收见 [docs/ACCEPTANCE.md](docs/ACCEPTANCE.md)。

网站主题功能、MCP 页面实测及尚需手动复验的边界见 [网站主题验收](docs/YOUTUBE-THEMES.md)。

运行 `npm test` 执行自动化测试，测试数量以运行输出为准。`npm run typecheck` 可单独执行类型检查，`npm run build` 包含类型检查并生成用户脚本。

历史 0.1.1 的刷新音量问题没有通过当时验收，之前“已修复”的表述不准确。现已同步媒体音量和播放器内部状态，最终刷新及切换视频复测通过，原始观测保留在 docs/browser-evidence.json。
