package main

import (
	"embed"
	"encoding/json"
	"github.com/gorilla/websocket"
	"io/fs"
	"log"
	"math"
	"net/http"
	"os"
	"regexp"
	"sync"
	"time"
)

//go:embed dist
var site embed.FS

//go:embed maps.json
var terrain []byte

type vec [3]float64

var crates = []box{{vec{2.4, 0, 13.4}, vec{3.6, 1.82, 14.6}}, {vec{-3.6, 0, -14.6}, vec{-2.4, 1.82, -13.4}}}

func floorHeight(m int, x, z float64) float64 {
	if m != 2 {
		return 0
	}
	for _, k := range []float64{1, -1} {
		if k*x >= 5 && k*x <= 7 && k*z >= -5 && k*z <= 2 {
			return math.Floor((k*z+5)*2) * .16
		}
		if k*x >= 4.5 && k*x <= 11.5 && k*z > 2 && k*z < 7.5 {
			return 2.24
		}
	}
	return 0
}

type box struct{ Min, Max vec }

var maps [][]box

func init() {
	if err := json.Unmarshal(terrain, &maps); err != nil {
		panic(err)
	}
}

type player struct {
	Name                                                       string
	Team, Deaths, Heads, Weapon, Armor, Cash, Killer, Attacker int
	Ready, Bot                                                 bool
	Ammo                                                       [3]int
	Y                                                          float64
	Load                                                       [3]int
	reloadAt                                                   time.Time
	reloadSlot                                                 int
	utility                                                    bool

	ID, HP, Score, Life, Shots, Hits int
	X, Z, Yaw, Pitch                 float64
	room                             string
	dead, next, last                 time.Time
	credit                           float64
}
type command struct {
	Name, Mode, Pass, Text                  string
	Team, Limit, Minutes, Bots, Map, Target int
	Load                                    [3]int
	Y                                       float64

	Op, Room         string
	X, Z, Yaw, Pitch float64
	Life, Slot       int
}
type frame struct {
	Pong   bool      `json:",omitempty"`
	Info   *info     `json:",omitempty"`
	Rooms  []listing `json:",omitempty"`
	Result string    `json:",omitempty"`

	ID, Online, Winner int
	Room, Error        string
	Players            []player
}
type peer struct {
	account string
	blocked bool
	chatAt  time.Time

	player
	out chan []byte
}

var mu sync.Mutex
var peers = map[*peer]bool{}
var seq int
var code = regexp.MustCompile("^[A-Z0-9]{0,10}$")

func members(room string) []*peer {
	var a []*peer
	for p := range peers {
		if p.room == room {
			a = append(a, p)
		}
	}
	return a
}
func (p *peer) send(f frame) {
	f.ID = p.ID
	f.Online = humans()
	data, _ := json.Marshal(f)
	select {
	case p.out <- data:
	default:
	}
}
func (p *peer) respawn(now time.Time) {
	oldX, oldZ := p.X, p.Z
	best := -1.
	for _, s := range [][2]float64{{0, 17}, {0, -17}, {17, 8}, {-17, -8}, {8, -16}, {-8, 16}, {-17, 3}, {17, -3}, {-18, 17}, {18, -11}, {-5, 17}, {5, -15}, {14, 17}, {-14, -13}, {17, 6}, {-17, -6}} {
		if !p.dead.IsZero() && math.Hypot(oldX-s[0], oldZ-s[1]) < 5 {
			continue
		}
		if !walk(p.room, s[0], s[1]) {
			continue
		}
		d := 100.
		for q := range peers {
			if q != p && q.room == p.room && q.HP > 0 {
				d = math.Min(d, math.Hypot(q.X-s[0], q.Z-s[1]))
			}
		}
		if d > best {
			p.X, p.Z = s[0], s[1]
			best = d
		}
	}
	p.Yaw = math.Atan2(p.X, p.Z)
	p.Pitch = 0
	p.Life++
	p.HP = 100
	p.Armor = 0
	p.Y = 1.6 + floorHeight(arenas[p.room].Map, p.X, p.Z)
	p.utility = false
	p.reloadAt = time.Time{}
	p.loadAmmo()
	if a := arenas[p.room]; a != nil && a.Mode == "infection" && p.Team == 2 {
		p.HP = 240
	}
	p.last = now
	p.dead = time.Time{}
	p.credit = .85
	p.next = now
}

