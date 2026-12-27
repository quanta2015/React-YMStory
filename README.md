# 云美故事 · YMStory

杭州市余杭区云会小学的中文故事讲演评分系统。管理员从 Excel 导入师生和班级，学生在浏览器录音或上传作品，本地语音模型异步评分。班主任可以回听本班作品、核对转写和导出成绩，管理员可以比较班级表现并按校生成选手名单。

**[项目使用与开发手册](app/README.md)** 收录了操作步骤、业务规则、接口和部署说明。

| 你想做什么 | 从这里开始 |
| --- | --- |
| 在本机跑通一次比赛 | [本地启动](app/README.md#本地启动) · [示例演练](app/README.md#示例演练) |
| 导入名单、调班或管理账号 | [角色与权限](app/README.md#角色与权限) · [名单与账号](app/README.md#名单与账号) |
| 提交录音、处理评分失败或错传 | [作品提交与处理](app/README.md#作品提交与处理) · [评分规则](app/README.md#评分规则) |
| 核对并列名次和选手名单 | [排名与导出](app/README.md#排名与导出) |
| 开发、联调和测试 | [架构与数据](app/README.md#架构与数据) · [接口索引](app/README.md#接口索引) · [测试与验证](app/README.md#测试与验证) |
| 发布和排查故障 | [生产部署](app/README.md#生产部署) · [常见问题](app/README.md#常见问题) |
| 单独评测音频或比较算法 | [Aiscore 本地评测说明](app/Aiscore/README.md) |

应用代码在 [`app/`](app/)。前端使用 React 和 Vite，Express API 与独立 Worker 共享 MySQL 和录音目录，Python 评分服务通过本机 HTTP 接收音频。

> 本地开发时请把 `app/backend/.env` 的 `PORT` 设为 `3101`，与 [Vite 代理](app/frontend/vite.config.js) 一致。首次体验请使用独立开发库和 [示例名单](app/test-data/)，每个学生账号只能保留一份提交。
