# 生产 HTTPS 入口

2026-12-23 已在服务器 `8.136.110.55` 切换并完成外网验证。

| 入口 | 处理方式 |
| --- | --- |
| `https://runzhixin.xyz` | Nginx 443 → YMStory `127.0.0.1:8088`，包含页面与 `/api/*` |
| `http://runzhixin.xyz` | 301 跳转到相同路径的 HTTPS 地址；保留 ACME 验证目录 |
| `http://runzhixin.xyz:9001` | AIquestion 原 Node.js 服务 |
| `https://xy.runzhixin.xyz` | 既有虚拟主机仍指向 `127.0.0.1:8088` |
| `https://runzhixin.xyz/img/*` | 保留原题库静态图片规则、历史路径兼容和访问限制 |

443 的监听进程是 Nginx，AIquestion 实际一直监听 9001。本次修改主域名的反向代理配置，无需重启 PM2 应用。

## 配置位置

- 项目配置副本：[nginx-runzhixin.conf](nginx-runzhixin.conf)。
- 服务器生效文件：`/etc/nginx/sites-available/aiquestion-images.conf`。
- 启用链接：`/etc/nginx/sites-enabled/aiquestion-images.conf`。
- 切换前备份：`/var/backups/ymstory-https-20261223-103048/aiquestion-images.conf`。
- 证书沿用 `/etc/letsencrypt/live/runzhixin.xyz/`；当前有效期至 2027-02-08，保留原续期验证路径。
- Nginx 请求体上限为 `32m`，支持后端允许的 30 MiB 音频及 multipart 开销。

`deploy.sh` 继续更新 8088 后端，常规发布不需要改动 Nginx。

**AIquestion 的独立部署：**本地相邻 AIQuestion 项目的部署脚本已调整为默认 `DEPLOY_NGINX=preserve`，该模式不修改或重载 Nginx，前端 API 默认跟随当前页面 origin（包括 9001 端口），图片继续使用主域名 HTTPS。只有明确设置 `DEPLOY_NGINX=manage` 才会重新生成站点配置；当前共用服务器应保留 `preserve`。需要恢复 YMStory 路由时，上传本项目 `nginx-runzhixin.conf` 到上述生效文件，运行 `nginx -t && systemctl reload nginx`。

2026-12-23 同步修复 AIquestion 线上旧前端中固定的 HTTPS API 地址；原前端备份在服务器 `/var/backups/aiquestion-login-20261223-103808/`。已版本化 JS 模块并更新入口，刷新 9001 页面即可加载同源 API 地址。此修复没有部署本地其他前端改动。

## 验证

已验证证书受信任、YMStory 首页与登录路径、所有首页资源与 8088 原文件一致、两个服务健康接口返回 200、HTTP 301 跳转、既有子域名和题库示例图片内容一致。未执行真实账号登录或上传业务数据。

```bash
curl -fsS https://runzhixin.xyz/api/health
# {"status":"ok","service":"ym-story-backend"}
curl -fsS http://runzhixin.xyz:9001/api/health
# {"status":"ok","timestamp":"..."}
curl -I http://runzhixin.xyz/login
# 301, Location: https://runzhixin.xyz/login
```

## 回滚

在服务器执行以下命令，将主域名恢复为切换前的 AIquestion HTTPS 入口：

```bash
cp -a /var/backups/ymstory-https-20261223-103048/aiquestion-images.conf \
  /etc/nginx/sites-available/aiquestion-images.conf
nginx -t && systemctl reload nginx
```

服务器原有 `server_name "_"` 的 80 端口重复警告来自其他站点；本次配置校验成功，该警告不影响以上域名入口。
