package main

import (
	"bytes"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

const userSample = "anything/myproject_details/8DMAZ4HJ60KJC02QC7NX?anything&anything"
const userPart = "8DMAZ4HJ60KJC02QC7NX"

func TestFlagModeUserSample(t *testing.T) {
	var out, errb bytes.Buffer
	code := runMode([]string{
		"--sample", userSample,
		"--part", userPart,
		"--count", "5",
	}, strings.NewReader(""), &out, &errb, false)
	if code != 0 {
		t.Fatalf("exit %d\n%s\n%s", code, errb.String(), out.String())
	}
	if !strings.Contains(errb.String(), "Mask: [A-Z0-9]{20}") {
		t.Fatalf("report:\n%s", errb.String())
	}
	if !strings.Contains(errb.String(), "Secret signatures and HMACs are not guessed.") {
		t.Fatal(errb.String())
	}
	lines := nonEmpty(out.String())
	if len(lines) != 5 {
		t.Fatalf("lines %d\n%s", len(lines), out.String())
	}
	seen := map[string]bool{}
	for _, line := range lines {
		if !strings.HasPrefix(line, "anything/myproject_details/") || !strings.HasSuffix(line, "?anything&anything") {
			t.Fatalf("template changed: %s", line)
		}
		if strings.Contains(line, userPart) {
			t.Fatal("sample was reissued")
		}
		if seen[line] {
			t.Fatal("duplicate")
		}
		seen[line] = true
	}
}

func TestRomanUrduAndBare(t *testing.T) {
	var out, errb bytes.Buffer
	code := runMode([]string{"--lang", "ur", "--sample", userPart, "--count", "2", "--bare"}, strings.NewReader(""), &out, &errb, false)
	if code != 0 {
		t.Fatal(errb.String())
	}
	if !strings.Contains(errb.String(), "Alfaaz:") || !strings.Contains(errb.String(), "Mask: [A-Z0-9]{20}") {
		t.Fatal(errb.String())
	}
	for _, line := range nonEmpty(out.String()) {
		if strings.Contains(line, "/") || len(line) != 20 {
			t.Fatalf("bare code %q", line)
		}
	}
}

func TestInteractive(t *testing.T) {
	in := userSample + "\n\n\n4\n"
	var out, errb bytes.Buffer
	code := runMode(nil, strings.NewReader(in), &out, &errb, true)
	if code != 0 {
		t.Fatalf("exit %d\n%s\n%s", code, errb.String(), out.String())
	}
	text := out.String()
	if !strings.Contains(text, "How many new codes?") || !strings.Contains(text, "Mask: [A-Z0-9]{20}") {
		t.Fatal(text)
	}
	wrapped := 0
	for _, line := range nonEmpty(text) {
		if strings.HasPrefix(line, "anything/myproject_details/") && strings.HasSuffix(line, "?anything&anything") {
			wrapped++
		}
	}
	if wrapped != 4 {
		t.Fatalf("wrapped %d\n%s", wrapped, text)
	}
}

func TestInteractiveRomanUrdu(t *testing.T) {
	in := userSample + "\n\n\n2\n"
	var out, errb bytes.Buffer
	code := runMode([]string{"--lang", "roman-urdu"}, strings.NewReader(in), &out, &errb, true)
	if code != 0 {
		t.Fatal(errb.String(), out.String())
	}
	if !strings.Contains(out.String(), "Kitne naye codes chahiye?") || !strings.Contains(out.String(), "Alfaaz:") {
		t.Fatal(out.String())
	}
}

func TestOverflowAndExclude(t *testing.T) {
	var out, errb bytes.Buffer
	code := runMode([]string{"--sample", "00", "--count", "101"}, strings.NewReader(""), &out, &errb, false)
	if code != 2 {
		t.Fatalf("exit %d %s", code, errb.String())
	}
	if !strings.Contains(errb.String(), "cannot generate 101") || !strings.Contains(errb.String(), "100") {
		t.Fatal(errb.String())
	}

	dir := t.TempDir()
	ex := filepath.Join(dir, "issued.txt")
	if err := os.WriteFile(ex, []byte("01\r\nnope\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	dst := filepath.Join(dir, "out.csv")
	out.Reset()
	errb.Reset()
	code = runMode([]string{"--sample", "00", "--count", "5", "--exclude", ex, "--csv", "--out", dst}, strings.NewReader(""), &out, &errb, false)
	if code != 0 {
		t.Fatal(errb.String())
	}
	if !strings.Contains(errb.String(), "Ignored 1") {
		t.Fatal(errb.String())
	}
	raw, err := os.ReadFile(dst)
	if err != nil {
		t.Fatal(err)
	}
	text := string(raw)
	if !strings.HasPrefix(text, "code\n") || strings.Contains(text, "01") || strings.Contains(text, "00") {
		t.Fatalf("csv:\n%s", text)
	}
}

func TestHelp(t *testing.T) {
	var out, errb bytes.Buffer
	if code := runMode([]string{"--help"}, strings.NewReader(""), &out, &errb, false); code != 0 {
		t.Fatal(code, errb.String())
	}
	if !strings.Contains(errb.String(), "not automatically valid") {
		t.Fatal(errb.String())
	}
}

func nonEmpty(s string) []string {
	var out []string
	for _, line := range strings.Split(s, "\n") {
		if strings.TrimSpace(line) != "" {
			out = append(out, line)
		}
	}
	return out
}
