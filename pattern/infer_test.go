package pattern

import (
	"bytes"
	"encoding/json"
	"math/big"
	"os"
	"strings"
	"testing"
)

func TestInferMasks(t *testing.T) {
	user := "anything/myproject_details/8DMAZ4HJ60KJC02QC7NX?anything&anything"
	cases := []struct {
		name    string
		samples []string
		part    string
		mask    string
		notes   string
		checks  string
		prefix  string
		suffix  string
		err     string
	}{
		{
			name:    "user-sample",
			samples: []string{user},
			part:    "8DMAZ4HJ60KJC02QC7NX",
			mask:    "[A-Z0-9]{20}",
			notes:   "ilou-unknown",
			prefix:  "anything/myproject_details/",
			suffix:  "?anything&anything",
		},
		{
			name:    "user-autodetect",
			samples: []string{user},
			mask:    "[A-Z0-9]{20}",
			notes:   "ilou-unknown",
			prefix:  "anything/myproject_details/",
			suffix:  "?anything&anything",
		},
		{
			name:    "user-https",
			samples: []string{"https://draw.example/myproject_details/8DMAZ4HJ60KJC02QC7NX?src=app&ref=1"},
			mask:    "[A-Z0-9]{20}",
			notes:   "ilou-unknown",
			prefix:  "https://draw.example/myproject_details/",
			suffix:  "?src=app&ref=1",
		},
		{
			name:    "uuid",
			samples: []string{"550e8400-e29b-41d4-a716-446655440000"},
			mask:    "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}",
			notes:   "uuid",
		},
		{
			name:    "hex-lower",
			samples: []string{"deadbeef"},
			mask:    "[0-9a-f]{8}",
		},
		{
			name:    "hex-upper",
			samples: []string{"DEADBEEF"},
			mask:    "[0-9A-F]{8}",
		},
		{
			name:    "hex-mixed",
			samples: []string{"deadbeef", "DEADBEEF"},
			mask:    "[0-9A-Fa-f]{8}",
		},
		{
			name:    "hex-digits",
			samples: []string{"a1b2c3d4"},
			mask:    "[0-9a-f]{8}",
		},
		{
			name:    "base32-rfc4648",
			samples: []string{"GEZDGNBVGY3TQOJQ"},
			mask:    "[A-Z2-7]{16}",
		},
		{
			name:    "dashed-blocks",
			samples: []string{"QM7K-2N4P-ZX91"},
			mask:    "[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}",
			notes:   "repeated,ilou-unknown",
		},
		{
			name:    "slash-blocks",
			samples: []string{"AB12/CD34/EF56"},
			mask:    "[0-9A-F]{4}/[0-9A-F]{4}/[0-9A-F]{4}",
			notes:   "repeated",
		},
		{
			name:    "mixed-case",
			samples: []string{"aB3dEf9G"},
			mask:    "[A-Za-z0-9]{8}",
			notes:   "ilou-unknown",
		},
		{
			name:    "digits",
			samples: []string{"004821"},
			mask:    "[0-9]{6}",
		},
		{
			name:    "upper-letters",
			samples: []string{"ABCDEFGH"},
			mask:    "[A-Z]{8}",
			notes:   "ilou-unknown",
		},
		{
			name: "crockford",
			samples: []string{
				"Q1M2Z3K8",
				"1Q2N3P4R",
				"8M2T3W4X",
				"2Y3Q4Z50",
				"K3R4N5P9",
			},
			mask:  "[0-9A-HJKMNP-TV-Z]{8}",
			notes: "ilou-excluded",
		},
		{
			name: "ilou-present",
			samples: []string{
				"Q1M2Z3K8",
				"1I2N3P4R",
				"8M2T3W4X",
				"2O3Y4Q5Z",
				"K3R4L5U9",
			},
			mask:  "[A-Z0-9]{8}",
			notes: "ilou-present",
		},
		{
			name: "crockford-too-short",
			samples: []string{
				"Q1M8",
				"1Q2N",
				"8M3T",
				"2Y4Q",
				"K0R9",
			},
			mask:  "[A-Z0-9]{4}",
			notes: "ilou-unknown",
		},
		{
			name: "positional",
			samples: []string{
				"1ABCDE",
				"2FGHIJ",
				"3KLMNO",
				"4PQRST",
				"5UVWXY",
			},
			mask:  "[0-9][A-Z]{5}",
			notes: "positional,ilou-present",
		},
		{
			name: "literal-lock",
			samples: []string{
				"QQ1234",
				"QQ9876",
				"QQ5550",
			},
			mask:  "QQ[A-Z0-9]{4}",
			notes: "positional,ilou-unknown",
		},
		{
			name: "no-literal-with-two",
			samples: []string{
				"QQ1234",
				"ZZ9876",
			},
			mask:  "[A-Z0-9]{6}",
			notes: "ilou-unknown",
		},
		{
			name: "variable",
			samples: []string{
				"QM12",
				"QM1234ZZ",
			},
			mask:  "[A-Z0-9]{4,8}",
			notes: "variable,ilou-unknown",
		},
		{
			name:    "luhn",
			samples: []string{"12345674", "76543214", "31415920"},
			mask:    "[0-9]{8}",
			checks:  "luhn",
		},
		{
			name:    "sum10",
			samples: []string{"246800", "135795", "908175"},
			mask:    "[0-9]{6}",
			checks:  "sum-mod-10",
		},
		{
			name:    "sum36",
			samples: []string{"QM7K03", "A1B2C0", "Z9Y8XB"},
			mask:    "[A-Z0-9]{6}",
			notes:   "ilou-unknown",
			checks:  "sum-mod-36",
		},
		{
			name:    "part-missing",
			samples: []string{user},
			part:    "NOT-IN-SAMPLE",
			err:     "part-not-found",
		},
		{
			name:    "part-ambiguous",
			samples: []string{"aaaXaaa"},
			part:    "aaa",
			err:     "part-ambiguous",
		},
		{
			name:    "shape",
			samples: []string{"AB-12", "ABCD"},
			err:     "sample-shape",
		},
		{
			name:    "non-ascii",
			samples: []string{"codé1234"},
			err:     "non-ascii",
		},
		{
			name:    "empty",
			samples: []string{"  "},
			err:     "empty-input",
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got, err := Infer(tc.samples, tc.part)
			if tc.err != "" {
				if err == nil {
					t.Fatalf("expected error %s", tc.err)
				}
				pe, ok := err.(*Error)
				if !ok || pe.Code != tc.err {
					t.Fatalf("error %v, want code %s", err, tc.err)
				}
				return
			}
			if err != nil {
				t.Fatal(err)
			}
			if got.Mask != tc.mask {
				t.Errorf("mask %q want %q", got.Mask, tc.mask)
			}
			if ids := noteIDs(got.Notes); ids != tc.notes {
				t.Errorf("notes %q want %q", ids, tc.notes)
			}
			if ids := checkIDs(got.Checks); ids != tc.checks {
				t.Errorf("checks %q want %q", ids, tc.checks)
			}
			if got.Prefix != tc.prefix || got.Suffix != tc.suffix {
				t.Errorf("template %q | %q want %q | %q", got.Prefix, got.Suffix, tc.prefix, tc.suffix)
			}
			if !Matches(got.Atoms, got.Codes[0]) {
				t.Errorf("sample %q does not match %s", got.Codes[0], got.Mask)
			}
			parsed, err := Parse(got.Mask)
			if err != nil {
				t.Fatal(err)
			}
			if Format(parsed) != got.Mask {
				t.Errorf("round trip %q -> %q", got.Mask, Format(parsed))
			}
			t.Logf("plainEN: %s", got.PlainEN)
			t.Logf("plainUR: %s", got.PlainUR)
			t.Logf("symbol: %s", got.Symbol)
			t.Logf("reading: %s", got.Reading)
		})
	}
}

