package pattern

import (
	"bufio"
	"crypto/rand"
	"encoding/csv"
	"io"
	"math/big"
)

// Request is one generation run. Sample codes are excluded when they still match the mask.
type Request struct {
	Count        int
	ExcludeLines []string
	ExtraCodes   []string
	Bare         bool
	CSV          bool
	CheckMode    string
	CheckID      string
	Progress     io.Writer
}

// Outcome counts what was written.
type Outcome struct {
	Written int
	Ignored int
	CheckID string
}

type randSrc struct {
	buf []byte
	i   int
}

func newRand() *randSrc {
	return &randSrc{buf: make([]byte, 8192), i: 8192}
}

func (s *randSrc) next(n int) ([]byte, error) {
	if n > len(s.buf) {
		b := make([]byte, n)
		_, err := io.ReadFull(rand.Reader, b)
		return b, err
	}
	if s.i+n > len(s.buf) {
		if _, err := io.ReadFull(rand.Reader, s.buf); err != nil {
			return nil, err
		}
		s.i = 0
	}
	b := s.buf[s.i : s.i+n]
	s.i += n
	return b, nil
}

func (s *randSrc) index(n int) (int, error) {
	if n <= 1 {
		if n == 1 {
			return 0, nil
		}
		return 0, errCode("bad-mask", "alphabet")
	}
	if n <= 256 {
		limit := 256 - (256 % n)
		for {
			b, err := s.next(1)
			if err != nil {
				return 0, err
			}
			if int(b[0]) < limit {
				return int(b[0]) % n, nil
			}
		}
	}
	return s.intn(n)
}

func (s *randSrc) intn(n int) (int, error) {
	if n <= 1 {
		if n == 1 {
			return 0, nil
		}
		return 0, errCode("bad-count")
	}
	const max32 = int64(1) << 32
	limit := max32 - (max32 % int64(n))
	for {
		b, err := s.next(4)
		if err != nil {
			return 0, err
		}
		v := int64(b[0])<<24 | int64(b[1])<<16 | int64(b[2])<<8 | int64(b[3])
		if v < limit {
			return int(v % int64(n)), nil
		}
	}
}

func (s *randSrc) below(limit *big.Int) (*big.Int, error) {
	if limit.Sign() <= 0 {
		return nil, errCode("bad-count")
	}
	if limit.Cmp(big.NewInt(1)) == 0 {
		return big.NewInt(0), nil
	}
	blen := (limit.BitLen() + 7) / 8
	if blen < 1 {
		blen = 1
	}
	max := new(big.Int).Lsh(big.NewInt(1), uint(blen*8))
	mod := new(big.Int).Mod(max, limit)
	reject := new(big.Int).Sub(max, mod)
	buf := make([]byte, blen)
	tmp := new(big.Int)
	for {
		b, err := s.next(blen)
		if err != nil {
			return nil, err
		}
		copy(buf, b)
		tmp.SetBytes(buf)
		if tmp.Cmp(reject) < 0 {
			return new(big.Int).Mod(tmp, limit), nil
		}
	}
}

