package main

import "testing"

func TestPerKeyPerHour(t *testing.T) {
	for _, c := range []struct {
		env  string
		want int
		ok   bool
	}{
		{"", 60, true},
		{"30", 30, true},
		{"0", 0, false},
		{"-5", 0, false},
	} {
		t.Setenv("PER_KEY_PER_HOUR", c.env)
		got, err := perKeyPerHour()
		if (err == nil) != c.ok || got != c.want {
			t.Errorf("PER_KEY_PER_HOUR=%q: got %d, err %v; want %d, ok %v", c.env, got, err, c.want, c.ok)
		}
	}
}