func TestWriteVectors(t *testing.T) {
	if os.Getenv("UPDATE_VECTORS") != "1" {
		t.Skip()
	}
	type note struct {
		ID string `json:"id"`
		EN string `json:"en"`
		UR string `json:"ur"`
	}
	type check struct {
		ID string `json:"id"`
		EN string `json:"en"`
		UR string `json:"ur"`
	}
	type vec struct {
		Name    string   `json:"name"`
		Samples []string `json:"samples"`
		Part    string   `json:"part,omitempty"`
		Mask    string   `json:"mask,omitempty"`
		Symbol  string   `json:"symbol,omitempty"`
		PlainEN string   `json:"plainEN,omitempty"`
		PlainUR string   `json:"plainUR,omitempty"`
		Reading string   `json:"reading,omitempty"`
		Prefix  string   `json:"prefix,omitempty"`
		Suffix  string   `json:"suffix,omitempty"`
		Notes   []note   `json:"notes,omitempty"`
		Checks  []check  `json:"checks,omitempty"`
		Error   string   `json:"error,omitempty"`
	}
	inputs := []struct {
		name    string
		samples []string
		part    string
	}{
		{"user-sample", []string{"anything/myproject_details/8DMAZ4HJ60KJC02QC7NX?anything&anything"}, "8DMAZ4HJ60KJC02QC7NX"},
		{"user-autodetect", []string{"anything/myproject_details/8DMAZ4HJ60KJC02QC7NX?anything&anything"}, ""},
		{"user-https", []string{"https://draw.example/myproject_details/8DMAZ4HJ60KJC02QC7NX?src=app&ref=1"}, ""},
		{"uuid", []string{"550e8400-e29b-41d4-a716-446655440000"}, ""},
		{"hex-lower", []string{"deadbeef"}, ""},
		{"hex-upper", []string{"DEADBEEF"}, ""},
		{"hex-mixed", []string{"deadbeef", "DEADBEEF"}, ""},
		{"hex-digits", []string{"a1b2c3d4"}, ""},
		{"base32-rfc4648", []string{"GEZDGNBVGY3TQOJQ"}, ""},
		{"dashed-blocks", []string{"QM7K-2N4P-ZX91"}, ""},
		{"slash-blocks", []string{"AB12/CD34/EF56"}, ""},
		{"mixed-case", []string{"aB3dEf9G"}, ""},
		{"digits", []string{"004821"}, ""},
		{"upper-letters", []string{"ABCDEFGH"}, ""},
		{"crockford", []string{"Q1M2Z3K8", "1Q2N3P4R", "8M2T3W4X", "2Y3Q4Z50", "K3R4N5P9"}, ""},
		{"ilou-present", []string{"Q1M2Z3K8", "1I2N3P4R", "8M2T3W4X", "2O3Y4Q5Z", "K3R4L5U9"}, ""},
		{"crockford-too-short", []string{"Q1M8", "1Q2N", "8M3T", "2Y4Q", "K0R9"}, ""},
		{"positional", []string{"1ABCDE", "2FGHIJ", "3KLMNO", "4PQRST", "5UVWXY"}, ""},
		{"literal-lock", []string{"QQ1234", "QQ9876", "QQ5550"}, ""},
		{"no-literal-with-two", []string{"QQ1234", "ZZ9876"}, ""},
		{"variable", []string{"QM12", "QM1234ZZ"}, ""},
		{"luhn", []string{"12345674", "76543214", "31415920"}, ""},
		{"sum10", []string{"246800", "135795", "908175"}, ""},
		{"sum36", []string{"QM7K03", "A1B2C0", "Z9Y8XB"}, ""},
		{"part-missing", []string{"anything/myproject_details/8DMAZ4HJ60KJC02QC7NX?anything&anything"}, "NOT-IN-SAMPLE"},
		{"part-ambiguous", []string{"aaaXaaa"}, "aaa"},
		{"shape", []string{"AB-12", "ABCD"}, ""},
		{"non-ascii", []string{"codé1234"}, ""},
	}
	var out []vec
	for _, in := range inputs {
		got, err := Infer(in.samples, in.part)
		item := vec{Name: in.name, Samples: in.samples, Part: in.part}
		if err != nil {
			item.Error = err.(*Error).Code
			out = append(out, item)
			continue
		}
		item.Mask = got.Mask
		item.Symbol = got.Symbol
		item.PlainEN = got.PlainEN
		item.PlainUR = got.PlainUR
		item.Reading = got.Reading
		item.Prefix = got.Prefix
		item.Suffix = got.Suffix
		for _, n := range got.Notes {
			item.Notes = append(item.Notes, note{n.ID, n.EN, n.UR})
		}
		for _, c := range got.Checks {
			item.Checks = append(item.Checks, check{c.ID, c.EN, c.UR})
		}
		out = append(out, item)
	}
	raw, err := json.MarshalIndent(map[string]any{"cases": out}, "", "  ")
	if err != nil {
		t.Fatal(err)
	}
	raw = append(raw, '\n')
	if err := os.WriteFile("../testdata/vectors.json", raw, 0o644); err != nil {
		t.Fatal(err)
	}
}

