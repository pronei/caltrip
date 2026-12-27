package history

import (
	"context"
	"errors"
	"sync"
)

// ErrNotFound is a Store's answer for an object that isn't there.
var ErrNotFound = errors.New("history: no such object")

// ErrTooLarge is a Store's answer for an object longer than it will read.
var ErrTooLarge = errors.New("the object is too large to read")

// Store keeps the days' objects. Its errors must never carry a key, a secret,
// a signed URL or a signature: they are logged and shown in /healthz.
type Store interface {
	Get(ctx context.Context, key string) ([]byte, error)
	Put(ctx context.Context, key string, body []byte) error
}

// Fake is an in-memory Store for tests. Fail makes every call fail with it;
// Block makes every call wait until the channel is closed (or ctx ends, unless
// IgnoreContext).
type Fake struct {
	mu            sync.Mutex
	Objects       map[string][]byte
	Fail          error
	Block         chan struct{}
	IgnoreContext bool
	Gets, Puts    int
}

func NewFake() *Fake { return &Fake{Objects: map[string][]byte{}} }

func (f *Fake) wait(ctx context.Context) error {
	f.mu.Lock()
	block, ignore := f.Block, f.IgnoreContext
	f.mu.Unlock()
	if block == nil {
		return nil
	}
	if ignore {
		<-block
		return nil
	}
	select {
	case <-block:
		return nil
	case <-ctx.Done():
		return ctx.Err()
	}
}

func (f *Fake) Get(ctx context.Context, key string) ([]byte, error) {
	if err := f.wait(ctx); err != nil {
		return nil, err
	}
	f.mu.Lock()
	defer f.mu.Unlock()
	f.Gets++
	if f.Fail != nil {
		return nil, f.Fail
	}
	b, ok := f.Objects[key]
	if !ok {
		return nil, ErrNotFound
	}
	return append([]byte(nil), b...), nil
}

func (f *Fake) Put(ctx context.Context, key string, body []byte) error {
	if err := f.wait(ctx); err != nil {
		return err
	}
	f.mu.Lock()
	defer f.mu.Unlock()
	f.Puts++
	if f.Fail != nil {
		return f.Fail
	}
	f.Objects[key] = append([]byte(nil), body...)
	return nil
}

// Object returns a stored object, for tests.
func (f *Fake) Object(key string) ([]byte, bool) {
	f.mu.Lock()
	defer f.mu.Unlock()
	b, ok := f.Objects[key]
	return b, ok
}
