package pattern

// Check is a public checksum seen in every sample. It is not a secret signature.
type Check struct {
	ID string `json:"id"`
	EN string `json:"en"`
	UR string `json:"ur"`
}

func detectChecks(codes []string) []Check {
	if len(codes) < 3 || len(codes[0]) < 2 {
		return nil
	}
	n := len(codes[0])
	for _, c := range codes[1:] {
		if len(c) != n {
			return nil
		}
	}
	var out []Check
	if allDigits(codes) && allMatch(codes, luhnOK) {
		out = append(out, Check{
			ID: "luhn",
			EN: "Every sample passes a Luhn check on a final digit.",
			UR: "Har sample ke aakhri digit par Luhn check pass hota hai.",
		})
	}
	if allDigits(codes) && allMatch(codes, sum10OK) {
		out = append(out, Check{
			ID: "sum-mod-10",
			EN: "Every sample's last digit equals the sum of the earlier digits modulo 10.",
			UR: "Har sample ka aakhri digit pehle digits ke sum ka mod 10 hai.",
		})
	}
	if allBase36(codes) && allMatch(codes, sum36OK) {
		out = append(out, Check{
			ID: "sum-mod-36",
			EN: "Every sample's last character equals the sum of the earlier base36 values modulo 36.",
			UR: "Har sample ka aakhri harf pehle base36 values ke sum ka mod 36 hai.",
		})
	}
	return out
}

func allMatch(codes []string, fn func(string) bool) bool {
	for _, c := range codes {
		if !fn(c) {
			return false
		}
	}
	return true
}

func allDigits(codes []string) bool {
	for _, c := range codes {
		for i := 0; i < len(c); i++ {
			if c[i] < '0' || c[i] > '9' {
				return false
			}
		}
	}
	return true
}

func allBase36(codes []string) bool {
	for _, c := range codes {
		for i := 0; i < len(c); i++ {
			if b36(c[i]) < 0 {
				return false
			}
		}
	}
	return true
}

func luhnOK(s string) bool {
	sum := 0
	alt := false
	for i := len(s) - 1; i >= 0; i-- {
		d := int(s[i] - '0')
		if d < 0 || d > 9 {
			return false
		}
		if alt {
			d *= 2
			if d > 9 {
				d -= 9
			}
		}
		sum += d
		alt = !alt
	}
	return sum%10 == 0
}

func sum10OK(s string) bool {
	if len(s) < 2 || s[len(s)-1] < '0' || s[len(s)-1] > '9' {
		return false
	}
	return sum10Digit(s[:len(s)-1]) == s[len(s)-1]
}

func sum36OK(s string) bool {
	if len(s) < 2 {
		return false
	}
	return sum36Char(s[:len(s)-1]) == up(s[len(s)-1])
}

func up(c byte) byte {
	if c >= 'a' && c <= 'z' {
		return c - ('a' - 'A')
	}
	return c
}

// ApplyCheck replaces the last character using a public checksum.
func ApplyCheck(s, id string) (string, error) {
	if len(s) < 2 {
		return "", errCode("no-checksum")
	}
	body := s[:len(s)-1]
	var last byte
	switch id {
	case "luhn":
		if !allDigits([]string{body}) {
			return "", errCode("no-checksum")
		}
		last = luhnDigit(body)
	case "sum-mod-10":
		if !allDigits([]string{body}) {
			return "", errCode("no-checksum")
		}
		last = sum10Digit(body)
	case "sum-mod-36":
		if !allBase36([]string{body}) {
			return "", errCode("no-checksum")
		}
		last = sum36Char(body)
	default:
		return "", errCode("bad-check")
	}
	return body + string(last), nil
}

func luhnDigit(body string) byte {
	sum := 0
	alt := true
	for i := len(body) - 1; i >= 0; i-- {
		d := int(body[i] - '0')
		if alt {
			d *= 2
			if d > 9 {
				d -= 9
			}
		}
		sum += d
		alt = !alt
	}
	check := (10 - (sum % 10)) % 10
	return byte('0' + check)
}

func sum10Digit(body string) byte {
	sum := 0
	for i := 0; i < len(body); i++ {
		sum += int(body[i] - '0')
	}
	return byte('0' + (sum % 10))
}

func sum36Char(body string) byte {
	sum := 0
	for i := 0; i < len(body); i++ {
		sum += b36(body[i])
	}
	v := sum % 36
	if v < 10 {
		return byte('0' + v)
	}
	return byte('A' + v - 10)
}

func b36(c byte) int {
	switch {
	case c >= '0' && c <= '9':
		return int(c - '0')
	case c >= 'A' && c <= 'Z':
		return int(c-'A') + 10
	case c >= 'a' && c <= 'z':
		return int(c-'a') + 10
	default:
		return -1
	}
}
