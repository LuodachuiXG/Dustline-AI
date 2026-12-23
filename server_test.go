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
	for i := 1; i <= 8; i++ {
		add(i, "")
	}
	p := add(9, "")
	if p.room != "公共-2" {
		t.Fatal("public overflow")
	}
	for i := 10; i <= 17; i++ {
		add(i, "BOX")
	}
	if add(18, "BOX").room != "" {
		t.Fatal("full")
	}
	p.handle(command{Op: "leave"})
	if p.room != "" {
		t.Fatal("leave")
	}
}
