package main

import (
	"bufio"
	"errors"
	"flag"
	"fmt"
	"io"
	"os"
	"strconv"
	"strings"

	"github.com/devistic-asim/turbo-umbrella/pattern"
)

func main() {
	os.Exit(run(os.Args[1:], os.Stdin, os.Stdout, os.Stderr))
}

func run(args []string, stdin io.Reader, stdout, stderr io.Writer) int {
	return runMode(args, stdin, stdout, stderr, isTerminal(stdin))
}

func runMode(args []string, stdin io.Reader, stdout, stderr io.Writer, interactive bool) int {
	lang := scanLang(args)
	texts := catalog(lang)
	fs := flag.NewFlagSet("pattern-gen", flag.ContinueOnError)
	fs.SetOutput(stderr)
	var samples multi
	var (
		part        string
		count       int
		exclude     string
		outPath     string
		samplesFile string
		maskFlag    string
		checkMode   string
		checkAlg    string
		langFlag    string
		csvOut      bool
		bare        bool
		quiet       bool
	)
	fs.Var(&samples, "sample", "sample string or URL; repeat for more")
	fs.StringVar(&part, "part", "", "the piece that changes")
	fs.IntVar(&count, "count", -1, "how many new codes")
	fs.IntVar(&count, "n", -1, "how many new codes")
	fs.StringVar(&exclude, "exclude", "", "file of already-issued codes")
	fs.StringVar(&outPath, "out", "", "write codes to this file")
	fs.StringVar(&samplesFile, "samples", "", "file of extra samples, one per line")
	fs.StringVar(&maskFlag, "mask", "", "mask to use instead of the inferred one")
	fs.StringVar(&checkMode, "check", "format", "format or apply")
	fs.StringVar(&checkAlg, "check-alg", "", "luhn, sum-mod-10, or sum-mod-36")
	fs.StringVar(&langFlag, "lang", lang, "en or ur")
	fs.BoolVar(&csvOut, "csv", false, "write CSV")
	fs.BoolVar(&bare, "bare", false, "print the code only")
	fs.BoolVar(&quiet, "quiet", false, "hide the pattern report")
	fs.Usage = func() { fmt.Fprint(stderr, texts.usage) }
	if err := fs.Parse(args); err != nil {
		if errors.Is(err, flag.ErrHelp) {
			return 0
		}
		return 1
	}
	lang = normLang(langFlag)
	if lang == "" {
		fmt.Fprintln(stderr, "language must be en or ur")
		return 1
	}
	texts = catalog(lang)
	fs.Usage = func() { fmt.Fprint(stderr, texts.usage) }

	if samplesFile != "" {
		lines, err := readLines(samplesFile)
		if err != nil {
			fmt.Fprintf(stderr, "%s: %s\n", texts.errSamples, samplesFile)
			return 1
		}
		samples = append(samples, lines...)
	}

	in := bufio.NewReader(stdin)
	prompted := false
	if len(samples) == 0 {
		if !interactive {
			fmt.Fprint(stderr, texts.usage)
			return 1
		}
		fmt.Fprintln(stdout, texts.promptSample)
		line, err := readLine(in)
		if err != nil || strings.TrimSpace(line) == "" {
			fmt.Fprintln(stderr, texts.errSample)
			return 1
		}
		samples = append(samples, line)
		prompted = true
	}

	res, err := pattern.Infer(samples, part)
	if err != nil {
		fmt.Fprintln(stderr, explain(err, texts))
		return exitCode(err)
	}
	ask := interactive && count < 0
	reportW := io.Writer(stderr)
	if ask || prompted {
		reportW = stdout
	}
	if quiet {
		reportW = io.Discard
	}
	printReport(reportW, res, texts, checkMode)

	if ask {
		fmt.Fprintf(stdout, texts.promptPart, res.Part)
		line, err := readLine(in)
		if err != nil {
			fmt.Fprintln(stderr, explain(err, texts))
			return 1
		}
		line = strings.TrimSpace(line)
		if line != "" && line != res.Part {
			res, err = pattern.Infer(samples, line)
			if err != nil {
				fmt.Fprintln(stderr, explain(err, texts))
				return exitCode(err)
			}
			printReport(reportW, res, texts, checkMode)
		}
		defMask := res.Mask
		if maskFlag != "" {
			defMask = maskFlag
		}
		fmt.Fprintf(stdout, texts.promptMask, defMask)
		line, err = readLine(in)
		if err != nil {
			fmt.Fprintln(stderr, texts.errMask)
			return 1
		}
		line = strings.TrimSpace(line)
		if line != "" {
			maskFlag = line
		} else if maskFlag == "" {
			maskFlag = ""
		}
		if count < 0 {
			fmt.Fprintln(stdout, texts.promptCount)
			line, err = readLine(in)
			if err != nil {
				fmt.Fprintln(stderr, texts.errCount)
				return 1
			}
			n, convErr := strconv.Atoi(strings.TrimSpace(line))
			if convErr != nil || n <= 0 {
				fmt.Fprintln(stderr, texts.errCount)
				return 1
			}
			count = n
		}
	} else if count < 0 {
		fmt.Fprint(stderr, texts.usage)
		return 1
	}

	if maskFlag != "" {
		atoms, err := pattern.Parse(maskFlag)
		if err != nil {
			fmt.Fprintln(stderr, explain(err, texts))
			return 1
		}
		res.Atoms = atoms
		res.Mask = pattern.Format(atoms)
		res.Symbol = pattern.Symbol(atoms)
		res.PlainEN = pattern.Plain(atoms, "en")
		res.PlainUR = pattern.Plain(atoms, "ur")
		if ask {
			printReport(reportW, res, texts, checkMode)
		} else if !quiet {
			fmt.Fprintf(reportW, "%s %s\n", texts.usingMask, res.Mask)
		}
	}

	var excludeLines []string
	if exclude != "" {
		excludeLines, err = readLines(exclude)
		if err != nil {
			fmt.Fprintf(stderr, "%s: %s\n", texts.errExclude, exclude)
			return 1
		}
	}

	var dst io.Writer = stdout
	var file *os.File
	if outPath != "" {
		file, err = os.Create(outPath)
		if err != nil {
			fmt.Fprintf(stderr, "%s: %s\n", texts.errOut, outPath)
			return 1
		}
		defer file.Close()
		dst = file
	}
	var progress io.Writer
	if !quiet && count >= 100000 {
		progress = stderr
	}
	outcome, err := pattern.Generate(res, pattern.Request{
		Count:        count,
		ExcludeLines: excludeLines,
		ExtraCodes:   res.Codes,
		Bare:         bare,
		CSV:          csvOut,
		CheckMode:    checkMode,
		CheckID:      checkAlg,
		Progress:     progress,
	}, dst)
	if err != nil {
		fmt.Fprintln(stderr, explain(err, texts))
		return exitCode(err)
	}
	if outcome.Ignored > 0 && !quiet {
		fmt.Fprintf(stderr, texts.ignored, outcome.Ignored)
		fmt.Fprintln(stderr)
	}
	if outPath != "" && !quiet {
		fmt.Fprintf(stdout, texts.wrote, outcome.Written, outPath)
		fmt.Fprintln(stdout)
		return 0
	}
	if interactive && outPath == "" {
		// Codes were written to stdout after the report. Add a blank marker
		// only when the report and codes share stdout and the user is watching.
		// The codes are already the payload, so nothing else is printed.
		return 0
	}
	return 0
}

