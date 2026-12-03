package pattern

import (
	"fmt"
	"strings"
)

// Result is the inferred format. Mask, Symbol, PlainEN, and PlainUR are the
// review text. Atoms is what generation uses.
type Result struct {
	Mask    string `json:"mask"`
	Symbol  string `json:"symbol"`
	PlainEN string `json:"plainEN"`
	PlainUR string `json:"plainUR"`
	Reading string `json:"reading"`
	Prefix  string `json:"prefix"`
	Suffix  string `json:"suffix"`
	Part    string `json:"part"`
	Codes   []string
	Notes   []Note  `json:"notes"`
	Checks  []Check `json:"checks"`
	Atoms   []Atom
}

// Note is one review sentence. ID is stable for tests.
type Note struct {
	ID string `json:"id"`
	EN string `json:"en"`
	UR string `json:"ur"`
}

// Atom is one piece of a mask: a literal, or a character class with a length.
type Atom struct {
	Literal  string
	Class    string
	Alphabet string
	Min      int
	Max      int
}

type segment struct {
	block bool
	text  string
}

type charset [128]bool

func (c *charset) add(s string) bool {
	for i := 0; i < len(s); i++ {
		if s[i] >= 128 {
			return false
		}
		c[s[i]] = true
	}
	return true
}

func (c charset) empty() bool {
	for i := 0; i < 128; i++ {
		if c[i] {
			return false
		}
	}
	return true
}

func (c charset) subset(alpha string) bool {
	var allow charset
	for i := 0; i < len(alpha); i++ {
		allow[alpha[i]] = true
	}
	for i := 0; i < 128; i++ {
		if c[i] && !allow[i] {
			return false
		}
	}
	return true
}

func (c charset) intersects(chars string) bool {
	for i := 0; i < len(chars); i++ {
		if chars[i] < 128 && c[chars[i]] {
			return true
		}
	}
	return false
}

// Infer reads one or more samples and an optional part to vary.
// An empty part asks the tool to choose the code-like piece.
func Infer(samples []string, part string) (*Result, error) {
	cleaned := cleanLines(samples)
	if len(cleaned) == 0 {
		return nil, errCode("empty-input")
	}
	codes, prefix, suffix, used, err := extract(cleaned, strings.TrimSpace(part))
	if err != nil {
		return nil, err
	}
	atoms, notes, err := inferAtoms(codes)
	if err != nil {
		return nil, err
	}
	checks := detectChecks(codes)
	res := &Result{
		Mask:    Format(atoms),
		Symbol:  Symbol(atoms),
		PlainEN: Plain(atoms, "en"),
		PlainUR: Plain(atoms, "ur"),
		Reading: Reading(codes[0]),
		Prefix:  prefix,
		Suffix:  suffix,
		Part:    used,
		Codes:   codes,
		Notes:   notes,
		Checks:  checks,
		Atoms:   atoms,
	}
	return res, nil
}

func cleanLines(in []string) []string {
	out := make([]string, 0, len(in))
	for _, s := range in {
		s = strings.TrimSpace(s)
		if s != "" {
			out = append(out, s)
		}
	}
	return out
}

func extract(samples []string, part string) (codes []string, prefix, suffix, used string, err error) {
	if part == "" {
		part, err = autodetect(samples[0])
		if err != nil {
			return nil, "", "", "", err
		}
	}
	if part == "" {
		return nil, "", "", "", errCode("part-not-found")
	}
	first := samples[0]
	n := strings.Count(first, part)
	if n == 0 {
		return nil, "", "", "", errCode("part-not-found")
	}
	if n > 1 {
		return nil, "", "", "", errCode("part-ambiguous", itoa(n))
	}
	idx := strings.Index(first, part)
	prefix = first[:idx]
	suffix = first[idx+len(part):]
	codes = []string{part}
	for i, s := range samples[1:] {
		code, ok := takeCode(s, prefix, suffix)
		if !ok || code == "" {
			return nil, "", "", "", errCode("sample-shape", itoa(i+2))
		}
		codes = append(codes, code)
	}
	return codes, prefix, suffix, part, nil
}