func noteIDs(notes []Note) string {
	ids := make([]string, len(notes))
	for i, n := range notes {
		ids[i] = n.ID
	}
	return strings.Join(ids, ",")
}

func checkIDs(checks []Check) string {
	ids := make([]string, len(checks))
	for i, c := range checks {
		ids[i] = c.ID
	}
	return strings.Join(ids, ",")
}

func TestSpaceAndOverflow(t *testing.T) {
	res, err := Infer([]string{"00"}, "")
	if err != nil {
		t.Fatal(err)
	}
	if Space(res.Atoms).Cmp(big.NewInt(100)) != 0 {
		t.Fatalf("space %s", Space(res.Atoms))
	}
	var buf bytes.Buffer
	_, err = Generate(res, Request{Count: 101, ExtraCodes: res.Codes}, &buf)
	if err == nil {
		t.Fatal("expected overflow")
	}
	if _, ok := err.(*SpaceError); !ok {
		t.Fatalf("got %T %v", err, err)
	}
	buf.Reset()
	out, err := Generate(res, Request{Count: 99, ExtraCodes: res.Codes}, &buf)
	if err != nil {
		t.Fatal(err)
	}
	if out.Written != 99 {
		t.Fatalf("wrote %d", out.Written)
	}
	lines := splitNonEmpty(buf.String())
	if len(lines) != 99 {
		t.Fatalf("lines %d", len(lines))
	}
	seen := map[string]struct{}{}
	for _, line := range lines {
		if line == "00" {
			t.Fatal("sample was reissued")
		}
		if !Matches(res.Atoms, line) {
			t.Fatalf("bad code %s", line)
		}
		if _, ok := seen[line]; ok {
			t.Fatalf("duplicate %s", line)
		}
		seen[line] = struct{}{}
	}
}