func printReport(w io.Writer, res *pattern.Result, t texts, checkMode string) {
	plain := res.PlainEN
	if t.lang == "ur" {
		plain = res.PlainUR
	}
	fmt.Fprintf(w, "%s %s\n", t.labelPlain, plain)
	fmt.Fprintf(w, "%s %s\n", t.labelMask, res.Mask)
	fmt.Fprintf(w, "%s %s\n", t.labelSymbol, res.Symbol)
	fmt.Fprintf(w, "%s %s\n", t.labelReading, res.Reading)
	if len(res.Notes) > 0 {
		fmt.Fprintln(w, t.labelNotes)
		for _, n := range res.Notes {
			text := n.EN
			if t.lang == "ur" {
				text = n.UR
			}
			fmt.Fprintf(w, "- %s\n", text)
		}
	}
	if len(res.Checks) > 0 {
		fmt.Fprintln(w, t.labelChecks)
		for _, c := range res.Checks {
			text := c.EN
			if t.lang == "ur" {
				text = c.UR
			}
			fmt.Fprintf(w, "- %s\n", text)
		}
		if checkMode == "apply" {
			id := cJoin(res.Checks)
			fmt.Fprintf(w, t.checkApply, id)
			fmt.Fprintln(w)
		} else {
			fmt.Fprintln(w, t.checkFormat)
		}
	} else {
		fmt.Fprintln(w, t.checkNone)
	}
	if res.Prefix != "" || res.Suffix != "" {
		fmt.Fprintf(w, "%s %s{code}%s\n", t.labelTemplate, res.Prefix, res.Suffix)
	}
	fmt.Fprintln(w, t.samplesKept)
}