func autodetect(sample string) (string, error) {
	if sample == "" {
		return "", errCode("empty-input")
	}
	if !strings.ContainsAny(sample, "/?#&") && !strings.Contains(sample, "://") {
		return sample, nil
	}
	path := pathPortion(sample)
	if path == "" {
		return "", errCode("part-not-found")
	}
	if isRepeatedEqualBlocks(path) && !strings.ContainsAny(sample, "?#") && !strings.Contains(sample, "://") {
		return sample, nil
	}
	runs := alnumRuns(path)
	if len(runs) == 0 {
		return "", errCode("part-not-found")
	}
	max := 0
	for _, r := range runs {
		if len(r) > max {
			max = len(r)
		}
	}
	var cands []string
	for _, r := range runs {
		if len(r) == max {
			cands = append(cands, r)
		}
	}
	return cands[len(cands)-1], nil
}

func pathPortion(sample string) string {
	s := sample
	if i := strings.Index(s, "://"); i >= 0 {
		rest := s[i+3:]
		slash := strings.Index(rest, "/")
		if slash < 0 {
			return ""
		}
		s = rest[slash:]
	}
	if i := strings.IndexAny(s, "?#"); i >= 0 {
		s = s[:i]
	}
	return s
}

func alnumRuns(s string) []string {
	var out []string
	for i := 0; i < len(s); {
		if isAlnum(s[i]) {
			j := i + 1
			for j < len(s) && isAlnum(s[j]) {
				j++
			}
			out = append(out, s[i:j])
			i = j
			continue
		}
		i++
	}
	return out
}

func isRepeatedEqualBlocks(s string) bool {
	segs := splitSegments(s)
	blocks := 0
	width := 0
	sep := ""
	for _, seg := range segs {
		if seg.block {
			blocks++
			if width == 0 {
				width = len(seg.text)
			} else if len(seg.text) != width {
				return false
			}
			continue
		}
		if sep == "" {
			sep = seg.text
		} else if seg.text != sep {
			return false
		}
	}
	return blocks >= 2 && sep != ""
}

func takeCode(s, prefix, suffix string) (string, bool) {
	s = strings.TrimSpace(s)
	if strings.HasPrefix(s, prefix) && strings.HasSuffix(s, suffix) && len(s) >= len(prefix)+len(suffix) {
		mid := s[len(prefix) : len(s)-len(suffix)]
		if mid != "" && !strings.ContainsAny(mid, "?#") && !strings.Contains(mid, "://") {
			return mid, true
		}
	}
	if !strings.ContainsAny(s, "?#&") && !strings.Contains(s, "://") && !strings.Contains(s, "/") {
		return s, true
	}
	if isRepeatedEqualBlocks(s) && !strings.ContainsAny(s, "?#") && !strings.Contains(s, "://") {
		return s, true
	}
	return "", false
}

func inferAtoms(codes []string) ([]Atom, []Note, error) {
	all := make([][]segment, len(codes))
	for i, code := range codes {
		if code == "" {
			return nil, nil, errCode("empty-input")
		}
		for j := 0; j < len(code); j++ {
			if code[j] >= 128 {
				return nil, nil, errCode("non-ascii")
			}
		}
		all[i] = splitSegments(code)
		if len(all[i]) == 0 {
			return nil, nil, errCode("empty-input")
		}
	}
	if err := structureError(all); err != nil {
		return nil, nil, err
	}
	fam := uuidFamily(all)
	crockUp, crockLo := crockfordEvidence(codes)
	var atoms []Atom
	narrowed := false
	for si, seg := range all[0] {
		if !seg.block {
			atoms = append(atoms, Atom{Literal: seg.text, Min: 1, Max: 1})
			continue
		}
		parts := make([]string, len(all))
		for i := range all {
			parts[i] = all[i][si].text
		}
		cls, err := blockClass(parts, fam, crockUp, crockLo)
		if err != nil {
			return nil, nil, err
		}
		blockAtoms, did := atomsForBlock(parts, cls)
		if did {
			narrowed = true
		}
		atoms = append(atoms, blockAtoms...)
	}
	atoms = mergeAtoms(atoms)
	if len(atoms) == 0 {
		return nil, nil, errCode("empty-input")
	}
	notes := buildNotes(codes, atoms, fam != "", narrowed)
	return atoms, notes, nil
}