// Generate writes count new strings. It uses crypto/rand and never repeats a value in the run.
func Generate(res *Result, req Request, w io.Writer) (Outcome, error) {
	if req.Count <= 0 {
		return Outcome{}, errCode("bad-count")
	}
	if len(res.Atoms) == 0 {
		return Outcome{}, errCode("empty-input")
	}
	apply := req.CheckMode == "apply"
	var checkID string
	if apply {
		id, err := chooseCheck(res.Checks, req.CheckID)
		if err != nil {
			return Outcome{}, err
		}
		checkID = id
	} else if req.CheckMode != "" && req.CheckMode != "format" {
		return Outcome{}, errCode("bad-check")
	}
	forbidden, ignored := forbid(res, req.ExcludeLines)
	for _, extra := range req.ExtraCodes {
		if code, ok := asCode(res, trimSpace(extra)); ok {
			forbidden[code] = struct{}{}
		}
	}
	space := OutputSpace(res.Atoms, apply)
	// Format-space enumeration is bounded separately. The quantity check uses
	// the space of values this run can actually emit.
	formatSpace := Space(res.Atoms)
	used := int64(0)
	for code := range forbidden {
		if countsAgainstSpace(code, checkID, apply) {
			used++
		}
	}
	remain := new(big.Int).Sub(space, big.NewInt(used))
	if remain.Sign() < 0 {
		remain = big.NewInt(0)
	}
	if remain.Cmp(big.NewInt(int64(req.Count))) < 0 {
		return Outcome{}, &SpaceError{
			Count:  req.Count,
			Mask:   Format(res.Atoms),
			Space:  space,
			Used:   int(used),
			Remain: remain,
		}
	}
	out := &Outcome{Ignored: ignored, CheckID: checkID}
	bw := bufio.NewWriterSize(w, 1<<20)
	var cw *csv.Writer
	embed := !req.Bare && (res.Prefix != "" || res.Suffix != "")
	if req.CSV {
		cw = csv.NewWriter(bw)
		if embed {
			if err := cw.Write([]string{"code", "full"}); err != nil {
				return Outcome{}, err
			}
		} else if err := cw.Write([]string{"code"}); err != nil {
			return Outcome{}, err
		}
	}
	emit := func(code string) error {
		full := res.Prefix + code + res.Suffix
		if req.CSV {
			if embed {
				return cw.Write([]string{code, full})
			}
			return cw.Write([]string{code})
		}
		line := code
		if embed {
			line = full
		}
		if _, err := bw.WriteString(line); err != nil {
			return err
		}
		return bw.WriteByte('\n')
	}
	var err error
	if formatSpace.Cmp(big.NewInt(enumLimit)) <= 0 && !apply {
		err = writeEnum(res, req, forbidden, emit)
	} else if formatSpace.Cmp(big.NewInt(enumLimit)) <= 0 && apply {
		err = writeEnumApply(res, req, forbidden, checkID, emit)
	} else {
		half := new(big.Int).Rsh(new(big.Int).Set(space), 1)
		if big.NewInt(int64(req.Count)).Cmp(half) > 0 {
			return Outcome{}, errCode("too-dense")
		}
		err = writeReject(res, req, forbidden, checkID, apply, emit)
	}
	if err != nil {
		return Outcome{}, err
	}
	if cw != nil {
		cw.Flush()
		if err := cw.Error(); err != nil {
			return Outcome{}, err
		}
	}
	if err := bw.Flush(); err != nil {
		return Outcome{}, err
	}
	out.Written = req.Count
	return *out, nil
}

func chooseCheck(checks []Check, want string) (string, error) {
	if len(checks) == 0 {
		return "", errCode("no-checksum")
	}
	if want != "" {
		for _, c := range checks {
			if c.ID == want {
				return want, nil
			}
		}
		return "", errCode("bad-check")
	}
	if len(checks) > 1 {
		return "", errCode("many-checksums")
	}
	return checks[0].ID, nil
}

func countsAgainstSpace(code, id string, apply bool) bool {
	if !apply {
		return true
	}
	switch id {
	case "luhn":
		return luhnOK(code)
	case "sum-mod-10":
		return sum10OK(code)
	case "sum-mod-36":
		return sum36OK(code)
	default:
		return true
	}
}

func forbid(res *Result, lines []string) (map[string]struct{}, int) {
	set := map[string]struct{}{}
	ignored := 0
	for _, line := range lines {
		line = trimSpace(line)
		if line == "" {
			continue
		}
		if code, ok := asCode(res, line); ok {
			set[code] = struct{}{}
			continue
		}
		ignored++
	}
	return set, ignored
}