func TestGenerateProperties(t *testing.T) {
	res, err := Infer([]string{"anything/myproject_details/8DMAZ4HJ60KJC02QC7NX?anything&anything"}, "8DMAZ4HJ60KJC02QC7NX")
	if err != nil {
		t.Fatal(err)
	}
	var buf bytes.Buffer
	_, err = Generate(res, Request{Count: 200, ExtraCodes: res.Codes}, &buf)
	if err != nil {
		t.Fatal(err)
	}
	lines := splitNonEmpty(buf.String())
	if len(lines) != 200 {
		t.Fatalf("lines %d", len(lines))
	}
	seen := map[string]struct{}{}
	prefix := "anything/myproject_details/"
	suffix := "?anything&anything"
	for _, line := range lines {
		if !strings.HasPrefix(line, prefix) || !strings.HasSuffix(line, suffix) {
			t.Fatalf("template changed: %s", line)
		}
		code := strings.TrimSuffix(strings.TrimPrefix(line, prefix), suffix)
		if !Matches(res.Atoms, code) {
			t.Fatalf("%s does not match %s", code, res.Mask)
		}
		if code == res.Codes[0] {
			t.Fatal("sample repeated")
		}
		if _, ok := seen[code]; ok {
			t.Fatal("duplicate")
		}
		seen[code] = struct{}{}
	}
}

