# DUSTLINE · 尘境突袭

浏览器第一人称射击游戏，Three.js 客户端、Go WebSocket 服务和 SQLite 存档。网页与联机共用 8901 端口，桌面使用键鼠，手机建议横屏。当前为 V2 测试版。

## 开始游戏

- 单人可选人机歼灭和靶场。用武器库设置主武器、副武器、近战、投掷物及配件。单人可离线运行已加载的页面。
- 多人可直接快速匹配，也可从房间大厅加入，或创建 2–16 人房间。房主选择地图、模式、人数、补位 AI、时长和密码。邀请链接只带房号，密码另行分享。房主离开后由仍在线的真人接管。
- 在线人数按 WebSocket 会话计数，包括菜单和单人模式，不含机器人。同一用户打开多个标签页会重复计数。
- 支持自由混战、团队竞技、爆破、刀战、狙击、生化感染、生存突围。地图包括荒漠前哨、港口仓库、废弃小镇、雪域基地、地下设施、高楼天台。
- 爆破三局两胜，按 B 花 800 购买武器库选中的主武器及护甲。在地图中央按 E 安装或拆除炸弹。生存模式靠近绿色物资按 E 拾取。触屏用互动键执行购买或互动。
- 游客可直接游戏。注册用户在联机比赛结算时获得战绩、经验和金币。每日任务按 UTC 计算。提前离开不保存当场成绩。关注列表为单向收藏。

| 按键 | 功能 |
| --- | --- |
| WASD / Shift / 空格 / C | 移动、疾跑、跳跃、蹲伏或疾跑滑铲 |
| 鼠标左右键 | 攻击、瞄准 |
| 1 / 2 / 3、滚轮、R | 切换武器、换弹 |
| G / E / B | 投掷、互动、购买 |
| Tab / Enter / Esc | 联机战绩及延迟、聊天、打开菜单 |

## 从源码构建

推荐 Node.js 22.12+ 或 24、Go 1.23+。执行顺序很重要，Go 在编译时嵌入 Vite 生成的 dist 目录。

```sh
npm ci
npm run build
go test ./...
go build -o dustline .
ADDR=127.0.0.1:8901 ./dustline
```

打开 http://127.0.0.1:8901/ 。开发时可另开终端执行 npm run dev，前端将 /ws 和 /api 代理至本机 8901。修改前端后重新构建前端和 Go。地图碰撞数据在 maps.json，武器参数在 weapons.json。

## Linux x86_64 单文件部署

```sh
CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -ldflags="-s -w" -o dustline .
```

使用预编译包可跳过构建。解压后，在可写的专用目录内以普通用户执行以下命令。

```sh
chmod +x dustline
./dustline
```

默认监听所有网卡 8901。局域网访问 http://服务器IP:8901/ 。服务器首次运行在工作目录创建 dustline.db，可通过 DB_PATH 指定文件。升级时保留数据库，备份时先停止进程。房间与对局保存在单进程内存中。

### systemd

建议生产环境使用附带的服务单元。它以动态用户运行，数据库位于 /var/lib/dustline/dustline.db。先停止旧进程，已有存档需单独迁移并检查权限。

```sh
sudo install -D -m 755 dustline /opt/dustline/dustline
sudo install -m 644 dustline.service /etc/systemd/system/dustline.service
sudo systemctl daemon-reload
sudo systemctl enable --now dustline
sudo systemctl status dustline
```

管理功能默认关闭。需要时在仅 root 可读的 /etc/dustline.env 设置 ADMIN_KEY，使用独立随机长密钥，至少 16 字节。重启服务后从设置进入服务器管理。支持查看玩家、按账号封禁和解封、按 ID 移出、按房号关闭、设置新房人数上限。上限重启恢复为 16。日志使用 journalctl -u dustline 查看。不要把真实密钥写入源码或提交到 Git。

### HTTPS

公网登录和管理前配置 HTTPS。在 /etc/dustline.env 设置 ADDR=127.0.0.1:8901，重启服务，在启用 TLS 的 Nginx server 内反向代理整个站点，避免直接暴露后端端口。

```nginx
location / {
    proxy_pass http://127.0.0.1:8901;
    proxy_http_version 1.1;
    proxy_set_header Host $http_host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_read_timeout 60s;
}
```

## 当前边界

本版适合小规模试玩。断线会尝试重新加入，不能保留旧角色和当局分数。射击、伤害、换弹与得分由服务器判定，部分姿态与输入来自客户端。角色和武器为程序化模型，击杀回放由短时位置快照重建。尚未做 16 台真机并发压测、完整反作弊验证或生产安全审计。
