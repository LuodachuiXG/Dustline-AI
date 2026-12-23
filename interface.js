import guns from "./weapons.json";
const $ = (s) => document.querySelector(s);
export const modes = {
  ffa: "自由混战",
  team: "团队竞技",
  bomb: "爆破行动",
  sniper: "狙击对决",
  knife: "刀战",
  infection: "生化感染",
  survival: "生存突围",
};
export const titles = [
  "荒漠前哨",
  "港口仓库",
  "废弃小镇",
  "雪域基地",
  "地下设施",
  "高楼天台",
];
const rules = {
  ffa: "自由装备，先击败 10 人获胜。",
  team: "红蓝对抗，先得 20 分获胜。",
  bomb: "三局两胜。B 购买，蓝方在中央按 E 安装，红方按 E 拆除。",
  sniper: "仅可使用狙击枪，先得 10 分。",
  knife: "仅可使用近战武器，先得 10 分。",
  infection: "红方近战感染蓝方，蓝方坚持到时间结束。",
  survival: "靠近物资按 E 拾取，避开缩小的毒圈，存活到最后。",
};
const panel = $("#panel"),
  body = $("article"),
  out = $("output");
export const prefs = Object.assign(
  {
    nick: "",
    load: [0, 12, 13],
    sense: 1,
    volume: 0.65,
    quality: 1,
    color: "#ffffff",
    utility: 0,
    skin: 0,
    mod: 0,
  },
  JSON.parse(localStorage.dustline || "{}"),
);
export function save() {
  localStorage.dustline = JSON.stringify(prefs);
}
export function popup(title, content) {
  $("#title").textContent = title;
  body.innerHTML = content;
  out.textContent = "";
  if (!panel.open) panel.showModal();
}
export function closePanel() {
  panel.close();
}
const button = (id, text) => '<button id="' + id + '">' + text + "</button>";
function field(label, html) {
  return "<label>" + label + html + "</label>";
}
function options(list, start = 0) {
  return list
    .map((n, i) => '<option value="' + (i + start) + '">' + n + "</option>")
    .join("");
}
function select(id, label, list, start = 0) {
  return field(
    label,
    '<select id="' + id + '">' + options(list, start) + "</select>",
  );
}
export const escapeHtml = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
export async function api(op, extra = {}) {
  try {
    let res = await fetch("/api", {
      method: "POST",
      headers: { "X-Dustline": "1", "Content-Type": "application/json" },
      body: JSON.stringify({ op, ...extra }),
    });
    let data = await res.json();
    if (data.error) throw Error(data.error);
    return data;
  } catch (err) {
    out.textContent =
      err instanceof SyntaxError ? "联机服务不可用" : err.message;
    return null;
  }
}
window.addEventListener("profileupdate", (e) => update(e.detail));
let profile;
export function setup({ start, rooms, mode, resize }) {
  $("#close").onclick = closePanel;
  $("#map").innerHTML = options(titles);
  $("#map").onchange = () => {
    $("footer").textContent =
      "0" + (+$("#map").value + 1) + "　 /　 " + titles[$("#map").value];
  };
  $("#mode").innerHTML = Object.entries(modes)
    .map(([v, n]) => '<option value="' + v + '">' + n + "</option>")
    .join("");
  $("#mode").onchange = () =>
    ($("#rules").textContent = rules[$("#mode").value]);
  $("#mode").onchange();
  const invited = new URLSearchParams(location.search).get("room");
  if (invited && /^[A-Z0-9]{1,10}$/.test(invited)) {
    mode(true);
    $("#room").value = invited;
  }
  $("#settings").onclick = () => {
    popup(
      "游戏设置",
      field(
        "鼠标 / 触屏灵敏度",
        '<input id="sense" type="range" min=".25" max="3" step=".05">',
      ) +
        field(
          "音量",
          '<input id="volume" type="range" min="0" max="1" step=".05">',
        ) +
        field("准星颜色", '<input type="color" id="color">') +
        select("quality", "渲染精度", ["节能 75%", "均衡 100%", "精细 150%"]) +
        button("admin", "服务器管理"),
    );
    for (let id of ["sense", "volume", "color", "quality"]) {
      let el = $("#" + id);
      el.value = prefs[id];
      el.oninput = () => {
        prefs[id] = id === "color" ? el.value : +el.value;
        save();
        resize();
      };
    }
    $("#admin").onclick = admin;
  };
  $("#armory").onclick = () => {
    const list = guns.map((g) => g[0]);
    popup(
      "武器库",
      select("primary", "主武器", list.slice(0, 10)) +
        select("side", "副武器", list.slice(10, 13), 10) +
        select("blade", "近战", list.slice(13), 13) +
        select("grenade", "投掷物 · G", ["破片手雷", "烟雾弹", "闪光弹"]) +
        select("mod", "配件", [
          "标准",
          "垂直握把 · 降低后坐",
          "倍率镜 · 放大瞄准",
        ]) +
        select(
          "skin",
          "涂装",
          profile?.stats?.[0]?.[1] ? ["原厂", "沙暴金"] : ["原厂"],
        ) +
        '<pre id="spec"></pre>更改自动保存。爆破与生存模式初始配发手枪。',
    );
    function spec() {
      let [n, c, t, d, , r] = guns[prefs.load[0]];
      $("#spec").textContent =
        n +
        "　伤害 " +
        d +
        "　弹匣 " +
        c +
        "　射速 " +
        Math.round(60000 / t) +
        "/分　射程 " +
        r +
        "m";
    }
    ["primary", "side", "blade", "grenade", "mod", "skin"].forEach((id, i) => {
      let el = $("#" + id),
        k = i === 3 ? "utility" : id;
      el.value = i < 3 ? prefs.load[i] : prefs[k];
      el.onchange = () => {
        if (i < 3) prefs.load[i] = +el.value;
        else prefs[k] = +el.value;
        save();
        spec();
      };
    });
    spec();
  };
  $("#browse").onclick = () => {
    popup(
      "房间大厅",
      '<div id="list"></div>' +
        button("refresh", "刷新") +
        button("quick", "快速匹配"),
    );
    const rs = rooms();
    $("#list").innerHTML =
      rs
        .map(
          (a, i) =>
            '<div class="line">' +
            escapeHtml(a.Room) +
            "　" +
            titles[a.Map] +
            " · " +
            modes[a.Mode] +
            "　" +
            a.Count +
            "/" +
            a.Limit +
            (a.Locked ? " 🔒" : "") +
            button("pick" + i, "选择") +
            "</div>",
        )
        .join("") || "当前暂无房间，快速匹配可开启新对局。";
    rs.forEach(
      (a, i) =>
        ($("#pick" + i).onclick = () => {
          $("#room").value = a.Room;
          $("#mode").value = a.Mode;
          $("#mode").onchange();
          $("#map").value = a.Map;
          $("#map").onchange();
          closePanel();
          if (a.Locked) $("#pass").focus();
        }),
    );
    $("#refresh").onclick = $("#browse").onclick;
    $("#quick").onclick = () => {
      $("#room").value = $("#pass").value = "";
      closePanel();
      start();
    };
  };
  $("#create").onclick = () => {
    popup(
      "创建房间",
      titles[$("#map").value] +
        "　/　" +
        modes[$("#mode").value] +
        field("房间号", '<input id="code" maxlength="10">') +
        field(
          "密码 · 可选",
          '<input id="secret" type="password" maxlength="16">',
        ) +
        field(
          "人数上限",
          '<input id="limit" type="number" min="2" max="16" value="16">',
        ) +
        field(
          "补位机器人",
          '<input id="fill" type="number" min="0" max="15" value="3">',
        ) +
        field(
          "时长（分钟）",
          '<input id="minutes" type="number" min="1" max="30" value="5">',
        ) +
        select("team", "阵营", ["自动", "蓝方", "红方"]) +
        button("go", "进入准备室"),
    );
    $("#code").value =
      $("#room").value || Math.random().toString(36).slice(2, 8).toUpperCase();
    $("#secret").value = $("#pass").value;
    $("#go").onclick = () => {
      let code = $("#code").value.toUpperCase();
      if (!/^[A-Z0-9]{1,10}$/.test(code) || body.querySelector(":invalid")) {
        out.textContent = "检查房号和人数设置";
        return;
      }
      $("#room").value = code;
      $("#pass").value = $("#secret").value;
      closePanel();
      start({
        op: "create",
        limit: +$("#limit").value,
        bots: +$("#fill").value,
        minutes: +$("#minutes").value,
        team: +$("#team").value,
      });
    };
  };
  $("#profile").onclick = () => showProfile();
  api("profile").then(update);
}
function update(data) {
  if (!data) return;
  profile = data;
  $("#profile").textContent = data.name || prefs.nick || "游客";
  if (!data.stats[0]?.[1]) prefs.skin = 0;
}
function showProfile() {
  let a = profile || { rank: [] },
    s = a.stats?.[0] || [];
  popup(
    a.name || "个人档案",
    (a.name
      ? "<pre>Lv." +
        (1 + Math.floor(s[2] / 10)) +
        "　经验 " +
        s[2] * 10 +
        "　金币 " +
        s[0] +
        "　胜场 " +
        s[5] +
        "\n击败 " +
        s[2] +
        "　阵亡 " +
        s[3] +
        "　K/D " +
        (s[2] / Math.max(s[3], 1)).toFixed(2) +
        "　爆头率 " +
        Math.round((s[4] * 100) / Math.max(s[2], 1)) +
        "%\n每日击败 5 人 · " +
        Math.min(5, s[6]) +
        "/5　奖励 30 金币\n勋章 " +
        (s[2] >= 100 ? "百人斩" : s[2] ? "初战告捷" : "待解锁") +
        "</pre>" +
        button("skinbuy", s[1] ? "沙暴金已解锁" : "100 金币兑换沙暴金") +
        button("logout", "退出账号") +
        "<pre>最近战绩\n" +
        a.history
          .map(
            ([m, k, d, w]) =>
              modes[m] + "　" + k + " / " + d + "　" + (w ? "胜" : "未胜"),
          )
          .join("\n") +
        "</pre>" +
        field("关注玩家", '<input id="pal" maxlength="16">') +
        button("friend", "添加关注") +
        escapeHtml(a.friends.flat().join("、"))
      : field("昵称", '<input id="nick" maxlength="16">') +
        field(
          "密码",
          '<input id="pw" type="password" placeholder="至少 8 位">',
        ) +
        button("guest", "保存游客昵称") +
        button("login", "登录") +
        button("register", "注册")) +
      "<pre>全服排行　/　击败 · 胜场\n" +
      a.rank
        .map(([n, k, w], i) =>
          escapeHtml(i + 1 + ". " + n + "　" + k + " · " + w),
        )
        .join("\n") +
      "</pre>",
  );
  if (!a.name) {
    $("#nick").value = prefs.nick;
    $("#guest").onclick = () => {
      prefs.nick = $("#nick").value.trim();
      save();
      $("#profile").textContent = prefs.nick || "游客";
      closePanel();
    };
  }
  for (let op of ["login", "logout", "register", "skinbuy", "friend"])
    if ($("#" + op))
      $("#" + op).onclick = async () => {
        const data = await api(op === "skinbuy" ? "skin" : op, {
          name: $("#nick")?.value || $("#pal")?.value,
          pass: $("#pw")?.value,
        });
        if (data) {
          if (["friend", "skinbuy"].includes(op)) {
            update(data);
            showProfile();
          } else location.reload();
        }
      };
}
function admin() {
  popup(
    "服务器管理",
    field("管理员密钥", '<input id="key" type="password">') +
      field("昵称 / 房号 / ID / 人数", '<input id="target">') +
      ["查看", "封禁", "解封", "移出", "关闭房间", "调整新房上限"]
        .map((t, i) => button("action" + i, t))
        .join("") +
      '<pre id="result"></pre>',
  );
  ["admin", "ban", "unban", "kick", "close", "limit"].forEach(
    (op, i) =>
      ($("#action" + i).onclick = async () => {
        let v = $("#target").value;
        if (i && !v) return;
        if (
          i &&
          !confirm("确认执行 " + $("#action" + i).textContent + " " + v + "？")
        )
          return;
        let data = await api(op, {
          key: $("#key").value,
          name: v,
          room: v,
          id: +v || 0,
          limit: +v || 0,
        });
        if (data)
          $("#result").textContent =
            "在线玩家\n" +
            data.online.join("\n") +
            "\n账号\n" +
            data.users.map(([n, b]) => n + (b ? " · 已封禁" : "")).join("\n");
      }),
  );
}
