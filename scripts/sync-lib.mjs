import { copyFileSync, mkdirSync } from "node:fs";

mkdirSync(new URL("../extension/lib/", import.meta.url), { recursive: true });
const files = [
  "bytes.js",
  "crypto.js",
  "vault.js",
  "totp.js",
  "passwords.js",
  "origins.js",
  "extension-settings.js",
];
for (const file of files) {
  copyFileSync(new URL(`../shared/${file}`, import.meta.url), new URL(`../extension/lib/${file}`, import.meta.url));
}
copyFileSync(new URL("../shared/formdetect.cjs", import.meta.url), new URL("../extension/lib/formdetect.js", import.meta.url));