func trimSpace(s string) string {
	i := 0
	j := len(s)
	for i < j {
		c := s[i]
		if c != ' ' && c != '\t' && c != '\r' && c != '\n' {
			break
		}
		i++
	}
	for j > i {
		c := s[j-1]
		if c != ' ' && c != '\t' && c != '\r' && c != '\n' {
			break
		}
		j--
	}
	return s[i:j]
}

func asCode(res *Result, line string) (string, bool) {
	if Matches(res.Atoms, line) {
		return line, true
	}
	if res.Prefix != "" || res.Suffix != "" {
		if len(line) >= len(res.Prefix)+len(res.Suffix) && len(line) >= len(res.Prefix) && starts(line, res.Prefix) && ends(line, res.Suffix) {
			mid := line[len(res.Prefix) : len(line)-len(res.Suffix)]
			if Matches(res.Atoms, mid) {
				return mid, true
			}
		}
	}
	return "", false
}

func starts(s, prefix string) bool {
	return len(s) >= len(prefix) && s[:len(prefix)] == prefix
}

func ends(s, suffix string) bool {
	if suffix == "" {
		return true
	}
	return len(s) >= len(suffix) && s[len(s)-len(suffix):] == suffix
}

func writeEnum(res *Result, req Request, forbidden map[string]struct{}, emit func(string) error) error {
	all, err := enumerate(res.Atoms)
	if err != nil {
		return err
	}
	items := make([]string, 0, len(all))
	for _, s := range all {
		if _, bad := forbidden[s]; bad {
			continue
		}
		items = append(items, s)
	}
	if len(items) < req.Count {
		return &SpaceError{Count: req.Count, Mask: Format(res.Atoms), Space: Space(res.Atoms), Used: len(forbidden), Remain: big.NewInt(int64(len(items)))}
	}
	rng := newRand()
	if err := partialShuffle(rng, items, req.Count); err != nil {
		return err
	}
	for i := 0; i < req.Count; i++ {
		if err := emit(items[i]); err != nil {
			return err
		}
		noteProgress(req, i+1)
	}
	return nil
}

func writeEnumApply(res *Result, req Request, forbidden map[string]struct{}, checkID string, emit func(string) error) error {
	all, err := enumerate(res.Atoms)
	if err != nil {
		return err
	}
	seen := map[string]struct{}{}
	items := make([]string, 0)
	for _, s := range all {
		checked, err := ApplyCheck(s, checkID)
		if err != nil {
			return err
		}
		if _, ok := seen[checked]; ok {
			continue
		}
		if _, bad := forbidden[checked]; bad {
			seen[checked] = struct{}{}
			continue
		}
		seen[checked] = struct{}{}
		items = append(items, checked)
	}
	if len(items) < req.Count {
		return &SpaceError{Count: req.Count, Mask: Format(res.Atoms), Space: OutputSpace(res.Atoms, true), Used: len(forbidden), Remain: big.NewInt(int64(len(items)))}
	}
	rng := newRand()
	if err := partialShuffle(rng, items, req.Count); err != nil {
		return err
	}
	for i := 0; i < req.Count; i++ {
		if err := emit(items[i]); err != nil {
			return err
		}
	}
	return nil
}

func writeReject(res *Result, req Request, forbidden map[string]struct{}, checkID string, apply bool, emit func(string) error) error {
	seen := make(map[string]struct{}, req.Count+len(forbidden))
	for k := range forbidden {
		seen[k] = struct{}{}
	}
	rng := newRand()
	streak := 0
	for written := 0; written < req.Count; {
		s, err := randomString(res.Atoms, rng)
		if err != nil {
			return err
		}
		if apply {
			s, err = ApplyCheck(s, checkID)
			if err != nil {
				return err
			}
		}
		if _, ok := seen[s]; ok {
			streak++
			if streak > 100000 {
				return errCode("too-dense")
			}
			continue
		}
		streak = 0
		seen[s] = struct{}{}
		if err := emit(s); err != nil {
			return err
		}
		written++
		noteProgress(req, written)
	}
	return nil
}

