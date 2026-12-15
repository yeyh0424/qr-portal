# qr-portal · 二维码入口站

> 全部网站的专属二维码入口页：管理员登入后展示 / 下载各站二维码，Node 零依赖。
> A QR-code portal for a self-hosted site ecosystem: admin login, per-site QR codes, zero-dependency Node server.

[![Live Demo](https://img.shields.io/badge/Live%20Demo-qr.zzurvanaes.info-00c8ff)](https://qr.zzurvanaes.info)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
![Node](https://img.shields.io/badge/Node.js-%E9%9B%B6%E4%BE%9D%E8%B5%96-339933)

## 🌐 在线演示

**https://qr.zzurvanaes.info** （管理员登入制；演示站帐号不公开，访问凭据可邮件向站长索取）

## ✨ 功能特性

- **管理员登入**：scrypt 密码哈希 + HMAC 签名会话（7 天），明文密码不落盘
- **防爆破**：同一 IP 连续失败 8 次锁定 15 分钟
- **免登入二维码密钥**：`/auto?k=<token>` 验证通过即发会话；重生成 `auto-token.txt` 即可作废旧码
- **全站二维码页**：内嵌 qrcode.js（`vendor/`，本地生成无外部请求），覆盖公开站与受保护站
- **页面直读**：优先直读指定源文件（改动即时生效），不可用时回退站内快照 `page.html`
- **受保护站点网关链接**：自动拼接访问码入口（**访问码本身不公开**，仓库副本已置空）

## 🛠 技术栈

Node 原生 `http / fs / crypto`，零外部依赖；仅绑 127.0.0.1 + Cloudflare 命名隧道。

## 🚀 本地运行

1. 生成管理员凭据（首次必须，`auth.json` 不入库）：

```bash
node -e "const c=require('crypto');const salt=c.randomBytes(16).toString('hex');const N=16384,r=8,p=1;const hash=c.scryptSync('换成你的密码',salt,64,{N,r,p}).toString('hex');require('fs').writeFileSync('auth.json',JSON.stringify({username:'admin',salt,N,r,p,hash},null,2))"
```

2. 启动：

```bash
node server.cjs
# 打开 http://127.0.0.1:8796
```

环境变量：`QR_PORT`（默认 8796）、`QR_PUBLIC_ORIGIN`、`QR_SOURCE`（可选，页面源文件路径；默认指向作者桌面原件，外部部署自动回退 `page.html`）。

`secret.txt`（会话密钥）与 `auto-token.txt`（免登入密钥）首次启动自动生成，均不入库。

## 📁 目录结构

```
server.cjs        # Node 零依赖服务器（登入 / 会话 / 限速 / 页面直读）
page.html         # 二维码入口页快照（含内嵌 qrcode.js 调用）
make-auto-qr.cjs  # 免登入二维码生成工具
vendor/           # qrcode.js（MIT）
```

## 🔒 安全说明

- 仓库**不含** `auth.json` / `secret.txt` / `auto-token.txt`（运行时生成或按上文自行创建）
- 受保护站点的访问码在仓库副本中已置空为占位；真实访问码不公开

## 📄 License

[MIT](LICENSE) © 2026 叶宥宏 (yeyh0424)