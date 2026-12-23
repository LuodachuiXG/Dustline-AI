# DUSTLINE 尘境突袭

桌面键鼠游戏，使用 Three.js、Vite 和 Go WebSocket。单人模式支持 1–12 名 AI 敌人、0–6 名队友及三档难度。多人模式是 2–8 人自由对战，阵亡 2.5 秒后重生，先完成 10 次击败获胜。房间号留空进入公共房间，或输入相同的 1–10 位英文字母或数字。房间号不提供身份认证。在线数统计所有已连接页面，同一用户多个标签页分别计数。断线退出对局，页面自动重连后可重新加入。房间和分数仅保留在单个 Go 进程的内存里。

WASD 移动，左 Shift 跑动，鼠标转向，左键攻击，右键瞄准，R 换弹，1、2、3 或滚轮切换步枪、手枪、战术刀，Esc 打开菜单。多人局中打开菜单不会暂停比赛。

## Linux x86_64 部署
解压预编译包，进入 dustline 所在目录，以普通用户运行以下命令。程序内嵌网页，无需 Node.js、Go 或数据库。

    chmod +x dustline
    ./dustline

访问 http://服务器IP:8901/ ，直连时需允许 TCP 8901 入站。退出进程将停止服务。长期运行建议用 systemd 管理，设置 Restart=on-failure。

使用宝塔或 Nginx 时可运行 ADDR=127.0.0.1:8901 ./dustline ，站点启用 HTTPS，并将整个站点反代给 Go。保留域名及端口，启用 WebSocket。例如在站点 server 块中配置以下 location，替换原有的同名规则。

    location / {
        proxy_pass http://127.0.0.1:8901;
        proxy_http_version 1.1;
        proxy_set_header Host $http_host;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_read_timeout 60s;
    }

## 从源码构建
使用 Node.js 22.12+ 或 24、Go 1.22+。必须先生成 dist，再编译 Go。修改网页后也要重新打包并编译。

    npm ci
    npm run build
    go test ./...
    go build -o dustline .
    ./dustline

本地前端热更新可在 Go 运行后另开终端执行 npm run dev。Vite 将 /ws 代理到本机 8901。仅部署 dist 可玩单人，无法使用联机和人数统计。地图遮挡数据在 terrain.json，调整地图时同步修改 main.js 中的模型。

当前适合小规模好友对战。服务器判定命中、遮挡、射速、伤害和得分，客户端控制弹药与换弹，未提供账号系统或完整反作弊。
