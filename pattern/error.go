package pattern

import (
	"fmt"
	"math/big"
	"strings"
)

// Error is a stable failure code. The command line and the web page map Code
// to English and Roman Urdu. Args are display details, not translated words.
type Error struct {
	Code string
	Args []string
}

func (e *Error) Error() string {
	if len(e.Args) == 0 {
		return e.Code
	}
	return e.Code + ": " + strings.Join(e.Args, " ")
}

func errCode(code string, args ...string) *Error {
	return &Error{Code: code, Args: args}
}

// SpaceError means the requested quantity cannot fit in the pattern.
type SpaceError struct {
	Count  int
	Mask   string
	Space  *big.Int
	Used   int
	Remain *big.Int
}

func (e *SpaceError) Error() string {
	return fmt.Sprintf("space: count=%d mask=%s space=%s used=%d remain=%s",
		e.Count, e.Mask, e.Space.String(), e.Used, e.Remain.String())
}
