package pattern

import (
	"fmt"
	"math/big"
	"sort"
	"strings"
)

// Format renders atoms as the canonical compact mask.
func Format(atoms []Atom) string {
	var b strings.Builder
	for _, a := range atoms {
		if a.Literal != "" {
			b.WriteString(escapeLiteral(a.Literal))
			writeQuant(&b, a.Min, a.Max)
			continue
		}
		if info, ok := classByID[a.Class]; ok {
			b.WriteString(info.mask)
		} else {
			b.WriteString(renderCustom(a.Alphabet))
		}
		writeQuant(&b, a.Min, a.Max)
	}
	return b.String()
}

func writeQuant(b *strings.Builder, min, max int) {
	if min == 1 && max == 1 {
		return
	}
	if min == max {
		fmt.Fprintf(b, "{%d}", min)
		return
	}
	fmt.Fprintf(b, "{%d,%d}", min, max)
}

func escapeLiteral(s string) string {
	var b strings.Builder
	for i := 0; i < len(s); i++ {
		switch s[i] {
		case '\\', '[', ']', '{', '}':
			b.WriteByte('\\')
		}
		b.WriteByte(s[i])
	}
	return b.String()
}

func renderCustom(alpha string) string {
	var b strings.Builder
	b.WriteByte('[')
	for i := 0; i < len(alpha); {
		j := i
		for j+1 < len(alpha) && alpha[j+1] == alpha[j]+1 {
			j++
		}
		if j-i >= 2 {
			b.WriteByte(alpha[i])
			b.WriteByte('-')
			b.WriteByte(alpha[j])
		} else {
			for k := i; k <= j; k++ {
				c := alpha[k]
				if c == '\\' || c == '-' || c == ']' || c == '[' {
					b.WriteByte('\\')
				}
				b.WriteByte(c)
			}
		}
		i = j + 1
	}
	b.WriteByte(']')
	return b.String()
}

// Symbol is the space-separated compact reading of the mask.
func Symbol(atoms []Atom) string {
	var toks []string
	for _, a := range atoms {
		if a.Literal != "" {
			if a.Min != a.Max {
				toks = append(toks, fmt.Sprintf("%s{%d,%d}", a.Literal, a.Min, a.Max))
				continue
			}
			for n := 0; n < a.Min; n++ {
				for i := 0; i < len(a.Literal); i++ {
					toks = append(toks, string(a.Literal[i]))
				}
			}
			continue
		}
		sym := "*"
		if info, ok := classByID[a.Class]; ok {
			sym = info.symbol
		}
		if a.Min != a.Max {
			toks = append(toks, fmt.Sprintf("%s{%d,%d}", sym, a.Min, a.Max))
			continue
		}
		for n := 0; n < a.Min; n++ {
			toks = append(toks, sym)
		}
	}
	return strings.Join(toks, " ")
}

// Plain describes atoms in English ("en") or Roman Urdu ("ur").
func Plain(atoms []Atom, lang string) string {
	parts := make([]string, len(atoms))
	for i, a := range atoms {
		parts[i] = describeAtom(a, lang)
	}
	sep := "; then "
	if lang == "ur" {
		sep = "; phir "
	}
	if len(parts) == 0 {
		return ""
	}
	return strings.Join(parts, sep) + "."
}

func describeAtom(a Atom, lang string) string {
	ur := lang == "ur"
	if a.Literal != "" {
		if len(a.Literal) == 1 && a.Min == 1 && a.Max == 1 {
			if ur {
				return fmt.Sprintf("literal character %q", a.Literal)
			}
			return fmt.Sprintf("the literal character %q", a.Literal)
		}
		if a.Min == 1 && a.Max == 1 {
			if ur {
				return fmt.Sprintf("literal text %q", a.Literal)
			}
			return fmt.Sprintf("the literal text %q", a.Literal)
		}
		if ur {
			return fmt.Sprintf("literal text %q, %s", a.Literal, lengthPhrase(a.Min, a.Max, ur))
		}
		return fmt.Sprintf("the literal text %q, %s", a.Literal, lengthPhrase(a.Min, a.Max, ur))
	}
	info, known := classByID[a.Class]
	one, many := "character from a custom set", "characters from a custom set"
	oneU, manyU := "custom set ka harf", "custom set ke harf"
	if known {
		one, many = info.oneEN, info.manyEN
		oneU, manyU = info.oneUR, info.manyUR
	}
	if ur {
		if a.Min == a.Max && a.Min == 1 {
			return "1 " + oneU
		}
		if a.Min == a.Max {
			return fmt.Sprintf("%d %s", a.Min, manyU)
		}
		return fmt.Sprintf("%d se %d %s", a.Min, a.Max, manyU)
	}
	if a.Min == a.Max && a.Min == 1 {
		return "1 " + one
	}
	if a.Min == a.Max {
		return fmt.Sprintf("%d %s", a.Min, many)
	}
	return fmt.Sprintf("between %d and %d %s", a.Min, a.Max, many)
}