func blockClass(parts []string, fam string, crockUp, crockLo bool) (string, error) {
	if fam != "" {
		return fam, nil
	}
	var u charset
	minL, maxL := len(parts[0]), len(parts[0])
	for _, p := range parts {
		if len(p) < minL {
			minL = len(p)
		}
		if len(p) > maxL {
			maxL = len(p)
		}
		if !u.add(p) {
			return "", errCode("non-ascii")
		}
	}
	crock := false
	if crockUp && !u.intersects(lower) {
		crock = true
	}
	if crockLo && !u.intersects(upper) {
		crock = true
	}
	return pickClass(u, len(parts), minL, maxL, crock), nil
}

func pickClass(u charset, n, minL, maxL int, crock bool) string {
	hasLower := u.intersects(lower)
	hasUpper := u.intersects(upper)
	hasDigit := u.intersects(digits)
	if u.subset(digits) {
		return "digit"
	}
	hexOK := hexEvidence(hasDigit, n, minL, maxL)
	if u.subset(hexMixed) && u.intersects("abcdef") && u.intersects("ABCDEF") && hexOK {
		return "hex-mixed"
	}
	if u.subset(hexLower) && u.intersects("abcdef") && !hasUpper && hexOK {
		return "hex-lower"
	}
	if u.subset(hexUpper) && u.intersects("ABCDEF") && !hasLower && hexOK {
		return "hex-upper"
	}
	rfcOK := n >= 2 || (minL == maxL && minL >= rfcMinLength)
	if rfcOK && u.subset(rfcUpper) && u.intersects("234567") && !hasLower {
		return "rfc4648-upper"
	}
	if rfcOK && u.subset(rfcLower) && u.intersects("234567") && !hasUpper {
		return "rfc4648-lower"
	}
	if !hasDigit && hasUpper && !hasLower && u.subset(upper) {
		return "upper"
	}
	if !hasDigit && hasLower && !hasUpper && u.subset(lower) {
		return "lower"
	}
	if !hasDigit && hasUpper && hasLower && u.subset(alphaMixed) {
		return "alpha"
	}
	if crock && !hasLower && u.subset(crockUpper) && hasDigit && u.intersects(crockNonHexU) {
		return "crockford-upper"
	}
	if crock && !hasUpper && u.subset(crockLower) && hasDigit && u.intersects(crockNonHexL) {
		return "crockford-lower"
	}
	if !hasLower && u.subset(base36Upper) {
		return "base36-upper"
	}
	if !hasUpper && u.subset(base36Lower) {
		return "base36-lower"
	}
	return "base62"
}

func hexEvidence(hasDigit bool, n, minL, maxL int) bool {
	if hasDigit {
		return true
	}
	if minL != maxL {
		return false
	}
	if minL >= hexNoDigitMinLength {
		return true
	}
	return n >= 2 && minL >= 4
}

func crockfordEvidence(codes []string) (upperOK, lowerOK bool) {
	var u charset
	total := 0
	for _, code := range codes {
		for i := 0; i < len(code); i++ {
			if isAlnum(code[i]) {
				u[code[i]] = true
				total++
			}
		}
	}
	if len(codes) < crockfordMinSamples || total < crockfordMinChars {
		return false, false
	}
	upperOK = !u.intersects(lower) && u.subset(crockUpper) && !u.intersects("ILOU") && u.intersects(digits) && u.intersects(crockNonHexU)
	lowerOK = !u.intersects(upper) && u.subset(crockLower) && !u.intersects("ilou") && u.intersects(digits) && u.intersects(crockNonHexL)
	return upperOK, lowerOK
}