func cJoin(checks []pattern.Check) string {
	ids := make([]string, len(checks))
	for i, c := range checks {
		ids[i] = c.ID
	}
	return strings.Join(ids, ", ")
}

func explain(err error, t texts) string {
	var space *pattern.SpaceError
	if errors.As(err, &space) {
		return fmt.Sprintf(t.errSpace, space.Count, space.Mask, space.Space.String(), space.Used, space.Remain.String())
	}
	var pe *pattern.Error
	if errors.As(err, &pe) {
		switch pe.Code {
		case "empty-input":
			return t.errSample
		case "part-not-found":
			return t.errPart
		case "part-ambiguous":
			return fmt.Sprintf(t.errAmbiguous, arg(pe, 0))
		case "sample-shape":
			return fmt.Sprintf(t.errShape, arg(pe, 0))
		case "non-ascii":
			return t.errASCII
		case "bad-mask":
			return fmt.Sprintf(t.errMask, arg(pe, 0))
		case "bad-count":
			return t.errCount
		case "bad-check":
			return t.errCheck
		case "no-checksum":
			return t.errNoCheck
		case "many-checksums":
			return t.errManyChecks
		case "too-dense":
			return t.errDense
		default:
			return pe.Error()
		}
	}
	if err == nil {
		return ""
	}
	return err.Error()
}

func arg(e *pattern.Error, i int) string {
	if i >= len(e.Args) {
		return ""
	}
	return e.Args[i]
}

func exitCode(err error) int {
	var space *pattern.SpaceError
	if errors.As(err, &space) {
		return 2
	}
	return 1
}

func scanLang(args []string) string {
	lang := "en"
	for i := 0; i < len(args); i++ {
		if args[i] == "--lang" && i+1 < len(args) {
			lang = args[i+1]
		} else if strings.HasPrefix(args[i], "--lang=") {
			lang = strings.TrimPrefix(args[i], "--lang=")
		}
	}
	if normLang(lang) == "" {
		return "en"
	}
	return normLang(lang)
}

func normLang(s string) string {
	switch strings.ToLower(strings.TrimSpace(s)) {
	case "en", "english":
		return "en"
	case "ur", "urdu", "roman-urdu", "romanurdu", "roman_urdu":
		return "ur"
	default:
		return ""
	}
}

func isTerminal(r io.Reader) bool {
	f, ok := r.(*os.File)
	if !ok {
		return false
	}
	st, err := f.Stat()
	if err != nil {
		return false
	}
	return st.Mode()&os.ModeCharDevice != 0
}

func readLine(in *bufio.Reader) (string, error) {
	s, err := in.ReadString('\n')
	if err != nil && len(s) == 0 {
		return "", err
	}
	return strings.TrimSpace(s), nil
}

func readLines(path string) ([]string, error) {
	b, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	s := strings.TrimPrefix(string(b), "\uFEFF")
	sc := bufio.NewScanner(strings.NewReader(s))
	sc.Buffer(make([]byte, 64*1024), 1024*1024)
	var lines []string
	for sc.Scan() {
		lines = append(lines, sc.Text())
	}
	return lines, sc.Err()
}

type multi []string

func (m *multi) String() string { return strings.Join(*m, ",") }
func (m *multi) Set(v string) error {
	*m = append(*m, v)
	return nil
}

