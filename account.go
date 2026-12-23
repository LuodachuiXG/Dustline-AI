package main

import (
	"crypto/rand"
	"crypto/subtle"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"golang.org/x/crypto/bcrypt"
	"log"
	_ "modernc.org/sqlite"
	"net/http"
	"os"
	"regexp"
	"strings"
	"time"
)

var db *sql.DB
var nick = regexp.MustCompile("^[一-龥a-zA-Z0-9_-]{2,16}$")

func storage() {
	path := os.Getenv("DB_PATH")
	if path == "" {
		path = "dustline.db"
	}
	var e error
	db, e = sql.Open("sqlite", path)
	if e != nil {
		log.Fatal(e)
	}
	db.SetMaxOpenConns(1)
	_, e = db.Exec(`PRAGMA busy_timeout=3000;
 CREATE TABLE IF NOT EXISTS users(name TEXT PRIMARY KEY,pw BLOB,ban INTEGER DEFAULT 0,coins INTEGER DEFAULT 0,skin INTEGER DEFAULT 0);
 CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,name TEXT,expires INTEGER);
 CREATE TABLE IF NOT EXISTS matches(name TEXT,mode TEXT,k INTEGER,d INTEGER,h INTEGER,win INTEGER,stamp INTEGER);
 CREATE TABLE IF NOT EXISTS friends(owner TEXT,name TEXT,PRIMARY KEY(owner,name));
 DELETE FROM sessions WHERE expires<unixepoch();`)
	if e != nil {
		log.Fatal(e)
	}
}
func identity(r *http.Request) string {
	var name string
	if c, e := r.Cookie("dl"); e == nil {
		db.QueryRow("SELECT s.name FROM sessions s JOIN users u ON s.name=u.name WHERE token=? AND expires>unixepoch() AND u.ban=0", c.Value).Scan(&name)
	}
	return name
}
func list(query string, args ...any) [][]any {
	a := [][]any{}
	rows, e := db.Query(query, args...)
	if e != nil {
		return a
	}
	defer rows.Close()
	cols, _ := rows.Columns()
	for rows.Next() {
		v := make([]any, len(cols))
		p := make([]any, len(cols))
		for i := range v {
			p[i] = &v[i]
		}
		if rows.Scan(p...) == nil {
			a = append(a, v)
		}
	}
	return a
}

var authLimit = make(chan struct{}, 3)