func atomsForBlock(parts []string, class string) ([]Atom, bool) {
	minL, maxL := len(parts[0]), len(parts[0])
	for _, p := range parts[1:] {
		if len(p) < minL {
			minL = len(p)
		}
		if len(p) > maxL {
			maxL = len(p)
		}
	}
	if minL != maxL || len(parts) < literalMinSamples {
		return []Atom{classAtom(class, minL, maxL)}, false
	}
	width := minL
	type col struct {
		lit   bool
		ch    byte
		pureD bool
		pureU bool
		pureL bool
	}
	cols := make([]col, width)
	anyLit := false
	anyDigit := false
	anyLetter := false
	for pos := 0; pos < width; pos++ {
		first := parts[0][pos]
		allEq := true
		pureD, pureU, pureL := true, true, true
		for _, p := range parts {
			c := p[pos]
			if c != first {
				allEq = false
			}
			if c < '0' || c > '9' {
				pureD = false
			}
			if c < 'A' || c > 'Z' {
				pureU = false
			}
			if c < 'a' || c > 'z' {
				pureL = false
			}
		}
		cols[pos] = col{lit: allEq, ch: first, pureD: pureD, pureU: pureU, pureL: pureL}
		if allEq {
			anyLit = true
		} else if pureD {
			anyDigit = true
		} else if pureU || pureL {
			anyLetter = true
		}
	}
	canStructure := class == "base36-upper" || class == "base36-lower" || class == "base62"
	structured := canStructure && len(parts) >= structureMinSamples && anyDigit && anyLetter
	if !structured && !anyLit {
		return []Atom{classAtom(class, width, width)}, false
	}
	out := make([]Atom, 0, width)
	changed := false
	for _, c := range cols {
		switch {
		case c.lit:
			out = append(out, Atom{Literal: string(c.ch), Min: 1, Max: 1})
			changed = true
		case structured && c.pureD && class != "digit":
			out = append(out, classAtom("digit", 1, 1))
			changed = true
		case structured && c.pureU && class != "upper":
			out = append(out, classAtom("upper", 1, 1))
			changed = true
		case structured && c.pureL && class != "lower":
			out = append(out, classAtom("lower", 1, 1))
			changed = true
		default:
			out = append(out, classAtom(class, 1, 1))
		}
	}
	return out, changed
}

func uuidFamily(all [][]segment) string {
	for _, segs := range all {
		if !uuidSegs(segs) {
			return ""
		}
	}
	var u charset
	for _, segs := range all {
		for _, seg := range segs {
			if seg.block {
				u.add(seg.text)
			}
		}
	}
	if !u.subset(hexMixed) || !u.intersects("abcdefABCDEF") {
		return ""
	}
	hasL := u.intersects("abcdef")
	hasU := u.intersects("ABCDEF")
	if hasL && hasU {
		return "hex-mixed"
	}
	if hasL {
		return "hex-lower"
	}
	return "hex-upper"
}

func uuidSegs(segs []segment) bool {
	want := []int{8, 4, 4, 4, 12}
	if len(segs) != 9 {
		return false
	}
	bi := 0
	for i, seg := range segs {
		if i%2 == 0 {
			if !seg.block || len(seg.text) != want[bi] {
				return false
			}
			bi++
			continue
		}
		if seg.block || seg.text != "-" {
			return false
		}
	}
	return true
}

func buildNotes(codes []string, atoms []Atom, uuid, narrowed bool) []Note {
	var notes []Note
	if uuid {
		notes = append(notes, Note{
			ID: "uuid",
			EN: "Separator layout matches a UUID (8-4-4-4-12 hexadecimal).",
			UR: "Separator layout UUID jaisa hai (8-4-4-4-12 hexadecimal).",
		})
	}
	if ok, n, sep := repeatedInfo(atoms); ok {
		notes = append(notes, Note{
			ID: "repeated",
			EN: sprintf("The same block repeats %d times, separated by %q.", n, sep),
			UR: sprintf("Wahi block %d martaba dohrata hai, darmiyan mein %q.", n, sep),
		})
	}
	variable := false
	for _, a := range atoms {
		if a.Min != a.Max {
			variable = true
			break
		}
	}
	if variable {
		notes = append(notes, Note{
			ID: "variable",
			EN: "Sample lengths are not all the same, so the length is a range.",
			UR: "Samples ki lambai ek jaisi nahi, is liye lambai ek range hai.",
		})
	}
	if narrowed {
		notes = append(notes, Note{
			ID: "positional",
			EN: "Multiple samples narrowed one or more positions, such as a column that is always a digit, always a letter, or always the same character.",
			UR: "Kai samples se kuch positions tang ho gayi hain, maslan koi column hamesha digit, hamesha letter, ya hamesha wahi character.",
		})
	}
	if note, ok := ilouNote(codes, atoms); ok {
		notes = append(notes, note)
	}
	return notes
}

