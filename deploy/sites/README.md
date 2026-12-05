# Vesta Sites 独立运营实例

Sites Worker 通过主机已有的 HTTPS 证书访问 `https://www.vestaww.shop/_vesta_sites_760/`。Nginx 校验网关凭据后剥去该前缀，仅转发业务需要的标头。新应用收到的 Origin 是 Sites 公网域名，注册验证和找回密码邮件均以此生成链接。

| 资源 | 独立实例 |
| --- | --- |
| systemd 服务与 Linux 用户 | `vesta-sites-760` |
| 数据库与所有者 | `vesta_sites_760`，数据库只接受该所有者和数据库管理员 |
| Node 地址 | `127.0.0.1:3176` |
| 版本与当前链接 | `/opt/vesta-sites-760/releases/<版本>`、`/opt/vesta-sites-760/current` |
| 配置与初始凭据 | `/etc/vesta-sites-760/`，仅 root 可读 |
| 上传、备份 | `/var/lib/vesta-sites-760/uploads`、`/var/lib/vesta-sites-760/backups` |

## 安装和更新

在已配置 Vesta 的 Ubuntu 主机，从选定提交构建一个独立、root 所有且应用用户有读取权限的版本目录。依赖安装、Node、Chrome、中文字体要求见上层部署手册。版本目录应包含 `dist`、生产依赖、`scripts/operations.mjs`、`scripts/database.mjs` 和 `deploy`。安装脚本从原有 root 私有配置中仅复用 SMTP 连接与发件地址。首次安装时应确认新服务与旧服务并行所需的内存、磁盘空间及端口可用。

在独立版本目录内以 root 执行。两个变量分别为 Sites 工具返回的完整 HTTPS origin 和用户指定的管理邮箱。

```sh
flock -n /run/lock/vesta-sites-760.lock /usr/local/bin/node deploy/sites/provision.mjs "$SITE_ORIGIN" "$ADMIN_EMAIL"
```

程序创建专属账号、数据库和数据目录，通过已有运营初始化器建立管理员与默认规则。首次生成的账号文件为 `/etc/vesta-sites-760/admin.json`，网关密钥为同目录 `gateway.key`。可预先写入 root 所有、模式 0600 的网关文件，内容为 64 位小写十六进制随机值。重试沿用已生成的密钥、密码和数据。仅在首次初始化时需要管理邮箱。调用既有数据库前会核对数据库所有者、角色权限及专属连接。更新已有版本时先以此实例的服务账号运行备份。

将 `gateway.key` 的值通过受限通道写入 Sites 的 secret `VESTA_ORIGIN_KEY`，去掉结尾换行。通过已核对主机身份的私有连接交付管理员文件，也可使用操作者持有的一次性 RSA 公钥在服务器上分别对两个文件做 OAEP-SHA256 加密后传输，私钥始终留在操作者本机。收妥并核实登录后移除初始密码副本。云命令输出仅记录非敏感步骤和状态。

Nginx 只在原 HTTPS 虚拟主机中增加一条 include，根路径继续转给 3100。新路径仅接受 Worker 的 `X-Vesta-Sites-Key`；Worker 从平台可信的客户端地址重建 `X-Vesta-Client-IP`，Nginx 据此重建限流使用的来源地址。系统服务从根用户私有环境文件读取参数，应用按独立的系统用户运行。后台任务、备份/提醒、自动汇率、SMTP、Chromium PDF 等均使用这套运营服务。

## 验收和回退

- 离线运行 `node --test deploy/sites/config.test.mjs`。它使用仓库的 Nginx 模板和虚构站点 origin 检查配置的局部修改和幂等性。
- 安装时自动核对系统服务 PID 和回环监听、operations/PostgreSQL 健康、Nginx 语法、本机 HTTPS 域名证书、新路径无凭据返回 404、有效网关凭据返回健康状态。
- 部署 Sites Worker 后，在新 Site 域名使用空运营库验收登录与退出、Secure/HttpOnly/SameSite Cookie、来源约束、匿名访问拒绝、资源与 API 请求。可用 `CHECK_ORIGIN="$SITE_ORIGIN" ADMIN_CONFIG=/etc/vesta-sites-760/admin.json SITE_ORIGIN="$SITE_ORIGIN" node deploy/check-application.mjs` 做管理员验收。四个角色、并发写入、附件、双语 PDF、真实收件与隔离恢复按实际测试分别记录。验证旧站健康及构建指纹。
- `systemctl status vesta-sites-760` 和 `journalctl -u vesta-sites-760` 可在主机私下检查；`systemctl restart vesta-sites-760` 重启新服务。撤下独立入口时，仅移除本次增加的 include，核验 `nginx -t` 后重载 Nginx，停用新服务。保留独立数据库、备份及版本目录；涉及数据迁移的代码回退先在独立恢复库确认兼容性。
