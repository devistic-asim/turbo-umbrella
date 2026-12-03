import { toCsv } from "./csv.js";

const COLUMNS = [
  "type",
  "name",
  "folder",
  "tags",
  "favorite",
  "username",
  "password",
  "url",
  "host",
  "port",
  "protocol",
  "database",
  "service",
  "token",
  "privateKey",
  "totp",
  "issuer",
  "account",
  "notes",
];

export function exportCsv(payload) {
  const folders = new Map((payload.folders || []).map((folder) => [folder.id, folder.name]));
  const rows = [COLUMNS];
  for (const item of payload.items || []) {
    if (item.deletedAt) continue;
    const fields = item.fields || {};
    const record = {
      type: item.type,
      name: item.name,
      folder: folders.get(item.folderId) || "",
      tags: (item.tags || []).join("; "),
      favorite: item.favorite ? "yes" : "no",
      username: fields.username || "",
      password: fields.password || "",
      url: fields.url || "",
      host: fields.host || "",
      port: fields.port || "",
      protocol: fields.protocol || "",
      database: fields.database || "",
      service: fields.service || "",
      token: fields.token || "",
      privateKey: fields.privateKey || "",
      totp: fields.secret || fields.totp || "",
      issuer: fields.issuer || "",
      account: fields.account || "",
      notes: item.notes || "",
    };
    rows.push(COLUMNS.map((column) => record[column]));
  }
  return toCsv(rows);
}