func ilouNote(codes []string, atoms []Atom) (Note, bool) {
	var u charset
	for _, code := range codes {
		for i := 0; i < len(code); i++ {
			if isAlnum(code[i]) {
				u[code[i]] = true
			}
		}
	}
	seen := u.intersects("ILOUilou")
	hasLetter := u.intersects(upper) || u.intersects(lower)
	usesCrock := false
	allows := false
	for _, a := range atoms {
		switch a.Class {
		case "crockford-upper", "crockford-lower":
			usesCrock = true
		case "upper", "lower", "alpha", "base36-upper", "base36-lower", "base62":
			allows = true
		}
	}
	if usesCrock && !seen {
		return Note{
			ID: "ilou-excluded",
			EN: "Letters I, L, O, and U never appear across these samples. The mask uses Crockford base32, which leaves them out.",
			UR: "In samples mein I, L, O, aur U kabhi nahi aaye. Mask Crockford base32 hai, jo in letters ko bahar rakhta hai.",
		}, true
	}
	if allows && !seen && hasLetter {
		return Note{
			ID: "ilou-unknown",
			EN: "Letters I, L, O, and U do not appear in these samples. There are not enough samples to exclude them, so those letters stay allowed where the mask allows letters.",
			UR: "In samples mein I, L, O, aur U nahi aaye. Itne samples nahi ke unhein hata diya jaye, is liye jahan mask letters allow karta hai wahan yeh letters rehte hain.",
		}, true
	}
	if allows && seen {
		return Note{
			ID: "ilou-present",
			EN: "At least one of the letters I, L, O, or U appears, so Crockford base32 is not used.",
			UR: "I, L, O, ya U mein se kam az kam aik harf maujood hai, is liye Crockford base32 istemal nahi hota.",
		}, true
	}
	return Note{}, false
}

func repeatedInfo(atoms []Atom) (bool, int, string) {
	var classes []Atom
	var lits []string
	for _, a := range atoms {
		if a.Literal != "" {
			lits = append(lits, a.Literal)
			continue
		}
		classes = append(classes, a)
	}
	if len(classes) < 2 || len(lits) == 0 {
		return false, 0, ""
	}
	first := classes[0]
	for _, c := range classes[1:] {
		if c.Class != first.Class || c.Min != first.Min || c.Max != first.Max {
			return false, 0, ""
		}
	}
	sep := lits[0]
	for _, lit := range lits[1:] {
		if lit != sep {
			return false, 0, ""
		}
	}
	return true, len(classes), sep
}

func structureError(all [][]segment) error {
	first := all[0]
	for idx, segs := range all[1:] {
		if len(segs) != len(first) {
			return errCode("sample-shape", itoa(idx+2))
		}
		for i := range first {
			if segs[i].block != first[i].block || (!segs[i].block && segs[i].text != first[i].text) {
				return errCode("sample-shape", itoa(idx+2))
			}
		}
	}
	return nil
}

func splitSegments(s string) []segment {
	var out []segment
	for i := 0; i < len(s); {
		if isAlnum(s[i]) {
			j := i + 1
			for j < len(s) && isAlnum(s[j]) {
				j++
			}
			out = append(out, segment{block: true, text: s[i:j]})
			i = j
			continue
		}
		j := i + 1
		for j < len(s) && !isAlnum(s[j]) {
			j++
		}
		out = append(out, segment{block: false, text: s[i:j]})
		i = j
	}
	return out
}

func isAlnum(b byte) bool {
	return (b >= '0' && b <= '9') || (b >= 'A' && b <= 'Z') || (b >= 'a' && b <= 'z')
}

func mergeAtoms(in []Atom) []Atom {
	if len(in) == 0 {
		return nil
	}
	out := []Atom{in[0]}
	for _, a := range in[1:] {
		last := &out[len(out)-1]
		if last.Literal != "" && a.Literal != "" && last.Min == 1 && last.Max == 1 && a.Min == 1 && a.Max == 1 {
			last.Literal += a.Literal
			continue
		}
		if last.Literal == "" && a.Literal == "" && last.Class == a.Class && last.Alphabet == a.Alphabet && last.Min == last.Max && a.Min == a.Max {
			last.Min += a.Min
			last.Max += a.Max
			continue
		}
		out = append(out, a)
	}
	return out
}

func itoa(n int) string {
	if n == 0 {
		return "0"
	}
	var b [16]byte
	i := len(b)
	for n > 0 {
		i--
		b[i] = byte('0' + n%10)
		n /= 10
	}
	return string(b[i:])
}

func sprintf(format string, args ...any) string {
	return fmt.Sprintf(format, args...)
}