func TestExcludeAndFill(t *testing.T) {
	res, err := Infer([]string{"5"}, "")
	if err != nil {
		t.Fatal(err)
	}
	var buf bytes.Buffer
	_, err = Generate(res, Request{Count: 10, ExtraCodes: res.Codes}, &buf)
	if _, ok := err.(*SpaceError); !ok {
		t.Fatalf("want space error, got %v", err)
	}
	buf.Reset()
	if _, err := Generate(res, Request{Count: 9, ExtraCodes: res.Codes}, &buf); err != nil {
		t.Fatal(err)
	}
	got := splitNonEmpty(buf.String())
	if len(got) != 9 || contains(got, "5") {
		t.Fatalf("got %v", got)
	}

	res, err = Infer([]string{"00"}, "")
	if err != nil {
		t.Fatal(err)
	}
	buf.Reset()
	excluded := []string{"01", "02", "not-a-code", "url/00?x=1"}
	out, err := Generate(res, Request{Count: 97, ExcludeLines: excluded, ExtraCodes: res.Codes}, &buf)
	if err != nil {
		t.Fatal(err)
	}
	if out.Ignored != 2 {
		t.Fatalf("ignored %d", out.Ignored)
	}
	lines := splitNonEmpty(buf.String())
	if len(lines) != 97 || contains(lines, "00") || contains(lines, "01") || contains(lines, "02") {
		t.Fatalf("exclude failed, %d lines", len(lines))
	}
}

func TestApplyLuhn(t *testing.T) {
	res, err := Infer([]string{"12345674", "76543214", "31415920"}, "")
	if err != nil {
		t.Fatal(err)
	}
	var buf bytes.Buffer
	_, err = Generate(res, Request{Count: 40, CheckMode: "apply", ExtraCodes: res.Codes}, &buf)
	if err != nil {
		t.Fatal(err)
	}
	for _, line := range splitNonEmpty(buf.String()) {
		if !luhnOK(line) {
			t.Fatalf("not luhn %s", line)
		}
		if !Matches(res.Atoms, line) {
			t.Fatalf("mask %s", line)
		}
	}
	buf.Reset()
	_, err = Generate(res, Request{Count: 5, CheckMode: "format"}, &buf)
	if err != nil {
		t.Fatal(err)
	}
}

func TestLargeUnique(t *testing.T) {
	res, err := Infer([]string{"8DMAZ4HJ60KJC02QC7NX"}, "")
	if err != nil {
		t.Fatal(err)
	}
	var buf bytes.Buffer
	n := 50000
	if _, err := Generate(res, Request{Count: n}, &buf); err != nil {
		t.Fatal(err)
	}
	seen := make(map[string]struct{}, n)
	lines := 0
	for _, line := range splitNonEmpty(buf.String()) {
		lines++
		if len(line) != 20 || !Matches(res.Atoms, line) {
			t.Fatalf("bad %s", line)
		}
		if _, ok := seen[line]; ok {
			t.Fatal("duplicate")
		}
		seen[line] = struct{}{}
	}
	if lines != n {
		t.Fatalf("lines %d", lines)
	}
}

func TestVariableAndCustomParse(t *testing.T) {
	atoms, err := Parse("[0-9]{1,3}X")
	if err != nil {
		t.Fatal(err)
	}
	if Format(atoms) != "[0-9]{1,3}X" {
		t.Fatalf("format %s", Format(atoms))
	}
	var buf bytes.Buffer
	res := &Result{Atoms: atoms, Mask: Format(atoms)}
	if _, err := Generate(res, Request{Count: 30}, &buf); err != nil {
		t.Fatal(err)
	}
	for _, line := range splitNonEmpty(buf.String()) {
		if !Matches(atoms, line) {
			t.Fatalf("mismatch %s", line)
		}
	}
	if _, err := Parse("[Z-A]"); err == nil {
		t.Fatal("expected bad range")
	}
}

func splitNonEmpty(s string) []string {
	var out []string
	for _, line := range strings.Split(s, "\n") {
		if line != "" {
			out = append(out, line)
		}
	}
	return out
}

func contains(ss []string, want string) bool {
	for _, s := range ss {
		if s == want {
			return true
		}
	}
	return false
}