func noteProgress(req Request, n int) {
	if req.Progress == nil || req.Count < 100000 {
		return
	}
	if n%100000 == 0 || n == req.Count {
		io.WriteString(req.Progress, itoa(n)+"\n")
	}
}

func partialShuffle(rng *randSrc, items []string, count int) error {
	for i := 0; i < count; i++ {
		off, err := rng.intn(len(items) - i)
		if err != nil {
			return err
		}
		j := i + off
		items[i], items[j] = items[j], items[i]
	}
	return nil
}

func enumerate(atoms []Atom) ([]string, error) {
	space := Space(atoms)
	if space.Sign() == 0 || space.Cmp(big.NewInt(enumLimit)) > 0 {
		return nil, errCode("too-dense")
	}
	out := make([]string, 0, int(space.Int64()))
	buf := make([]byte, 0, 64)
	var rec func(i int) error
	rec = func(i int) error {
		if i == len(atoms) {
			out = append(out, string(buf))
			return nil
		}
		a := atoms[i]
		if a.Literal != "" {
			for k := a.Min; k <= a.Max; k++ {
				start := len(buf)
				for t := 0; t < k; t++ {
					buf = append(buf, a.Literal...)
				}
				if err := rec(i + 1); err != nil {
					return err
				}
				buf = buf[:start]
			}
			return nil
		}
		var walk func(left int) error
		walk = func(left int) error {
			if left == 0 {
				return rec(i + 1)
			}
			for j := 0; j < len(a.Alphabet); j++ {
				buf = append(buf, a.Alphabet[j])
				if err := walk(left - 1); err != nil {
					return err
				}
				buf = buf[:len(buf)-1]
			}
			return nil
		}
		for k := a.Min; k <= a.Max; k++ {
			if err := walk(k); err != nil {
				return err
			}
		}
		return nil
	}
	if err := rec(0); err != nil {
		return nil, err
	}
	return out, nil
}

func randomString(atoms []Atom, rng *randSrc) (string, error) {
	n := 0
	for _, a := range atoms {
		width := a.Max
		if a.Literal != "" {
			width = a.Max * len(a.Literal)
		}
		n += width
	}
	buf := make([]byte, 0, n)
	for _, a := range atoms {
		k, err := pickLen(a, rng)
		if err != nil {
			return "", err
		}
		if a.Literal != "" {
			for i := 0; i < k; i++ {
				buf = append(buf, a.Literal...)
			}
			continue
		}
		for i := 0; i < k; i++ {
			idx, err := rng.index(len(a.Alphabet))
			if err != nil {
				return "", err
			}
			buf = append(buf, a.Alphabet[idx])
		}
	}
	return string(buf), nil
}

func pickLen(a Atom, rng *randSrc) (int, error) {
	if a.Min == a.Max {
		return a.Min, nil
	}
	if a.Literal != "" {
		n, err := rng.intn(a.Max - a.Min + 1)
		if err != nil {
			return 0, err
		}
		return a.Min + n, nil
	}
	total := big.NewInt(0)
	weights := make([]*big.Int, 0, a.Max-a.Min+1)
	base := big.NewInt(int64(len(a.Alphabet)))
	for k := a.Min; k <= a.Max; k++ {
		var w *big.Int
		if k == 0 {
			w = big.NewInt(1)
		} else {
			w = new(big.Int).Exp(base, big.NewInt(int64(k)), nil)
		}
		weights = append(weights, w)
		total.Add(total, new(big.Int).Set(w))
	}
	r, err := rng.below(total)
	if err != nil {
		return 0, err
	}
	acc := big.NewInt(0)
	for i, w := range weights {
		acc.Add(acc, w)
		if r.Cmp(acc) < 0 {
			return a.Min + i, nil
		}
	}
	return a.Max, nil
}
