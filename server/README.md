# 内测服务端（零依赖）

## 启动

```
node server/server.js
```

- 地址：http://127.0.0.1:8770/ （队员端 `index.html`，管理端 `admin.html`）
- 首次访问自动建库：`server/data/app.db`（node:sqlite，**无需安装任何依赖**，Node 22+ 自带）
- 环境变量：`PORT`（默认 8770）、`HOST`（默认 127.0.0.1）、`BSR_PW`（初始口令，默认 bsr@2026）、`SECRET`（会话签名，缺省随机——**重启即全员掉线**，长期内测请固定）

## 架构

| 项 | 做法 |
| --- | --- |
| 会话 | HMAC 签名 token 存 SQLite，httpOnly Cookie 下发，12 小时；退出即销毁 |
| 口令 | scrypt 加盐存储（member/admin 各一份，首次启动从 BSR_PW 播种） |
| 限流 | 同 IP+账号 5 次失败锁 15 分钟 |
| 数据 | 单文档工作台状态（任务/物资/日志/日报/项目/变更/批次/验收证据），rev 乐观并发 |
| 冲突 | 带旧 rev 写入 → 409，前端自动拉最新并提示「队友刚更新了数据」 |
| 合并 | 顶层键合并：队员端写 S/TASKS/…，管理端写 admin/…，互不覆盖 |
| 审计 | login_ok/login_fail/login_lock/logout/state_save/state_conflict 全留痕（`GET /api/audit` 仅管理员） |
| 静态 | 只服务 prototype/ 白名单目录，防路径穿越；nosniff + X-Frame-Options |

## API

```
POST /api/login        {id, pw}     队员登录（BSR-001～012）
POST /api/admin/login  {pw}         管理员登录
POST /api/logout                    退出
GET  /api/me                        当前会话
GET  /api/meta                      服务端元信息（版本/rev，免鉴权）
GET  /api/state                     读工作台状态
POST /api/state {rev, state}        存状态（≤2MB，rev 冲突返 409）
GET  /api/audit                     审计（仅管理员）
```

## 内测须知

1. 数据存单文件 SQLite，**备份 = 复制 app.db**；重置 = 删掉 app.db 重启（下次访问自动重新灌样例）。
2. 队员端每 20 秒轮询一次服务端；管理端改完数据，队员页最迟 20 秒看到。
3. 仅限本机/局域网内测：HTTP 无 TLS、口令是共享的，不要把 8770 暴露到公网。对外部署必须 HTTPS + 独立账号。
4. 测试：`cd tools && npm i playwright-core && node beta-e2e.js`（17 项端到端）。
