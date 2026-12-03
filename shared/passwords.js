const AMBIGUOUS = /[0OIl1]/g;

const COMMON = new Set(
  `123456,password,123456789,12345678,12345,111111,1234567,sunshine,qwerty,iloveyou,princess,admin,welcome,666666,abc123,football,123123,monkey,654321,!@#$%^&*,charlie,aa123456,donald,password1,qwerty123,letmein,zxcvbnm,1234567890,master,hello,freedom,whatever,qazwsx,trustno1,123qwe,1q2w3e4r,555555,lovely,654321,michael,login,starwars,passw0rd,shadow,ashley,bailey,access,flower,dragon,mustang,baseball,superman,696969,batman,hunter,soccer,pass,killer,hockey,george,andrew,charlie1,thomas,samsung,joshua,maggie,pepper,jessica,131313,matrix,secret,summer,winter,ginger,cookie,pepper1,test,guest,root,changeme,default,admin123,password123,qwertyuiop,azerty,000000,121212,1qaz2wsx,zaq12wsx,abc123456,password2`.split(
    ","
  )
);

function randIndex(size) {
  if (size <= 1) return 0;
  const max = Math.floor(0x100000000 / size) * size;
  const buf = new Uint32Array(1);
  let value = 0;
  do {
    crypto.getRandomValues(buf);
    value = buf[0];
  } while (value >= max);
  return value % size;
}

export function generatePassword(options = {}) {
  const length = Math.min(128, Math.max(8, Number(options.length) || 20));
  const avoidAmbiguous = options.avoidAmbiguous !== false;
  let lower = "abcdefghijklmnopqrstuvwxyz";
  let upper = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  let digits = "0123456789";
  let symbols = "!@#$%^&*()-_=+[]:;?,.";
  if (avoidAmbiguous) {
    lower = lower.replace(AMBIGUOUS, "");
    upper = upper.replace(AMBIGUOUS, "");
    digits = digits.replace(AMBIGUOUS, "");
  }
  const sets = [];
  if (options.lower !== false) sets.push(lower);
  if (options.upper !== false) sets.push(upper);
  if (options.digits !== false) sets.push(digits);
  if (options.symbols) sets.push(symbols);
  if (!sets.length) sets.push(lower);
  const all = sets.join("");
  const chars = sets.map((set) => set[randIndex(set.length)]);
  while (chars.length < length) chars.push(all[randIndex(all.length)]);
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = randIndex(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

export function passwordStrength(password) {
  const value = String(password || "");
  if (!value) return { score: 0, label: "Empty", bits: 0 };
  if (COMMON.has(value.toLowerCase())) return { score: 0, label: "Common password", bits: 0 };
  if (value.length < 8) return { score: 0, label: "Too short", bits: Math.round(value.length * 2) };
  let pool = 0;
  if (/[a-z]/.test(value)) pool += 26;
  if (/[A-Z]/.test(value)) pool += 26;
  if (/[0-9]/.test(value)) pool += 10;
  if (/[^A-Za-z0-9]/.test(value)) pool += 22;
  let bits = value.length * Math.log2(pool || 1);
  if (/(.)\1{2,}/.test(value)) bits -= 12;
  if (/^(abc|123|qwer|password)/i.test(value)) bits -= 18;
  if (new Set(value).size < 5) bits -= 10;
  bits = Math.max(0, bits);
  const score = bits < 28 ? 1 : bits < 50 ? 2 : bits < 75 ? 3 : 4;
  const label = ["Weak", "Weak", "Fair", "Good", "Strong"][score];
  return { score, label, bits: Math.round(bits) };
}

export function isCommonPassword(password) {
  return COMMON.has(String(password || "").toLowerCase());
}
