package main

import (
	"testing"
	"time"
)

func add(id int, room string) *peer {
	p := &peer{player: player{ID: id}, out: make(chan []byte, 4)}
	peers[p] = true
	p.handle(command{Op: "join", Room: room})
	return p
}
func TestRoom(t *testing.T) {
	defer clear(peers)
	defer clear(arenas)
	a, b, c := add(1, "A"), add(2, "A"), add(3, "B")
	now := time.Now()
	a.fire(0, now)
	if b.HP != 30 || c.HP != 100 {
		t.Fatal("hit or isolation", b.HP, c.HP)
	}
	a.fire(0, now)
	if b.HP != 30 {
		t.Fatal("rate")
	}
	a.fire(0, now.Add(time.Second))
	if a.Score != 1 || b.HP != 0 {
		t.Fatal("score")
	}
	b.respawn(now)
	if b.HP != 100 || b.Life != 2 || b.Z == -17 {
		t.Fatal("respawn")
	}
	a.X, a.Z = 2, 11
	b.X, b.Z = 2, 5
	a.fire(0, now.Add(2*time.Second))
	if b.HP != 100 {
		t.Fatal("cover")
	}
	a.Score = 9
	a.Z = 6.5
	a.fire(2, now.Add(3*time.Second))
	if a.room != "" || b.room != "" || c.room != "B" || a.Score != 10 {
		t.Fatal("victory")
	}
}
func TestCapacity(t *testing.T) {
	defer clear(peers)
	defer clear(arenas)
	for i := 1; i <= 16; i++ {
		add(i, "")
	}
	p := add(19, "")
	if p.room != "PUB2" {
		t.Fatal("public overflow")
	}
	for i := 10; i <= 25; i++ {
		add(i, "BOX")
	}
	if add(26, "BOX").room != "" {
		t.Fatal("full")
	}
	p.handle(command{Op: "leave"})
	if p.room != "" {
		t.Fatal("leave")
	}
}
func TestModes(t *testing.T) {
	for _, mode := range []string{"knife", "sniper", "team", "bomb", "infection", "survival"} {
		t.Run(mode, func(t *testing.T) {
			defer clear(peers)
			defer clear(arenas)
			a := add(201, "Z")
			leave(a)
			a.handle(command{Op: "create", Room: "MATCH", Mode: mode, Pass: "private"})
			b := add(202, "MATCH")
			if b.room != "" {
				t.Fatal("password")
			}
			b.handle(command{Op: "join", Room: "MATCH", Pass: "private"})
			r := arenas["MATCH"]
			a.handle(command{Op: "start"})
			if !r.Waiting {
				t.Fatal("ready gate")
			}
			b.handle(command{Op: "ready"})
			a.handle(command{Op: "start"})
			if r.Waiting {
				t.Fatal("waiting")
			}
			now := time.Now()
			switch mode {
			case "knife":
				a.fire(0, now)
				if a.Shots != 0 {
					t.Fatal("weapon")
				}
				a.fire(2, now)
				if a.Shots != 1 {
					t.Fatal("knife")
				}
			case "sniper":
				a.fire(0, now)
				if b.HP != 0 {
					t.Fatal("sniper")
				}
			case "team":
				r.Blue = 19
				a.hurt(b, 120, false, now)
				if a.room != "" {
					t.Fatal("team win")
				}
			case "bomb":
				a.X = 0
				a.Z = 0
				b.X = 0
				b.Z = 0
				for i := 0; i < 2; i++ {
					a.X = 0
					a.Z = 0
					b.X = 0
					b.Z = 0
					a.handle(command{Op: "use"})
					b.handle(command{Op: "use"})
				}
				if a.room != "" || r.Red != 2 {
					t.Fatal("bomb")
				}
			case "infection":
				a.hurt(b, 200, false, now)
				r.update(now, 1)
				if b.Team != 2 || a.room != "" {
					t.Fatal("infection")
				}
			case "survival":
				b.hurt(a, 200, false, now)
				r.update(now, 1)
				if a.room != "" {
					t.Fatal("survivor")
				}
			}
		})
	}
}
func TestSeats(t *testing.T) {
	for i := range maps {
		clear(peers)
		clear(arenas)
		p := add(200, "TEMP")
		leave(p)
		p.handle(command{Op: "create", Room: "FULL", Map: i, Bots: 15})
		locations := map[[2]float64]bool{}
		for _, q := range members("FULL") {
			locations[[2]float64{q.X, q.Z}] = true
		}
		if len(locations) != 16 {
			t.Errorf("map %v only %d unique spawns", i, len(locations))
		}
		leave(p)
	}
	clear(peers)
	clear(arenas)
}
