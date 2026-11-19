# 阿里云杭州部署

目标为用户已购买的 Ubuntu 24.04 x64 轻量服务器，网站来源为 `https://www.vestaww.shop`。应用始终绑定 `127.0.0.1:3100`，PostgreSQL 绑定本机 `5432`，Nginx 提供外部 HTTPS。代码、凭据和数据分别保存在 `/opt/vesta/releases`、`/etc/vesta`、`/var/lib/vesta`；不把本机演示库或上传目录打包。

## 准备

1. 仅在新主机以 root 运行 `bash deploy/bootstrap.sh`。安装 Ubuntu 官方软件源的 PostgreSQL、Nginx、Certbot 和中文字体；Node 24 从 nodejs.org 下载并校验 SHA256，pnpm 从 npm 注册表安装，Chrome 来自 Google 官方下载。脚本保持 Nginx 停止，不初始化用户或开放应用。
2. 本机执行 `pnpm build`。打包 `dist`、`package.json`、`pnpm-lock.yaml`、`pnpm-workspace.yaml`、`scripts/operations.mjs`、`scripts/database.mjs`、`deploy`，上传至新的版本目录。不要上传 `.env`、`.local`、`node_modules`、日志或数据库。
3. 在版本目录执行 `pnpm install --prod --frozen-lockfile --ignore-scripts`。依赖归部署管理员所有，应用用户只能读。`scripts/database.mjs` 仅在便携数据库回退时动态加载开发依赖，生产模式不依赖 embedded-postgres。
4. 以 vesta 用户设置 `HOME=/var/lib/vesta`、`CHROMIUM_PATH=/usr/bin/google-chrome-stable` 后执行 `node deploy/check-runtime.mjs`，验证生产依赖、图片和中英文报价 PDF。以 root 执行 `bash deploy/check-nginx.sh` 和 `systemd-analyze verify deploy/vesta.service`。前者只用临时证书解析配置，不启动监听。

## 私有配置与初始化

在 Windows 本机运行 `powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/configure-deployment.ps1 -Email 邮箱地址`。QQ 邮箱的 SMTP 必须已开启；输入的是授权码，非 QQ 密码。脚本使用隐藏输入，生成仅当前用户可访问的 `.local/deploy-560/runtime.env` 和 `admin.json`。已有配置会拒绝覆盖。不要把这两个文件加入 Git、聊天或命令助手日志。

通过已核对主机指纹的 SSH 将配置传至 `/etc/vesta/`，root 所有、权限 600。在版本目录以 root 执行 `node deploy/initialize.mjs`。它创建非超级用户数据库角色、独立运营库，然后以 vesta 用户调用既有空库初始化器；拒绝已有业务数据。`admin.json` 仅用于初始化，在核实管理员登录后移除本机和服务器副本。

执行 `node --env-file=/etc/vesta/runtime.env deploy/verify-mail.mjs` 只验证 SMTP 的 TLS 和认证，不发送邮件。真实收件另行通过受控验证/恢复流程验收；不得把连接成功说成已收到邮件。

将 `/opt/vesta/current` 指向已验证版本，安装 `vesta.service` 到 `/etc/systemd/system/`，执行 `systemctl daemon-reload`、`systemctl enable --now vesta`。检查 `curl -fsS http://127.0.0.1:3100/api/v1/health` 返回 operations。环境文件由 systemd 读取，应用进程以 vesta 运行，不能修改代码。

## 域名与 HTTPS

上线前核对 DNS 现有记录，将 `www` 的 A 记录指向目标公网 IP；不要直接覆盖其他记录。域名解析已就绪且用户确认公网入口和 Let's Encrypt 条款后，在服务器执行 `bash deploy/enable-https.sh`：先开放仅用于 ACME 的 HTTP 站点，再签发证书并切换 HTTPS 代理，设置续期计时器和 Nginx 重载钩子。模板不覆盖根域名或其他子域名。已配置站点时脚本拒绝覆盖，需要检查当前状态后继续。

Nginx 必须覆盖 `X-Forwarded-For`，不能使用拼接客户端输入的代理链；应用只信任回环代理。关闭站点访问日志避免验证链接进入 URL 日志，业务审计仍保留。网页底部显示已核实的 ICP 备案号并链接工信部。

## 运行与回退

- 查看状态：`systemctl status vesta nginx postgresql`；应用日志：`journalctl -u vesta`。不要公开日志内容或环境变量。
- 重启应用：`systemctl restart vesta`。本机开发仍使用 `pnpm build` 后 `pnpm local`。
- 备份：运营模式每日生成私有备份并保留 30 天；另保管加密传输的异机副本。需要手动执行时，用 systemd 临时任务以 vesta 身份、同一环境和工作目录运行 `node scripts/operations.mjs backup`，避免 root 创建应用无法清理的文件。
- 更新前备份。保留前一版本目录，切换链接后重启并验收；涉及数据库迁移时，不假定只回退代码即可恢复，先在独立空库验证备份恢复。
- 验收公网 HTTPS、匿名越权拒绝、登录 Cookie、来源校验、PDF/附件、邮件收件及备份恢复后，移除此轮临时 SSH 公钥。临时公钥自身设置 24 小时到期，不等于部署已验收。

## 部署验收工具

- `node deploy/check-application.mjs` 用初始化私有配置验证登录、安全 Cookie、匿名访问、来源校验与注销失效，且不输出凭据。设置 `CHECK_ORIGIN=https://www.vestaww.shop` 可验证真实 HTTPS；本机通过 `ADMIN_CONFIG` 指定临时管理员配置文件。验收结束即移除初始化密码文件，不长期保留它来运行此检查。
- `node --env-file=/etc/vesta/runtime.env deploy/send-test-mail.mjs --send-test` 只在用户明确授权发送时使用，经真实应用队列发送到初始化管理员邮箱，同一部署标题去重。SMTP 接受与收件箱实际到达分别记录。
- `node deploy/check-backup.mjs` 以 root 在版本目录执行：应用账号制作备份，在新建的隔离库恢复并逐项比对用户、记录与附件，核对不恢复会话，然后清理本次隔离库。输出备份文件名供安全复制到异机。运营库不会被恢复覆盖。
- `certbot renew --cert-name www.vestaww.shop --dry-run --no-random-sleep-on-renew --run-deploy-hooks` 验证自动续期和重载链路。

2026-11-19 已启用的地址仅为 `https://www.vestaww.shop/`。服务器本地每日备份和30天保留已启用，已保存一次校验一致的本机副本；持续异机备份尚未自动化。服务器套餐到期为2026-12-19，需由持有者续费。