func lengthPhrase(min, max int, ur bool) string {
	if min == max {
		if ur {
			return fmt.Sprintf("%d martaba", min)
		}
		return fmt.Sprintf("%d times", min)
	}
	if ur {
		return fmt.Sprintf("%d se %d martaba", min, max)
	}
	return fmt.Sprintf("between %d and %d times", min, max)
}

// Reading shows the first sample one character at a time: D, L, l, or the raw mark.
func Reading(code string) string {
	toks := make([]string, 0, len(code))
	for i := 0; i < len(code); i++ {
		c := code[i]
		switch {
		case c >= '0' && c <= '9':
			toks = append(toks, "D")
		case c >= 'A' && c <= 'Z':
			toks = append(toks, "L")
		case c >= 'a' && c <= 'z':
			toks = append(toks, "l")
		default:
			toks = append(toks, string(c))
		}
	}
	return strings.Join(toks, " ")
}

// Parse reads a mask typed by the user. The result uses the same canonical classes as Infer.
func Parse(mask string) ([]Atom, error) {
	if strings.TrimSpace(mask) == "" {
		return nil, errCode("bad-mask", "empty")
	}
	var atoms []Atom
	i := 0
	for i < len(mask) {
		if mask[i] == '[' {
			alpha, next, err := parseClass(mask, i)
			if err != nil {
				return nil, err
			}
			i = next
			min, max := 1, 1
			if i < len(mask) && mask[i] == '{' {
				min, max, i, err = parseQuant(mask, i)
				if err != nil {
					return nil, err
				}
			}
			id := classID(alpha)
			atoms = append(atoms, Atom{Class: id, Alphabet: alpha, Min: min, Max: max})
			continue
		}
		if mask[i] == '{' {
			return nil, errCode("bad-mask", "quantifier")
		}
		ch, next, err := parseLitChar(mask, i)
		if err != nil {
			return nil, err
		}
		i = next
		min, max := 1, 1
		if i < len(mask) && mask[i] == '{' {
			min, max, i, err = parseQuant(mask, i)
			if err != nil {
				return nil, err
			}
		}
		atoms = append(atoms, Atom{Literal: string(ch), Min: min, Max: max})
	}
	if len(atoms) == 0 {
		return nil, errCode("bad-mask", "empty")
	}
	return mergeAtoms(atoms), nil
}

func parseClass(mask string, i int) (string, int, error) {
	i++
	var chars []byte
	if i >= len(mask) || mask[i] == ']' {
		return "", 0, errCode("bad-mask", "empty-class")
	}
	for i < len(mask) && mask[i] != ']' {
		if mask[i] == '\\' {
			if i+1 >= len(mask) {
				return "", 0, errCode("bad-mask", "escape")
			}
			chars = append(chars, mask[i+1])
			i += 2
			continue
		}
		if i+2 < len(mask) && mask[i+1] == '-' && mask[i+2] != ']' {
			start := mask[i]
			end := mask[i+2]
			if end < start {
				return "", 0, errCode("bad-mask", "range")
			}
			for c := start; ; c++ {
				chars = append(chars, c)
				if c == end {
					break
				}
			}
			i += 3
			continue
		}
		chars = append(chars, mask[i])
		i++
	}
	if i >= len(mask) || mask[i] != ']' {
		return "", 0, errCode("bad-mask", "unclosed")
	}
	alpha := normAlpha(string(chars))
	if alpha == "" {
		return "", 0, errCode("bad-mask", "empty-class")
	}
	return alpha, i + 1, nil
}

func parseLitChar(mask string, i int) (byte, int, error) {
	if mask[i] == '\\' {
		if i+1 >= len(mask) {
			return 0, 0, errCode("bad-mask", "escape")
		}
		return mask[i+1], i + 2, nil
	}
	return mask[i], i + 1, nil
}