func account(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Content-Type", "application/json")
	var m struct {
		Op, Name, Pass, Key, Room string
		ID, Limit                 int
	}
	if r.Method != "POST" || r.Header.Get("X-Dustline") != "1" || json.NewDecoder(http.MaxBytesReader(w, r.Body, 2048)).Decode(&m) != nil {
		w.WriteHeader(400)
		return
	}
	reply := func(x any) { json.NewEncoder(w).Encode(x) }
	fail := func(s string) { reply(map[string]string{"error": s}) }
	name := identity(r)
	switch m.Op {
	case "register", "login":
		select {
		case authLimit <- struct{}{}:
			defer func() { <-authLimit }()
		default:
			fail("稍后再试")
			return
		}
		if !nick.MatchString(m.Name) || len(m.Pass) < 8 || len(m.Pass) > 72 {
			fail("昵称 2–16 字，密码 8–72 字节")
			return
		}
		if m.Op == "register" {
			h, _ := bcrypt.GenerateFromPassword([]byte(m.Pass), bcrypt.DefaultCost)
			if _, e := db.Exec("INSERT INTO users(name,pw) VALUES(?,?)", m.Name, h); e != nil {
				fail("昵称已存在或无法注册")
				return
			}
		} else {
			var h []byte
			db.QueryRow("SELECT pw FROM users WHERE name=? AND ban=0", m.Name).Scan(&h)
			if bcrypt.CompareHashAndPassword(h, []byte(m.Pass)) != nil {
				fail("账号或密码错误，或账号已停用")
				return
			}
		}
		name = m.Name
		var key [32]byte
		rand.Read(key[:])
		token := hex.EncodeToString(key[:])
		if _, e := db.Exec("INSERT INTO sessions VALUES(?,?,?)", token, name, time.Now().Add(7*24*time.Hour).Unix()); e != nil {
			fail("会话创建失败")
			return
		}
		http.SetCookie(w, &http.Cookie{Name: "dl", Value: token, Path: "/", HttpOnly: true, SameSite: http.SameSiteStrictMode, Secure: r.TLS != nil || r.Header.Get("X-Forwarded-Proto") == "https", MaxAge: 604800})
	case "logout":
		if c, e := r.Cookie("dl"); e == nil {
			db.Exec("DELETE FROM sessions WHERE token=?", c.Value)
		}
		name = ""
	case "friend":
		if name != "" && name != m.Name {
			db.Exec("INSERT OR IGNORE INTO friends SELECT ?,name FROM users WHERE name=?", name, m.Name)
		}
	case "skin":
		if name != "" {
			db.Exec("UPDATE users SET skin=1,coins=coins-100 WHERE name=? AND coins>=100 AND skin=0", name)
		}
	case "admin", "ban", "unban", "kick", "close", "limit":
		key := os.Getenv("ADMIN_KEY")
		if len(key) < 16 || subtle.ConstantTimeCompare([]byte(m.Key), []byte(key)) != 1 {
			fail("管理未启用或密钥无效")
			return
		}
		mu.Lock()
		if m.Op == "limit" && m.Limit >= 2 && m.Limit <= 16 {
			maxSeats = m.Limit
		}
		if m.Op == "ban" || m.Op == "unban" {
			db.Exec("UPDATE users SET ban=? WHERE name=?", m.Op == "ban", m.Name)
		}
		var online []string
		for p := range peers {
			if p.Bot {
				continue
			}
			if m.Op == "kick" && p.ID == m.ID || m.Op == "close" && p.room == m.Room && p.room != "" || m.Op == "ban" && p.account == m.Name && m.Name != "" {
				p.send(frame{Error: "管理员已将你移出房间"})
				leave(p)
				if m.Op == "ban" {
					p.blocked = true
				}
			}
			online = append(online, strings.Join([]string{itoa(p.ID), p.Name, p.room}, " · "))
		}
		mu.Unlock()
		log.Println("admin", m.Op, m.Name, m.ID, m.Room)
		reply(map[string]any{"online": online, "users": list("SELECT name,ban FROM users ORDER BY rowid DESC LIMIT 100")})
		return
	}
	reply(map[string]any{"name": name, "stats": list("SELECT coins,skin,coalesce(sum(k),0),coalesce(sum(d),0),coalesce(sum(h),0),coalesce(sum(win),0),coalesce(sum(CASE WHEN date(stamp,'unixepoch')=date('now') THEN k ELSE 0 END),0) FROM users LEFT JOIN matches USING(name) WHERE name=? GROUP BY name", name), "history": list("SELECT mode,k,d,win FROM matches WHERE name=? ORDER BY rowid DESC LIMIT 8", name), "rank": list("SELECT name,sum(k),sum(win) FROM matches GROUP BY name ORDER BY sum(k) DESC LIMIT 15"), "friends": list("SELECT name FROM friends WHERE owner=?", name)})
}
func record(p *peer, mode string, win bool) {
	if db == nil || p.account == "" {
		return
	}
	tx, e := db.Begin()
	if e != nil {
		return
	}
	defer tx.Rollback()
	coins := p.Score * 5
	if win {
		coins += 20
	}
	var n int
	tx.QueryRow("SELECT coalesce(sum(k),0) FROM matches WHERE name=? AND date(stamp,'unixepoch')=date('now')", p.account).Scan(&n)
	if n < 5 && n+p.Score >= 5 {
		coins += 30
	}
	if _, e = tx.Exec("INSERT INTO matches VALUES(?,?,?,?,?,?,unixepoch())", p.account, mode, p.Score, p.Deaths, p.Heads, win); e != nil {
		return
	}
	if _, e = tx.Exec("UPDATE users SET coins=coins+? WHERE name=?", coins, p.account); e == nil {
		tx.Commit()
	}
}