// Slab intersection gives the nearest unobstructed hit along the sight line.
func distance(o, d vec, b box) float64 {
	lo, hi := 0., 100.
	for i, v := range d {
		if math.Abs(v) < 1e-8 {
			if o[i] < b.Min[i] || o[i] > b.Max[i] {
				return 101
			}
			continue
		}
		a, c := (b.Min[i]-o[i])/v, (b.Max[i]-o[i])/v
		lo = math.Max(lo, math.Min(a, c))
		hi = math.Min(hi, math.Max(a, c))
		if hi < lo {
			return 101
		}
	}
	return lo
}
func (p *peer) hurt(target *peer, n int, head bool, now time.Time) {
	a := arenas[p.room]
	if a == nil || target.HP == 0 {
		return
	}
	if p != target && p.Team != 0 && p.Team == target.Team {
		return
	}
	shield := min(n/2, target.Armor)
	target.Armor -= shield
	target.Attacker = p.ID
	target.HP = max(0, target.HP-n+shield)
	if target.HP > 0 {
		return
	}
	target.Killer = p.ID
	target.Deaths++
	target.dead = now.Add(2500 * time.Millisecond)
	if p != target {
		p.Score++
		p.Cash += 250
		if head {
			p.Heads++
		}
		a.line(p.Name + " ▸ " + target.Name)
		if a.Mode == "infection" && p.Team == 2 {
			target.Team = 2
		}
		if a.Mode == "team" {
			if p.Team == 1 {
				a.Blue++
			} else {
				a.Red++
			}
			if max(a.Blue, a.Red) >= 20 {
				a.finish(0, p.Team, "团队达到 20 分")
			}
		} else if p.Score >= 10 && !a.teams() && a.Mode != "survival" {
			a.finish(p.ID, 0, p.Name+" 率先击败 10 人")
		}
	}
}
func (p *peer) fire(slot int, now time.Time) {
	a := arenas[p.room]
	if a == nil || slot < 0 || slot > 2 || now.Before(p.next) || !p.reloadAt.IsZero() || a.Waiting {
		return
	}
	if (a.Mode == "knife" || a.Mode == "infection" && p.Team == 2) && slot != 2 || a.Mode == "sniper" && slot != 0 {
		return
	}
	w := p.Load[slot]
	g := guns[w]
	if slot != 2 {
		if p.Ammo[slot] <= 0 {
			return
		}
		p.Ammo[slot]--
	}
	p.Weapon = w
	p.next = now.Add(time.Duration(g.ms-12) * time.Millisecond)
	p.Shots++
	o := vec{p.X, p.Y, p.Z}
	c := math.Cos(p.Pitch)
	d := vec{-math.Sin(p.Yaw) * c, math.Sin(p.Pitch), -math.Cos(p.Yaw) * c}
	reach := g.reach
	for _, b := range maps[a.Map] {
		reach = math.Min(reach, distance(o, d, b))
	}
	var target *peer
	for q := range peers {
		if q == p || q.room != p.room || q.HP == 0 || p.Team != 0 && q.Team == p.Team {
			continue
		}
		t := distance(o, d, box{vec{q.X - .41, max(0., q.Y-1.6), q.Z - .41}, vec{q.X + .41, q.Y + .3, q.Z + .41}})
		if t < reach {
			reach = t
			target = q
		}
	}
	for i, b := range crates {
		if a.Crates[i] > 0 && distance(o, d, b) < reach {
			a.Crates[i] = max(0, a.Crates[i]-g.dmg)
			if w != 6 && w != 7 {
				return
			}
			g.dmg = g.dmg * 2 / 3
		}
	}
	if target == nil {
		return
	}
	p.Hits++
	h := o[1] + reach*d[1] - target.Y
	damage := g.dmg
	if h > -.12 {
		damage *= 2
	} else if h < -.85 {
		damage = damage * 3 / 4
	}
	if w == 8 || w == 9 {
		damage = int(float64(damage) * math.Max(.35, 1-reach/24))
	}
	p.hurt(target, damage, h > -.12, now)
}
func (p *peer) handle(m command) {
	mu.Lock()
	defer mu.Unlock()
	now := time.Now()
	if p.blocked {
		if m.Op == "join" || m.Op == "create" {
			p.send(frame{Error: "该账号已停用"})
		}
		return
	}
	switch m.Op {
	case "leave":
		leave(p)
		return
	case "create", "join":
		p.join(m, now)
		return
	}
	a := arenas[p.room]
	if a == nil {
		return
	}
	if m.Op != "move" && m.Op != "fire" && m.Op != "reload" && m.Op != "throw" {
		a.action(p, m, now)
		return
	}
	if a.Waiting || p.HP == 0 || m.Life != p.Life || math.Abs(m.Pitch) > 1.5 || math.Abs(m.Yaw) > 1e6 {
		return
	}
	p.credit = math.Min(1.5, p.credit+now.Sub(p.last).Seconds()*8.1)
	p.last = now
	delta := math.Hypot(m.X-p.X, m.Z-p.Z)
	if delta <= p.credit && walk(p.room, m.X, m.Z) {
		p.X, p.Z = m.X, m.Z
		p.credit -= delta
	}
	if m.Y >= .85 && m.Y <= 2.9 {
		p.Y = m.Y + floorHeight(a.Map, p.X, p.Z)
	}
	p.Yaw, p.Pitch = m.Yaw, m.Pitch
	if m.Op == "fire" {
		old := p.Yaw
		if m.Slot == 0 && p.Shots > 0 && now.Sub(p.next) < 120*time.Millisecond {
			p.Yaw += math.Sin(float64(p.Shots)*31) * .003
		}
		p.fire(m.Slot, now)
		p.Yaw = old
	}
	if m.Op == "reload" && m.Slot >= 0 && m.Slot < 2 && p.reloadAt.IsZero() {
		p.reloadSlot = m.Slot
		p.reloadAt = now.Add([]time.Duration{1500, 950}[m.Slot] * time.Millisecond)
	}
	if m.Op == "throw" && !p.utility && a.Mode != "knife" && a.Mode != "sniper" {
		p.utility = true
		kind := "frag"
		if m.Target == 1 {
			kind = "smoke"
		} else if m.Target == 2 {
			kind = "flash"
		}
		d := vec{-math.Sin(p.Yaw), 0, -math.Cos(p.Yaw)}
		r := 12.
		for _, b := range maps[a.Map] {
			r = math.Min(r, distance(vec{p.X, 1.6, p.Z}, d, b)-.1)
		}
		x, z := p.X+d[0]*r, p.Z+d[2]*r
		duration := int64(1000)
		if kind == "smoke" {
			duration = 7500
		}
		a.Effects = append(a.Effects, effect{x, z, kind, now.UnixMilli() + duration})
		if kind == "frag" {
			for _, q := range members(p.room) {
				if dist := math.Hypot(q.X-x, q.Z-z); dist < 5 {
					p.hurt(q, int(130-25*dist), false, now)
				}
			}
		}
	}
}
func broadcast() {
	tick := 0
	for now := range time.Tick(50 * time.Millisecond) {
		mu.Lock()
		tick++
		var rooms []listing
		for _, a := range arenas {
			a.update(now, tick)
			if arenas[a.Room] != a {
				continue
			}
			group := members(a.Room)
			a.Count = len(group)
			rooms = append(rooms, a.listing)
			players := make([]player, 0, len(group))
			for _, p := range group {
				players = append(players, p.player)
			}
			for _, p := range group {
				if !p.Bot {
					p.send(frame{Room: a.Room, Players: players, Info: &a.info})
				}
			}
		}
		if tick%20 == 0 {
			for p := range peers {
				if p.room == "" {
					p.send(frame{Rooms: rooms})
				}
			}
		}
		mu.Unlock()
	}
}