type texts struct {
	lang          string
	usage         string
	promptSample  string
	promptPart    string
	promptMask    string
	promptCount   string
	labelPlain    string
	labelMask     string
	labelSymbol   string
	labelReading  string
	labelNotes    string
	labelChecks   string
	labelTemplate string
	checkNone     string
	checkFormat   string
	checkApply    string
	samplesKept   string
	usingMask     string
	ignored       string
	wrote         string
	errSample     string
	errPart       string
	errAmbiguous  string
	errShape      string
	errASCII      string
	errMask       string
	errCount      string
	errCheck      string
	errNoCheck    string
	errManyChecks string
	errDense      string
	errSpace      string
	errExclude    string
	errSamples    string
	errOut        string
}

func catalog(lang string) texts {
	if lang == "ur" {
		return texts{
			lang: lang,
			usage: `pattern-gen maujooda codes jaisa FORMAT banata hai. Codes random hain.
Yeh khud-ba-khud valid nahi. Aapka server aur database hi asal record hai:
jo code issue karein woh save karein, aur redemption par wahi check karein.
Yeh tool network call nahi karta, aur secret signature ya HMAC nahi banata.

Istemaal:
  pattern-gen --sample TEXT [--part CODE] --count N
  pattern-gen

Options:
  --sample TEXT      Sample string ya URL. Mazeed samples ke liye dobara dein.
  --samples FILE     Extra samples, har line par aik.
  --part CODE        Woh hissa jo badlega. Khali chorain to tool khud chunega.
  --count N          Kitne naye codes. --n bhi chalta hai.
  --mask TEXT        Infer kiya hua mask ki jagah yeh mask.
  --exclude FILE     Pehle se jaari codes, har line par aik.
  --out FILE         Codes file mein likhein.
  --csv              CSV. Columns: code, ya code,full jab URL template ho.
  --bare             Sirf code, surrounding URL nahi.
  --lang en|ur       English ya Roman Urdu.
  --check format|apply
                     format (default) sirf shakal rakhta hai.
                     apply public checksum bharta hai (Luhn, digit sum, base36 sum).
  --check-alg ID     luhn, sum-mod-10, ya sum-mod-36.
  --quiet            Sirf codes. Pattern report chup.

Exit:
  0  codes likh diye
  1  request parhi nahi ja saki
  2  miqdar pattern ke mumkin codes se bari hai
`,
			promptSample:  "Sample string ya URL:",
			promptPart:    "Kaun sa hissa badalna hai (Enter se yeh rehne dein: %s): ",
			promptMask:    "Mask (Enter se yeh rehne dein: %s): ",
			promptCount:   "Kitne naye codes chahiye?",
			labelPlain:    "Alfaaz:",
			labelMask:     "Mask:",
			labelSymbol:   "Nishaan:",
			labelReading:  "Padhai:",
			labelNotes:    "Notes:",
			labelChecks:   "Checks:",
			labelTemplate: "Template:",
			checkNone:     "Koi sada checksum nahi mila (Luhn, digit sum, ya base36 sum). Secret signature ya HMAC ka andaza nahi lagaya jata.",
			checkFormat:   "Checksum mila hai. Yeh run sirf format rakhega, check character hisaab nahi karega. Valid code ka faisla aapka server karega.",
			checkApply:    "Yeh run public checksum (%s) hisaab karega. Phir bhi yeh aapke draw mein khud-ba-khud valid nahi.",
			samplesKept:   "Jo samples aap ne diye hain, nayi list mein nahi aayenge.",
			usingMask:     "Istemal mask:",
			ignored:       "%d exclude lines pattern se nahi milin, unhein chor diya gaya.",
			wrote:         "%d codes %s mein likh diye gaye",
			errSample:     "kam az kam aik sample string ya URL dein",
			errPart:       "badalne wala hissa sample mein nahi mila; --part mein wahi code likhein",
			errAmbiguous:  "yeh hissa sample mein %s dafa hai; lamba hissa chunein",
			errShape:      "sample %s ka surrounding text ya separator layout pehle sample jaisa nahi",
			errASCII:      "sirf ASCII codes chalenge",
			errMask:       "mask parha nahi ja saka (%s)",
			errCount:      "miqdar sifar se bari mukammal adad honi chahiye",
			errCheck:      "check ki setting ghalat hai; format ya apply likhein",
			errNoCheck:    "koi public checksum nahi mila, is liye --check=apply istemal nahi ho sakta",
			errManyChecks: "ek se zyada checksum match hote hain; --check-alg dein: luhn, sum-mod-10, ya sum-mod-36",
			errDense:      "yeh tadad bohot bare pattern ke aadhe se zyada hai; kam codes mangein",
			errSpace:      "itne codes nahi ban sakte: darkhwast %d hai; pattern %s ke %s mumkin codes hain; %d pehle se maujood hain; %s baqi hain",
			errExclude:    "exclude file nahi khul saki",
			errSamples:    "samples file nahi khul saki",
			errOut:        "output file nahi ban saki",
		}
	}
	return texts{
		lang: "en",
		usage: `pattern-gen issues new lucky-draw codes in the same FORMAT as samples you already have.

The codes are random. They are not automatically valid. Your own server and database
are the source of truth: store every code you issue, and check it again when someone
redeems it. This tool never calls the network, and it does not try to copy a secret
signature or HMAC.

Usage:
  pattern-gen --sample TEXT [--sample TEXT] [--part CODE] --count N [options]
  pattern-gen

With no --count on a terminal, it asks for a sample, shows the pattern, asks which
part varies, then asks how many codes.

Options:
  --sample TEXT     Sample string or URL. Repeat the flag for more samples.
  --samples FILE    More samples, one per line.
  --part CODE       The piece that changes. If omitted, a code-like piece is chosen.
  --count N         How many new codes. --n is the same option.
  --mask TEXT       Use this mask instead of the inferred one.
  --exclude FILE    Already-issued codes, one per line. Matching lines are skipped.
  --out FILE        Write codes to a file instead of the terminal.
  --csv             CSV. Columns: code, or code,full when a URL template is kept.
  --bare            Print only the new code, not the surrounding URL text.
  --lang en|ur      English (default) or Roman Urdu.
  --check format|apply
                    format (default) keeps the shape only.
                    apply fills a detected public checksum (Luhn, digit sum, or base36 sum).
  --check-alg ID    luhn, sum-mod-10, or sum-mod-36, when more than one matches.
  --quiet           Print codes only. The pattern report is hidden.

Exit status:
  0  codes were written
  1  the request could not be read or completed
  2  the quantity is larger than the pattern allows
`,
		promptSample:  "Sample string or URL:",
		promptPart:    "Part to vary (press Enter to keep %s): ",
		promptMask:    "Mask (press Enter to keep %s): ",
		promptCount:   "How many new codes?",
		labelPlain:    "Plain:",
		labelMask:     "Mask:",
		labelSymbol:   "Symbol:",
		labelReading:  "Reading:",
		labelNotes:    "Notes:",
		labelChecks:   "Checks:",
		labelTemplate: "Template:",
		checkNone:     "No simple checksum detected (Luhn, digit sum, or base36 sum). Secret signatures and HMACs are not guessed.",
		checkFormat:   "A checksum was detected. This run keeps the format only and does not calculate it. Your server decides which codes are valid.",
		checkApply:    "This run will calculate the public checksum (%s). That still does not make the code valid in your draw.",
		samplesKept:   "Samples you typed are kept out of the new list.",
		usingMask:     "Using mask:",
		ignored:       "Ignored %d exclude lines that do not match the pattern.",
		wrote:         "wrote %d codes to %s",
		errSample:     "give at least one sample string or URL",
		errPart:       "the part to vary was not found in the sample; pass --part with the exact code",
		errAmbiguous:  "the part appears %s times in the sample; choose a longer piece",
		errShape:      "sample %s does not share the same surrounding text or separator layout",
		errASCII:      "only ASCII codes are supported",
		errMask:       "cannot read the mask (%s)",
		errCount:      "quantity must be a whole number greater than zero",
		errCheck:      "unknown check setting; use format or apply",
		errNoCheck:    "no public checksum was detected, so --check=apply cannot fill one in",
		errManyChecks: "more than one checksum matches; pass --check-alg luhn, sum-mod-10, or sum-mod-36",
		errDense:      "that quantity is more than half of a very large pattern, so it is not listed in full; ask for fewer codes",
		errSpace:      "cannot generate %d codes: pattern %s has %s possible values; %d already issued or sampled; %s remain",
		errExclude:    "could not read the exclude file",
		errSamples:    "could not read the samples file",
		errOut:        "could not create the output file",
	}
}
