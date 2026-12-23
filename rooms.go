package main

import (
	_ "embed"
	"encoding/json"
	"math"
	"math/rand/v2"
	"strconv"
	"strings"
	"time"
)

//go:embed weapons.json
var arsenal []byte

type gun struct {
	size, ms, dmg int
	reach         float64
}

var guns []gun

func init() {
	var a [][]any
	if json.Unmarshal(arsenal, &a) != nil {
		panic("weapons")
	}
	for _, v := range a {
		guns = append(guns, gun{int(v[1].(float64)), int(v[2].(float64)), int(v[3].(float64)), v[5].(float64)})
	}
}

var itoa = strconv.Itoa

type listing struct {
	Room, Mode              string
	Map, Limit, Count, Host int
	Locked, Waiting         bool
}
type effect struct {
	X, Z  float64
	Kind  string
	Until int64
}
type info struct {
	Crates [2]int
	listing
	Left, Plant, Round, Red, Blue int
	Radius                        float64
	Chat                          []string
	Effects                       []effect
	Loot                          [][2]float64
}
type arena struct {
	info
	pass            string
	minutes, fill   int
	end, bomb, step time.Time
}

var arenas = map[string]*arena{}
var maxSeats = 16

func humans() int {
	n := 0
	for p := range peers {
		if !p.Bot {
			n++
		}
	}
	return n
}
func walk(room string, x, z float64) bool {
	if math.Abs(x) > 19.11 || math.Abs(z) > 19.11 {
		return false
	}
	a := arenas[room]
	for i, b := range crates {
		if a.Crates[i] > 0 && x > b.Min[0]-.39 && x < b.Max[0]+.39 && z > b.Min[2]-.39 && z < b.Max[2]+.39 {
			return false
		}
	}
	for _, b := range maps[a.Map] {
		if x > b.Min[0]-.39 && x < b.Max[0]+.39 && z > b.Min[2]-.39 && z < b.Max[2]+.39 {
			return false
		}
	}
	return true
}
func (a *arena) line(s string) {
	a.Chat = append(a.Chat, s)
	if len(a.Chat) > 6 {
		a.Chat = a.Chat[1:]
	}
}
func (a *arena) teams() bool { return a.Mode == "team" || a.Mode == "bomb" || a.Mode == "infection" }
func (a *arena) team() int {
	if !a.teams() {
		return 0
	}
	n := 0
	for _, p := range members(a.Room) {
		if p.Team == 1 {
			n++
		} else if p.Team == 2 {
			n--
		}
	}
	if a.Mode == "infection" {
		for _, p := range members(a.Room) {
			if p.Team == 2 {
				return 1
			}
		}
		return 2
	}
	if n > 0 || a.Mode == "infection" {
		return 2
	}
	return 1
}
func (p *peer) loadAmmo() {
	for i, n := range p.Load {
		p.Ammo[i] = guns[n].size
	}
	p.Weapon = p.Load[0]
}
func (a *arena) fillBots() {
	for len(members(a.Room)) < a.fill {
		seq++
		p := &peer{player: player{ID: seq, Bot: true, Ready: true, Name: "AI-" + itoa(seq), room: a.Room, Team: a.team(), Load: [3]int{1, 11, 13}}}
		if a.Mode == "survival" {
			p.Load[0] = 11
		}
		if a.Mode == "sniper" {
			p.Load[0] = 6
		}
		peers[p] = true
		p.respawn(time.Now())
		p.next = time.Now().Add(2 * time.Second)
	}
}
func leave(p *peer) {
	a := arenas[p.room]
	p.room = ""
	if a == nil {
		return
	}
	if p.Bot {
		delete(peers, p)
	}
	host := 0
	for _, q := range members(a.Room) {
		if !q.Bot && (host == 0 || q.ID < host) {
			host = q.ID
		}
	}
	if host == 0 {
		for _, q := range members(a.Room) {
			delete(peers, q)
		}
		delete(arenas, a.Room)
		return
	}
	if a.Host == p.ID {
		a.Host = host
	}
	a.line(p.Name + " 离开")
	a.fillBots()
}
func (p *peer) join(m command, now time.Time) {
	fail := func(s string) { p.send(frame{Error: s}) }
	if p.room != "" || !code.MatchString(m.Room) || len(m.Pass) > 48 {
		fail("房间号或密码无效")
		return
	}
	switch m.Mode {
	case "team", "bomb", "knife", "sniper", "infection", "survival":
	default:
		m.Mode = "ffa"
	}
	if m.Map < 0 || m.Map >= len(maps) {
		m.Map = 0
	}
	room := m.Room
	if room == "" {
		m.Pass = ""
		for i := 1; ; i++ {
			room = "PUB" + itoa(i)
			a := arenas[room]
			if a == nil || a.Mode == m.Mode && a.Map == m.Map && !a.Locked && !a.Waiting && (a.Mode != "survival" || a.Radius >= 27) && len(members(room)) < a.Limit {
				break
			}
		}
	}
	a := arenas[room]
	if a == nil || len(members(room)) == 0 {
		if m.Limit < 2 || m.Limit > maxSeats {
			m.Limit = maxSeats
		}
		if m.Minutes < 1 || m.Minutes > 30 {
			m.Minutes = 5
		}
		a = &arena{minutes: m.Minutes, pass: m.Pass, info: info{listing: listing{Room: room, Mode: m.Mode, Map: m.Map, Limit: m.Limit, Host: p.ID, Locked: m.Pass != "", Waiting: m.Op == "create"}, Round: 1, Radius: 29}}
		a.fill = min(m.Limit, max(0, m.Bots+1))
		a.reset(now)
		arenas[room] = a
	} else if m.Op == "create" {
		fail("此房号已被使用")
		return
	} else if a.pass != m.Pass {
		fail("房间密码不正确")
		return
	}
	if len(members(room)) >= a.Limit {
		for _, q := range members(room) {
			if q.Bot {
				delete(peers, q)
				break
			}
		}
	}
	if len(members(room)) >= a.Limit {
		fail("房间已满")
		return
	}
	if a.Mode == "survival" && !a.Waiting && a.Radius < 27 {
		fail("生存局已开始")
		return
	}
	name := "游客" + itoa(p.ID)
	if nick.MatchString(m.Name) {
		name = "·" + m.Name
	}
	if p.account != "" {
		name = p.account
	}
	if m.Load[0] < 0 || m.Load[0] > 9 || m.Load[1] < 10 || m.Load[1] > 12 || m.Load[2] < 13 || m.Load[2] > 14 {
		m.Load = [3]int{0, 12, 13}
	}
	if a.Mode == "sniper" && m.Load[0] != 7 {
		m.Load[0] = 6
	}
	if a.Mode == "bomb" || a.Mode == "survival" {
		m.Load[0] = 11
	}
	team := a.team()
	if a.teams() && (m.Team == 1 || m.Team == 2) && a.Mode != "infection" {
		team = m.Team
	}
	p.player = player{ID: p.ID, Name: name, room: room, Team: team, Life: p.Life, Ready: a.Host == p.ID, Load: m.Load, Cash: 1000}
	p.respawn(now)
	a.line(name + " 加入")
	a.fillBots()
}
func (a *arena) reset(now time.Time) {
	a.end = now.Add(time.Duration(a.minutes) * time.Minute)
	a.Crates = [2]int{100, 100}
	a.bomb = time.Time{}
	a.Plant = 0
	a.Radius = 29
	a.Loot = [][2]float64{{0, 14}, {0, -14}, {17, 0}, {-17, 0}, {3, 3}, {-3, -3}}
}
func (a *arena) finish(id, team int, why string) {
	if arenas[a.Room] != a {
		return
	}
	if a.Mode == "bomb" && team != 0 {
		if team == 1 {
			a.Blue++
		} else {
			a.Red++
		}
		if a.Red < 2 && a.Blue < 2 {
			a.Round++
			a.reset(time.Now())
			a.line(why + " · 第 " + itoa(a.Round) + " 回合")
			for _, q := range members(a.Room) {
				q.Cash += 800
				q.Load[0] = 11
				q.respawn(time.Now())
			}
			return
		}
	}
	for _, q := range members(a.Room) {
		win := q.ID == id || team != 0 && q.Team == team
		label := "战败"
		if win {
			label = "胜利"
		} else if id == 0 && team == 0 {
			label = "平局"
		}
		record(q, a.Mode, win)
		q.room = ""
		if q.Bot {
			delete(peers, q)
		} else {
			q.send(frame{Winner: id, Result: label + " · " + why + " · 击败 " + itoa(q.Score) + " / 阵亡 " + itoa(q.Deaths)})
		}
	}
	delete(arenas, a.Room)
}
func (a *arena) action(p *peer, m command, now time.Time) {
	switch m.Op {
	case "chat":
		if now.After(p.chatAt) && len(m.Text) <= 180 && strings.TrimSpace(m.Text) != "" {
			p.chatAt = now.Add(time.Second)
			a.line(p.Name + " · " + m.Text)
		}
	case "ready":
		p.Ready = !p.Ready
	case "team":
		if a.Waiting && a.teams() && a.Mode != "infection" {
			p.Team = 3 - p.Team
		}
	case "kick":
		if a.Host == p.ID {
			for _, q := range members(a.Room) {
				if q.ID == m.Target && q != p && !q.Bot {
					q.send(frame{Error: "已被房主移出"})
					leave(q)
				}
			}
		}
	case "start":
		if p.ID == a.Host && a.Waiting {
			for _, q := range members(a.Room) {
				if !q.Ready && q != p {
					a.line("等待其他玩家准备")
					return
				}
			}
			if a.teams() {
				var blue, red bool
				for _, q := range members(a.Room) {
					blue = blue || q.Team == 1
					red = red || q.Team == 2
				}
				if !blue || !red {
					a.line("双方都需要至少一名成员")
					return
				}
			}
			a.Waiting = false
			for _, q := range members(a.Room) {
				if q.Bot {
					q.next = now.Add(3 * time.Second)
				}
			}
			a.reset(now)
		}
	case "use":
		if p.HP == 0 || a.Waiting {
			return
		}
		if a.Mode == "bomb" && math.Hypot(p.X, p.Z) < 3 {
			if p.Team == 1 && a.bomb.IsZero() {
				a.bomb = now.Add(30 * time.Second)
				a.line("炸弹已安装")
			} else if p.Team == 2 && !a.bomb.IsZero() {
				a.finish(0, 2, "拆弹成功")
			}
		}
		if a.Mode == "survival" {
			for i, l := range a.Loot {
				if math.Hypot(p.X-l[0], p.Z-l[1]) < 2 {
					p.Load[0] = rand.IntN(10)
					p.loadAmmo()
					p.Armor = 50
					p.HP = 100
					a.Loot = append(a.Loot[:i], a.Loot[i+1:]...)
					break
				}
			}
		}
	case "buy":
		if !a.Waiting && a.Mode == "bomb" && p.HP > 0 && p.Cash >= 800 && m.Target >= 0 && m.Target <= 9 && p.Load[0] == 11 {
			p.Cash -= 800
			p.Load[0] = m.Target
			p.loadAmmo()
			p.Armor = 35
		}
	}
}
func (a *arena) update(now time.Time, tick int) {
	if a.Waiting {
		return
	}
	a.Left = max(0, int(a.end.Sub(now).Seconds()))
	if !a.bomb.IsZero() {
		a.Plant = max(1, int(a.bomb.Sub(now).Seconds()))
		if now.After(a.bomb) {
			a.finish(0, 1, "炸弹引爆")
			return
		}
	}
	for i := len(a.Effects) - 1; i >= 0; i-- {
		if now.UnixMilli() > a.Effects[i].Until {
			a.Effects = append(a.Effects[:i], a.Effects[i+1:]...)
		}
	}
	group := members(a.Room)
	if len(group) == 0 {
		delete(arenas, a.Room)
		return
	}
	if len(group) < 2 {
		a.end = now.Add(time.Duration(a.minutes) * time.Minute)
	}
	if a.Mode == "survival" {
		a.Radius = math.Max(1, 29*float64(a.Left)/float64(60*a.minutes))
	}
	alive, blue, red, last, top := 0, 0, 0, 0, group[0]
	for _, p := range group {
		if !p.reloadAt.IsZero() && now.After(p.reloadAt) {
			i := p.reloadSlot
			p.Ammo[i] = guns[p.Load[i]].size
			p.reloadAt = time.Time{}
		}
		if p.HP == 0 && a.Mode != "bomb" && a.Mode != "survival" && now.After(p.dead) {
			p.respawn(now)
		}
		if p.HP > 0 && a.Mode == "survival" && tick%20 == 0 && math.Hypot(p.X, p.Z) > a.Radius {
			p.hurt(p, 15, false, now)
		}
		if p.HP > 0 && p.Bot && tick%3 == 0 {
			p.Y = 1.6 + floorHeight(a.Map, p.X, p.Z)
			var t *peer
			near := 100.
			for _, q := range group {
				if q != p && q.HP > 0 && (q.Team == 0 || q.Team != p.Team) {
					if d := math.Hypot(q.X-p.X, q.Z-p.Z); d < near {
						t = q
						near = d
					}
				}
			}
			if t != nil {
				p.Yaw = math.Atan2(p.X-t.X, p.Z-t.Z)
				p.Pitch = -.02
				slot := 0
				if a.Mode == "knife" || a.Mode == "infection" && p.Team == 2 {
					slot = 2
				}
				if near > 1.5 {
					for _, turn := range []float64{0, 1.5, -1.5} {
						x, z := p.X-.57*math.Sin(p.Yaw+turn), p.Z-.57*math.Cos(p.Yaw+turn)
						if walk(a.Room, x, z) {
							p.X, p.Z = x, z
							break
						}
					}
				}
				if p.Ammo[0] == 0 && p.reloadAt.IsZero() {
					p.reloadSlot = 0
					p.reloadAt = now.Add(2 * time.Second)
				}
				if a.Mode == "bomb" && math.Hypot(p.X, p.Z) < 3 && rand.Float64() < .14 {
					a.action(p, command{Op: "use"}, now)
					if arenas[a.Room] != a {
						return
					}
				}
				if rand.Float64() < .19 {
					p.fire(slot, now)
					if arenas[a.Room] != a {
						return
					}
				}
			}
		}
		if p.Score > top.Score {
			top = p
		}
		if p.HP > 0 {
			alive++
			last = p.ID
			if p.Team == 1 {
				blue++
			} else if p.Team == 2 {
				red++
			}
		}
	}
	if len(group) < 2 {
		return
	}
	if a.Mode == "survival" && alive <= 1 {
		a.finish(last, 0, "最后生还")
		return
	}
	if a.Mode == "bomb" {
		if red == 0 {
			a.finish(0, 1, "防守方全灭")
			return
		}
		if a.bomb.IsZero() && (blue == 0 || now.After(a.end)) {
			a.finish(0, 2, "防守成功")
		}
		return
	}
	if a.Mode == "infection" {
		humans := 0
		for _, q := range group {
			if q.Team == 1 {
				humans++
			}
		}
		if humans == 0 {
			a.finish(0, 2, "全员感染")
		} else if now.After(a.end) {
			a.finish(0, 1, "人类守住阵地")
		}
		return
	}
	if now.After(a.end) {
		if a.Mode == "team" {
			side := 0
			if a.Blue > a.Red {
				side = 1
			} else if a.Blue < a.Red {
				side = 2
			}
			a.finish(0, side, "时间到")
		} else {
			for _, p := range group {
				if p != top && p.Score == top.Score {
					a.finish(0, 0, "时间到")
					return
				}
			}
			a.finish(top.ID, 0, "时间到")
		}
	}
}