var upgrade = websocket.Upgrader{}

func connect(w http.ResponseWriter, r *http.Request) {
	c, err := upgrade.Upgrade(w, r, nil)
	if err != nil {
		return
	}
	defer c.Close()
	p := &peer{account: identity(r), out: make(chan []byte, 16)}
	mu.Lock()
	seq++
	p.ID = seq
	peers[p] = true
	p.send(frame{})
	mu.Unlock()
	defer func() { mu.Lock(); leave(p); delete(peers, p); close(p.out); mu.Unlock() }()
	go func() {
		defer c.Close()
		ping := time.NewTicker(10 * time.Second)
		defer ping.Stop()
		for {
			select {
			case data, ok := <-p.out:
				if !ok {
					return
				}
				c.SetWriteDeadline(time.Now().Add(4 * time.Second))
				if c.WriteMessage(websocket.TextMessage, data) != nil {
					return
				}
			case <-ping.C:
				if c.WriteControl(websocket.PingMessage, nil, time.Now().Add(3*time.Second)) != nil {
					return
				}
			}
		}
	}()
	c.SetReadLimit(1024)
	refresh := func(string) error { return c.SetReadDeadline(time.Now().Add(30 * time.Second)) }
	refresh("")
	c.SetPongHandler(refresh)
	budget := time.Now()
	count := 0
	for {
		var m command
		if c.ReadJSON(&m) != nil {
			return
		}
		if time.Since(budget) > time.Second {
			budget = time.Now()
			count = 0
		}
		count++
		if count > 85 {
			return
		}
		if m.Op == "ping" {
			mu.Lock()
			p.send(frame{Pong: true})
			mu.Unlock()
			continue
		}
		p.handle(m)
	}
}
func main() {
	root, err := fs.Sub(site, "dist")
	if err != nil {
		log.Fatal(err)
	}
	http.Handle("/", http.FileServer(http.FS(root)))
	http.HandleFunc("/ws", connect)
	storage()
	http.HandleFunc("/api", account)
	go broadcast()
	addr := os.Getenv("ADDR")
	if addr == "" {
		addr = ":8901"
	}
	log.Println("Dustline", addr)
	log.Fatal((&http.Server{Addr: addr, ReadHeaderTimeout: 5 * time.Second}).ListenAndServe())
}
