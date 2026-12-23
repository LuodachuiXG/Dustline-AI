package main

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestAccount(t *testing.T) {
	t.Setenv("DB_PATH", t.TempDir()+"/test.db")
	t.Setenv("ADMIN_KEY", "test-fixture-only-1234")
	storage()
	defer func() { db.Close(); db = nil }()
	var session *http.Cookie
	call := func(op, key string) map[string]any {
		data, _ := json.Marshal(map[string]string{"Op": op, "Name": "alpha", "Pass": "local-test-only", "Key": key})
		req := httptest.NewRequest("POST", "/api", bytes.NewReader(data))
		req.Header.Set("X-Dustline", "1")
		if session != nil {
			req.AddCookie(session)
		}
		w := httptest.NewRecorder()
		account(w, req)
		if c := w.Result().Cookies(); len(c) > 0 {
			session = c[0]
		}
		var reply map[string]any
		if err := json.Unmarshal(w.Body.Bytes(), &reply); err != nil {
			t.Fatal(err)
		}
		return reply
	}
	if call("register", "")["name"] != "alpha" {
		t.Fatal("registration")
	}
	record(&peer{account: "alpha", player: player{Score: 16, Deaths: 2, Heads: 4}}, "team", true)
	if call("profile", "")["stats"].([]any)[0].([]any)[0] != float64(130) {
		t.Fatal("rewards")
	}
	if call("skin", "")["stats"].([]any)[0].([]any)[1] != float64(1) {
		t.Fatal("skin")
	}
	call("logout", "")
	if call("profile", "")["name"] != "" || call("login", "")["name"] != "alpha" {
		t.Fatal("login")
	}
	if call("admin", "wrong")["error"] == nil {
		t.Fatal("admin disabled")
	}
	call("ban", "test-fixture-only-1234")
	if call("profile", "")["name"] != "" || call("login", "")["error"] == nil {
		t.Fatal("ban")
	}
	call("unban", "test-fixture-only-1234")
	if call("login", "")["name"] != "alpha" {
		t.Fatal("unban")
	}
}
