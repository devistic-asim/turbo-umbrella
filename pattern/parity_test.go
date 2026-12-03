package pattern

import (
	"encoding/json"
	"os"
	"os/exec"
	"testing"
)

func TestVectorFile(t *testing.T) {
	raw, err := os.ReadFile("../testdata/vectors.json")
	if err != nil {
		t.Fatal(err)
	}
	var file struct {
		Cases []struct {
			Name    string   `json:"name"`
			Samples []string `json:"samples"`
			Part    string   `json:"part"`
			Mask    string   `json:"mask"`
			Symbol  string   `json:"symbol"`
			PlainEN string   `json:"plainEN"`
			PlainUR string   `json:"plainUR"`
			Reading string   `json:"reading"`
			Prefix  string   `json:"prefix"`
			Suffix  string   `json:"suffix"`
			Notes   []Note   `json:"notes"`
			Checks  []Check  `json:"checks"`
			Error   string   `json:"error"`
		} `json:"cases"`
	}
	if err := json.Unmarshal(raw, &file); err != nil {
		t.Fatal(err)
	}
	if len(file.Cases) < 20 {
		t.Fatalf("expected a broad vector set, got %d", len(file.Cases))
	}
	for _, c := range file.Cases {
		got, err := Infer(c.Samples, c.Part)
		if c.Error != "" {
			pe, ok := err.(*Error)
			if !ok || pe.Code != c.Error {
				t.Fatalf("%s: error %v want %s", c.Name, err, c.Error)
			}
			continue
		}
		if err != nil {
			t.Fatalf("%s: %v", c.Name, err)
		}
		if got.Mask != c.Mask || got.Symbol != c.Symbol || got.PlainEN != c.PlainEN || got.PlainUR != c.PlainUR || got.Reading != c.Reading || got.Prefix != c.Prefix || got.Suffix != c.Suffix {
			t.Fatalf("%s mismatch\n got mask %s\n want %s", c.Name, got.Mask, c.Mask)
		}
		if noteIDs(got.Notes) != noteIDs(c.Notes) || checkIDs(got.Checks) != checkIDs(c.Checks) {
			t.Fatalf("%s notes/checks changed", c.Name)
		}
	}
}

func TestJSParity(t *testing.T) {
	cmd := exec.Command("node", "web/parity.test.mjs")
	cmd.Dir = ".."
	out, err := cmd.CombinedOutput()
	t.Log(string(out))
	if err != nil {
		t.Fatalf("js parity: %v\n%s", err, out)
	}
}
