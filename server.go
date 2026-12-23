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
	"strconv"
	"sync"
	"time"
)

//go:embed dist
var site embed.FS

//go:embed terrain.json
var terrain []byte

type vec [3]float64
type box struct{ Min, Max vec }

var walls []box

func init() {
	if err := json.Unmarshal(terrain, &walls); err != nil {
		panic(err)
	}
}

type player struct {
	ID, HP, Score, Life, Shots, Hits int
	X, Z, Yaw, Pitch                 float64
	room                             string
	dead, next, last                 time.Time
	credit                           float64
}
type command struct {
	Op, Room         string
	X, Z, Yaw, Pitch float64
	Life, Slot       int
}
type frame struct {
	ID, Online, Winner int
	Room, Error        string
	Players            []player
}
type peer struct {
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
	f.Online = len(peers)
	data, _ := json.Marshal(f)
	select {
	case p.out <- data:
	default:
	}
}
func (p *peer) respawn(now time.Time) {
	oldX, oldZ := p.X, p.Z
	best := -1.
	for _, s := range [][2]float64{{0, 17}, {0, -17}, {17, 8}, {-17, -8}, {8, -16}, {-8, 16}, {-17, 3}, {17, -3}} {
		if !p.dead.IsZero() && math.Hypot(oldX-s[0], oldZ-s[1]) < 5 {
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
func (p *peer) fire(slot int, now time.Time) {
	if slot < 0 || slot > 2 || now.Before(p.next) {
		return
	}
	p.next = now.Add(time.Duration([]int{95, 235, 460}[slot]) * time.Millisecond)
	p.Shots++
	o := vec{p.X, 1.6, p.Z}
	c := math.Cos(p.Pitch)
	d := vec{-math.Sin(p.Yaw) * c, math.Sin(p.Pitch), -math.Cos(p.Yaw) * c}
	reach := []float64{100, 100, 2.45}[slot]
	for _, w := range walls {
		reach = math.Min(reach, distance(o, d, w))
	}
	var target *peer
	for q := range peers {
		if q == p || q.room != p.room || q.HP == 0 {
			continue
		}
		t := distance(o, d, box{vec{q.X - .41, 0, q.Z - .41}, vec{q.X + .41, 1.9, q.Z + .41}})
		if t < reach {
			reach = t
			target = q
		}
	}
	if target == nil {
		return
	}
	p.Hits++
	damage := []int{35, 48, 110}[slot]
	if o[1]+reach*d[1] > 1.48 {
		damage *= 2
	}
	target.HP = max(0, target.HP-damage)
	if target.HP == 0 {
		target.dead = now.Add(2500 * time.Millisecond)
		p.Score++
		if p.Score >= 10 {
			for _, q := range members(p.room) {
				q.room = ""
				q.send(frame{Winner: p.ID})
			}
		}
	}
}
func (p *peer) handle(m command) {
	mu.Lock()
	defer mu.Unlock()
	now := time.Now()
	switch m.Op {
	case "leave":
		p.room = ""
		return
	case "join":
		if p.room != "" || !code.MatchString(m.Room) {
			p.send(frame{Error: "房间号无效"})
			return
		}
		room := m.Room
		if room == "" {
			for i := 1; ; i++ {
				room = "公共-" + strconv.Itoa(i)
				if len(members(room)) < 8 {
					break
				}
			}
		}
		if len(members(room)) >= 8 {
			p.send(frame{Error: "房间已满，请换一个房间号"})
			return
		}
		p.player = player{ID: p.ID, Life: p.Life, room: room}
		p.respawn(now)
		return
	case "move", "fire":
	default:
		return
	}
	if p.room == "" || p.HP == 0 || m.Life != p.Life || math.Abs(m.Pitch) > 1.5 || math.Abs(m.Yaw) > 1e6 {
		return
	}
	p.credit = math.Min(1.5, p.credit+now.Sub(p.last).Seconds()*8.1)
	p.last = now
	delta := math.Hypot(m.X-p.X, m.Z-p.Z)
	valid := delta <= p.credit
	for _, w := range walls {
		if m.X > w.Min[0]-.39 && m.X < w.Max[0]+.39 && m.Z > w.Min[2]-.39 && m.Z < w.Max[2]+.39 {
			valid = false
		}
	}
	if valid {
		p.X, p.Z = m.X, m.Z
		p.credit -= delta
	}
	p.Yaw, p.Pitch = m.Yaw, m.Pitch
	if m.Op == "fire" {
		p.fire(m.Slot, now)
	}
}
func broadcast() {
	tick := 0
	for now := range time.Tick(50 * time.Millisecond) {
		mu.Lock()
		tick++
		rooms := map[string][]player{}
		for p := range peers {
			if p.room != "" {
				if p.HP == 0 && !now.Before(p.dead) {
					p.respawn(now)
				}
				rooms[p.room] = append(rooms[p.room], p.player)
			}
		}
		for p := range peers {
			if p.room != "" || tick%20 == 0 {
				p.send(frame{Room: p.room, Players: rooms[p.room]})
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
	p := &peer{out: make(chan []byte, 16)}
	mu.Lock()
	seq++
	p.ID = seq
	peers[p] = true
	p.send(frame{})
	mu.Unlock()
	defer func() { mu.Lock(); delete(peers, p); close(p.out); mu.Unlock() }()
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
	for {
		var m command
		if c.ReadJSON(&m) != nil {
			return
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
	go broadcast()
	addr := os.Getenv("ADDR")
	if addr == "" {
		addr = ":8901"
	}
	log.Println("Dustline", addr)
	log.Fatal((&http.Server{Addr: addr, ReadHeaderTimeout: 5 * time.Second}).ListenAndServe())
}
