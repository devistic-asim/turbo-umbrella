package pattern

// Thresholds are copied in web/index.html. testdata/vectors.json locks the
// masks these numbers produce.
const (
	crockfordMinSamples = 5
	crockfordMinChars   = 40
	literalMinSamples   = 3
	structureMinSamples = 5
	rfcMinLength        = 8
	hexNoDigitMinLength = 8
	maxAtomLength       = 4096
	enumLimit           = 2_000_000
)

const (
	digits       = "0123456789"
	hexLower     = "0123456789abcdef"
	hexUpper     = "0123456789ABCDEF"
	hexMixed     = "0123456789ABCDEFabcdef"
	upper        = "ABCDEFGHIJKLMNOPQRSTUVWXYZ"
	lower        = "abcdefghijklmnopqrstuvwxyz"
	alphaMixed   = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"
	base36Upper  = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ"
	base36Lower  = "0123456789abcdefghijklmnopqrstuvwxyz"
	base62       = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"
	crockUpper   = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"
	crockLower   = "0123456789abcdefghjkmnpqrstvwxyz"
	rfcUpper     = "234567ABCDEFGHIJKLMNOPQRSTUVWXYZ"
	rfcLower     = "234567abcdefghijklmnopqrstuvwxyz"
	crockNonHexU = "GHJKMNPQRSTVWXYZ"
	crockNonHexL = "ghjkmnpqrstvwxyz"
)

type classInfo struct {
	id     string
	alpha  string
	mask   string
	symbol string
	oneEN  string
	manyEN string
	oneUR  string
	manyUR string
}

var classList = []classInfo{
	{"digit", digits, "[0-9]", "D", "digit (0-9)", "digits (0-9)", "adad (0-9)", "adad (0-9)"},
	{"hex-lower", hexLower, "[0-9a-f]", "h", "lowercase hex character (0-9, a-f)", "lowercase hex characters (0-9, a-f)", "lowercase hex harf (0-9, a-f)", "lowercase hex harf (0-9, a-f)"},
	{"hex-upper", hexUpper, "[0-9A-F]", "H", "uppercase hex character (0-9, A-F)", "uppercase hex characters (0-9, A-F)", "uppercase hex harf (0-9, A-F)", "uppercase hex harf (0-9, A-F)"},
	{"hex-mixed", hexMixed, "[0-9A-Fa-f]", "X", "mixed-case hex character (0-9, A-F, a-f)", "mixed-case hex characters (0-9, A-F, a-f)", "mixed-case hex harf (0-9, A-F, a-f)", "mixed-case hex harf (0-9, A-F, a-f)"},
	{"crockford-upper", crockUpper, "[0-9A-HJKMNP-TV-Z]", "C", "Crockford base32 character (0-9, A-Z except I, L, O, U)", "Crockford base32 characters (0-9, A-Z except I, L, O, U)", "Crockford base32 harf (0-9, A-Z, baghair I, L, O, U)", "Crockford base32 harf (0-9, A-Z, baghair I, L, O, U)"},
	{"crockford-lower", crockLower, "[0-9a-hjkmnp-tv-z]", "c", "Crockford base32 character (0-9, a-z except i, l, o, u)", "Crockford base32 characters (0-9, a-z except i, l, o, u)", "Crockford base32 harf (0-9, a-z, baghair i, l, o, u)", "Crockford base32 harf (0-9, a-z, baghair i, l, o, u)"},
	{"rfc4648-upper", rfcUpper, "[A-Z2-7]", "R", "RFC 4648 base32 character (A-Z, 2-7)", "RFC 4648 base32 characters (A-Z, 2-7)", "RFC 4648 base32 harf (A-Z, 2-7)", "RFC 4648 base32 harf (A-Z, 2-7)"},
	{"rfc4648-lower", rfcLower, "[a-z2-7]", "r", "RFC 4648 base32 character (a-z, 2-7)", "RFC 4648 base32 characters (a-z, 2-7)", "RFC 4648 base32 harf (a-z, 2-7)", "RFC 4648 base32 harf (a-z, 2-7)"},
	{"upper", upper, "[A-Z]", "L", "uppercase letter (A-Z)", "uppercase letters (A-Z)", "bara harf (A-Z)", "bare harf (A-Z)"},
	{"lower", lower, "[a-z]", "l", "lowercase letter (a-z)", "lowercase letters (a-z)", "chhota harf (a-z)", "chhote harf (a-z)"},
	{"alpha", alphaMixed, "[A-Za-z]", "M", "letter of either case (A-Z, a-z)", "letters of either case (A-Z, a-z)", "kisi bhi case ka harf (A-Z, a-z)", "kisi bhi case ke harf (A-Z, a-z)"},
	{"base36-upper", base36Upper, "[A-Z0-9]", "A", "uppercase letter or digit (A-Z, 0-9)", "uppercase letters or digits (A-Z, 0-9)", "bara harf ya digit (A-Z, 0-9)", "bare harf ya digits (A-Z, 0-9)"},
	{"base36-lower", base36Lower, "[a-z0-9]", "a", "lowercase letter or digit (a-z, 0-9)", "lowercase letters or digits (a-z, 0-9)", "chhota harf ya digit (a-z, 0-9)", "chhote harf ya digits (a-z, 0-9)"},
	{"base62", base62, "[A-Za-z0-9]", "W", "letter or digit (A-Z, a-z, 0-9)", "letters or digits (A-Z, a-z, 0-9)", "harf ya digit (A-Z, a-z, 0-9)", "harf ya digits (A-Z, a-z, 0-9)"},
}

var classByID = map[string]classInfo{}

func init() {
	for _, c := range classList {
		classByID[c.id] = c
	}
}

func classAtom(id string, min, max int) Atom {
	info := classByID[id]
	return Atom{Class: id, Alphabet: info.alpha, Min: min, Max: max}
}
