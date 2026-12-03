import assert from "node:assert/strict";
import test from "node:test";
import { exportCsv } from "../shared/export.js";
import { importText } from "../shared/import.js";
import { emptyPayload } from "../shared/vault.js";

const bitwarden = JSON.stringify({
  encrypted: false,
  folders: [{ id: "f1", name: "Work" }],
  items: [
    {
      id: "i1",
      type: 1,
      name: "Example",
      favorite: true,
      folderId: "f1",
      notes: "hello",
      login: {
        username: "ada",
        password: "secret",
        totp: "otpauth://totp/Example:ada?secret=JBSWY3DPEHPK3PXP&issuer=Example",
        uris: [{ uri: "https://example.com/login" }],
      },
    },
    { type: 3, name: "Visa", card: { number: "4242424242424242", code: "123" } },
    { type: 2, name: "Milk", notes: "remember the milk" },
    { type: 4, name: "Me", identity: { ssn: "000-00-0000" } },
  ],
});

test("Bitwarden JSON import keeps logins and notes and drops cards", () => {
  const result = importText(bitwarden);
  assert.equal(result.items.length, 2);
  assert.equal(result.skipped, 2);
  assert.equal(result.folders[0].name, "Work");
  const login = result.items.find((item) => item.type === "login");
  assert.equal(login.fields.username, "ada");
  assert.equal(login.fields.password, "secret");
  assert.equal(login.fields.url, "https://example.com/login");
  assert.equal(login.fields.totp, "JBSWY3DPEHPK3PXP");
  assert.equal(login.folderId, result.folders[0].id);
  assert.equal(result.items.some((item) => JSON.stringify(item).includes("4242")), false);
  assert.equal(result.items.some((item) => JSON.stringify(item).includes("000-00-0000")), false);
  assert.equal(result.items.some((item) => item.notes === "remember the milk"), true);
});

test("encrypted Bitwarden export is refused without echoing it", () => {
  const secret = "ENC-BLOB-SHOULD-NOT-APPEAR-IN-THE-ERROR";
  assert.throws(() => importText(JSON.stringify({ encrypted: true, data: secret })), (error) => {
    assert.equal(error.message.includes(secret), false);
    assert.match(error.message, /unencrypted/i);
    return true;
  });
});

test("Chrome, Firefox, and KeePass CSV imports", () => {
  const chrome = importText("name,url,username,password,note\nGitHub,https://github.com/login,octocat,s3cret,\"line one, line two\"\n");
  assert.equal(chrome.format, "chrome");
  assert.equal(chrome.items[0].fields.username, "octocat");
  assert.equal(chrome.items[0].fields.password, "s3cret");
  assert.equal(chrome.items[0].notes, "line one, line two");

  const firefox = importText(
    '"url","username","password","httpRealm","formActionOrigin","guid","timeCreated","timeLastUsed","timePasswordChanged"\n"https://example.com","a@b.c","pw",,"","{guid}","1","1","1"\n'
  );
  assert.equal(firefox.format, "firefox");
  assert.equal(firefox.items[0].fields.username, "a@b.c");
  assert.equal(firefox.items[0].fields.url, "https://example.com");

  const keepass = importText(
    '"Account","Login Name","Password","Web Site","Comments"\n"Email","me@ex.com","hunter2","https://mail.example","work"\n'
  );
  assert.equal(keepass.format, "keepass");
  assert.equal(keepass.items[0].name, "Email");
  assert.equal(keepass.items[0].fields.password, "hunter2");

  const keepassxc = importText(
    '"Group","Title","Username","Password","URL","Notes"\n"Clients","Bank","u","p","https://bank.example","n"\n'
  );
  assert.equal(keepassxc.format, "keepass");
  assert.equal(keepassxc.folders[0].name, "Clients");
  assert.equal(keepassxc.items[0].folderId, keepassxc.folders[0].id);
});

test("CSV rows that contain a card column are skipped", () => {
  const result = importText("name,url,username,password,cardnumber\nOk,https://ex.test,a,b,\nCard,https://ex.test,a,b,4111111111111111\n");
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].name, "Ok");
  assert.equal(result.skipped, 1);
  assert.equal(JSON.stringify(result).includes("4111"), false);
});

test("plaintext CSV export contains item secrets and not a sync token", () => {
  const payload = emptyPayload();
  payload.sync = { token: "ghp_SHOULD_NOT_APPEAR" };
  payload.items.push({
    id: "1",
    type: "login",
    name: 'Say "hi"',
    folderId: null,
    tags: ["a", "b"],
    favorite: true,
    fields: { username: "ada", password: "secret-export" },
    notes: "line\ntwo",
    deletedAt: null,
    history: [],
  });
  payload.items.push({ id: "2", type: "note", name: "Gone", fields: {}, notes: "", deletedAt: "2024-01-01T00:00:00.000Z", history: [] });
  const csv = exportCsv(payload);
  assert.ok(csv.includes("secret-export"));
  assert.equal(csv.includes("ghp_SHOULD_NOT_APPEAR"), false);
  assert.equal(csv.includes("Gone"), false);
  assert.ok(csv.includes('Say ""hi""'));
  const round = importText(csv);
  assert.equal(round.items[0].fields.password, "secret-export");
});