func parseQuant(mask string, i int) (int, int, int, error) {
	i++
	j := i
	for j < len(mask) && mask[j] >= '0' && mask[j] <= '9' {
		j++
	}
	if j == i {
		return 0, 0, 0, errCode("bad-mask", "quantifier")
	}
	min, err := atoi(mask[i:j])
	if err != nil {
		return 0, 0, 0, errCode("bad-mask", "quantifier")
	}
	max := min
	if j < len(mask) && mask[j] == ',' {
		j++
		k := j
		for k < len(mask) && mask[k] >= '0' && mask[k] <= '9' {
			k++
		}
		if k == j {
			return 0, 0, 0, errCode("bad-mask", "quantifier")
		}
		max, err = atoi(mask[j:k])
		if err != nil {
			return 0, 0, 0, errCode("bad-mask", "quantifier")
		}
		j = k
	}
	if j >= len(mask) || mask[j] != '}' {
		return 0, 0, 0, errCode("bad-mask", "quantifier")
	}
	if min > max || max > maxAtomLength {
		return 0, 0, 0, errCode("bad-mask", "quantifier")
	}
	return min, max, j + 1, nil
}

func atoi(s string) (int, error) {
	n := 0
	for i := 0; i < len(s); i++ {
		n = n*10 + int(s[i]-'0')
		if n > maxAtomLength*10 {
			return 0, errCode("bad-mask", "quantifier")
		}
	}
	return n, nil
}

func normAlpha(s string) string {
	seen := [128]bool{}
	var b []byte
	for i := 0; i < len(s); i++ {
		c := s[i]
		if c >= 128 || seen[c] {
			continue
		}
		seen[c] = true
		b = append(b, c)
	}
	sort.Slice(b, func(i, j int) bool { return b[i] < b[j] })
	return string(b)
}

func classID(alpha string) string {
	for _, c := range classList {
		if c.alpha == alpha {
			return c.id
		}
	}
	return "custom"
}

// Matches reports whether s is one of the strings the atoms allow.
func Matches(atoms []Atom, s string) bool {
	var rec func(i int, s string) bool
	rec = func(i int, s string) bool {
		if i == len(atoms) {
			return s == ""
		}
		a := atoms[i]
		if a.Literal != "" {
			for n := a.Min; n <= a.Max; n++ {
				need := strings.Repeat(a.Literal, n)
				if len(need) > len(s) || !strings.HasPrefix(s, need) {
					continue
				}
				if rec(i+1, s[len(need):]) {
					return true
				}
			}
			return false
		}
		limit := 0
		for limit < len(s) && limit < a.Max && byteInAlpha(a.Alphabet, s[limit]) {
			limit++
		}
		if a.Min > limit {
			return false
		}
		for k := a.Min; k <= limit; k++ {
			if rec(i+1, s[k:]) {
				return true
			}
		}
		return false
	}
	return rec(0, s)
}

func byteInAlpha(alpha string, c byte) bool {
	for i := 0; i < len(alpha); i++ {
		if alpha[i] == c {
			return true
		}
	}
	return false
}

// Space is the number of distinct strings the atoms can produce.
func Space(atoms []Atom) *big.Int {
	total := big.NewInt(1)
	for _, a := range atoms {
		total.Mul(total, atomWays(a))
	}
	return total
}

func atomWays(a Atom) *big.Int {
	if a.Literal != "" {
		return big.NewInt(int64(a.Max - a.Min + 1))
	}
	n := big.NewInt(int64(len(a.Alphabet)))
	sum := big.NewInt(0)
	for k := a.Min; k <= a.Max; k++ {
		if k == 0 {
			sum.Add(sum, big.NewInt(1))
			continue
		}
		pow := new(big.Int).Exp(n, big.NewInt(int64(k)), nil)
		sum.Add(sum, pow)
	}
	return sum
}

// OutputSpace is the number of distinct strings generation can emit.
// In apply mode the last character is computed, so the space shrinks.
func OutputSpace(atoms []Atom, apply bool) *big.Int {
	s := Space(atoms)
	if !apply || len(atoms) == 0 {
		return s
	}
	last := atoms[len(atoms)-1]
	if last.Literal != "" || last.Min != last.Max || last.Min < 1 || len(last.Alphabet) == 0 {
		return s
	}
	return new(big.Int).Div(s, big.NewInt(int64(len(last.Alphabet))))
}
