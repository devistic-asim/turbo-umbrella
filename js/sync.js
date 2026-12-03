/**
 * Optional sync with the user's own GitHub repo or Google Drive appDataFolder.
 * Tokens stay in the browser and are sent only to that provider.
 */

import { b64ToUtf8, utf8ToB64 } from "./crypto.js";

const GITHUB_API = "https://api.github.com";
const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.appdata";
const DRIVE_FILE = "devistic-bookmarks.json";
const PASS_SESSION = "devistic-bookmarks-passphrase";
const PKCE_SESSION = "devistic-bookmarks-pkce";
const STATE_SESSION = "devistic-bookmarks-oauth-state";

export { PASS_SESSION };

export class SyncError extends Error {
  constructor(message, code) {
    super(message);
    this.name = "SyncError";
    this.code = code || "";
  }
}

function assertGithub(settings) {
  const github = (settings && settings.github) || {};
  const token = String(github.token || "").trim();
  if (!token) throw new SyncError("Add a GitHub token first. Nothing was sent.");
  if (!/^[A-Za-z0-9_.-]+$/.test(github.owner || "")) {
    throw new SyncError("The GitHub username or organization looks wrong. Nothing was sent.");
  }
  if (!/^[A-Za-z0-9_.-]+$/.test(github.repo || "")) {
    throw new SyncError("The repository name looks wrong. Nothing was sent.");
  }
  const path = String(github.path || "bookmarks.json").replace(/^\/+/, "");
  if (!path || path.length > 200 || path.split("/").some((part) => !part || part === "." || part === "..")) {
    throw new SyncError("The file path looks wrong. Nothing was sent.");
  }
  if (!/^[A-Za-z0-9._~/-]+$/.test(path)) {
    throw new SyncError("The file path can only use letters, numbers, and simple symbols. Nothing was sent.");
  }
  const branch = String(github.branch || "main");
  if (!/^[A-Za-z0-9._/-]+$/.test(branch) || branch.includes("..")) {
    throw new SyncError("The branch name looks wrong. Nothing was sent.");
  }
  return { token, owner: github.owner, repo: github.repo, path, branch };
}

function githubHeaders(token) {
  return {
    Accept: "application/vnd.github+json",
    Authorization: `Bearer ${token}`,
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "devistic-bookmarks",
  };
}

function githubUrl(target) {
  const encoded = target.path.split("/").map(encodeURIComponent).join("/");
  const url = new URL(`${GITHUB_API}/repos/${encodeURIComponent(target.owner)}/${encodeURIComponent(target.repo)}/contents/${encoded}`);
  url.searchParams.set("ref", target.branch);
  return url;
}

async function readError(response, fallback) {
  const data = await response.json().catch(() => ({}));
  const message = data && (data.message || data.error_description || data.error);
  return message ? `${fallback} ${message}` : fallback;
}

export async function githubPull(settings) {
  const target = assertGithub(settings);
  const response = await fetch(githubUrl(target), { headers: githubHeaders(target.token) });
  if (response.status === 404) return { text: null, revision: null };
  if (!response.ok) {
    throw new SyncError(await readError(response, "GitHub did not return the file."), "GITHUB");
  }
  const data = await response.json();
  if (!data || typeof data.content !== "string") {
    throw new SyncError("GitHub returned an unexpected file response. Nothing was changed.", "GITHUB");
  }
  return { text: b64ToUtf8(data.content), revision: data.sha || null };
}

export async function githubPush(settings, text, revision) {
  const target = assertGithub(settings);
  if (text.length > 1_000_000) {
    throw new SyncError("The library is over 1 MB. GitHub's file API is a poor fit for it. Nothing was uploaded.", "GITHUB");
  }
  const url = githubUrl(target);
  url.searchParams.delete("ref");
  const body = {
    message: "Update bookmarks",
    content: utf8ToB64(text),
    branch: target.branch,
  };
  if (revision) body.sha = revision;
  const response = await fetch(url, {
    method: "PUT",
    headers: { ...githubHeaders(target.token), "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (response.status === 409 || response.status === 422) {
    throw new SyncError("The GitHub file changed during sync.", "REVISION");
  }
  if (!response.ok) {
    throw new SyncError(await readError(response, "GitHub did not save the file."), "GITHUB");
  }
  const data = await response.json().catch(() => ({}));
  return data && data.content ? data.content.sha : null;
}

function bytesToBase64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export function appRedirectUri() {
  const url = new URL(location.href);
  url.hash = "";
  url.search = "";
  return url.toString();
}

export async function beginGoogleAuth(settings) {
  const clientId = String(settings.drive && settings.drive.clientId || "").trim();
  if (!clientId) throw new SyncError("Add your Google OAuth client id first. Nothing was opened.");
  const verifier = bytesToBase64Url(crypto.getRandomValues(new Uint8Array(32)));
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  const challenge = bytesToBase64Url(digest);
  const state = bytesToBase64Url(crypto.getRandomValues(new Uint8Array(16)));
  sessionStorage.setItem(PKCE_SESSION, verifier);
  sessionStorage.setItem(STATE_SESSION, state);
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", appRedirectUri());
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", DRIVE_SCOPE);
  url.searchParams.set("code_challenge", challenge);
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("prompt", "consent");
  url.searchParams.set("include_granted_scopes", "false");
  url.searchParams.set("state", state);
  return url.toString();
}

export async function finishGoogleAuth(settings, code, state) {
  const expected = sessionStorage.getItem(STATE_SESSION);
  const verifier = sessionStorage.getItem(PKCE_SESSION);
  sessionStorage.removeItem(STATE_SESSION);
  sessionStorage.removeItem(PKCE_SESSION);
  if (!expected || expected !== state) {
    throw new SyncError("The Google sign-in did not match this tab. Nothing was connected.", "DRIVE");
  }
  if (!verifier) throw new SyncError("The sign-in session expired. Connect Google Drive again.", "DRIVE");
  const body = new URLSearchParams({
    client_id: String(settings.drive.clientId || "").trim(),
    code,
    code_verifier: verifier,
    grant_type: "authorization_code",
    redirect_uri: appRedirectUri(),
  });
  const secret = String(settings.drive.clientSecret || "").trim();
  if (secret) body.set("client_secret", secret);
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new SyncError(`Google did not return a token. ${data.error_description || data.error || "Check the client id and redirect URI."} Nothing was connected.`, "DRIVE");
  }
  settings.drive.accessToken = data.access_token || "";
  settings.drive.expiresAt = Date.now() + (Number(data.expires_in) || 3600) * 1000;
  if (data.refresh_token) settings.drive.refreshToken = data.refresh_token;
  if (!settings.drive.refreshToken) {
    throw new SyncError("Google did not return a refresh token. Remove the app's Drive access in your Google account and connect again. Nothing else was changed.", "DRIVE");
  }
  return settings;
}

async function refreshDriveToken(settings) {
  const drive = settings.drive;
  if (drive.accessToken && drive.expiresAt > Date.now() + 60_000) return drive.accessToken;
  if (!drive.refreshToken) throw new SyncError("Connect Google Drive first. Nothing was sent.", "DRIVE");
  const body = new URLSearchParams({
    client_id: String(drive.clientId || "").trim(),
    grant_type: "refresh_token",
    refresh_token: drive.refreshToken,
  });
  const secret = String(drive.clientSecret || "").trim();
  if (secret) body.set("client_secret", secret);
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new SyncError(`Google did not refresh the connection. ${data.error_description || data.error || "Connect again."}`, "DRIVE");
  }
  drive.accessToken = data.access_token || "";
  drive.expiresAt = Date.now() + (Number(data.expires_in) || 3600) * 1000;
  return drive.accessToken;
}

async function driveJson(url, token, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: { Authorization: `Bearer ${token}`, ...(options.headers || {}) },
  });
  const data = await response.json().catch(() => ({}));
  return { response, data };
}

async function findDriveFile(token) {
  const url = new URL("https://www.googleapis.com/drive/v3/files");
  url.searchParams.set("spaces", "appDataFolder");
  url.searchParams.set("q", `name = '${DRIVE_FILE}' and trashed = false`);
  url.searchParams.set("fields", "files(id,name,modifiedTime,etag)");
  url.searchParams.set("pageSize", "5");
  const { response, data } = await driveJson(url, token);
  if (!response.ok) {
    throw new SyncError(`Google Drive refused the file list. ${data.error && data.error.message || ""}`.trim(), "DRIVE");
  }
  const files = data.files || [];
  files.sort((a, b) => String(b.modifiedTime || "").localeCompare(String(a.modifiedTime || "")));
  return files[0] || null;
}

export async function drivePull(settings) {
  const token = await refreshDriveToken(settings);
  const file = await findDriveFile(token);
  if (!file) {
    settings.drive.fileId = "";
    return { text: null, revision: null };
  }
  settings.drive.fileId = file.id;
  const response = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}?alt=media`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok) {
    throw new SyncError("Google Drive did not return the bookmark file.", "DRIVE");
  }
  return { text: await response.text(), revision: file.etag || file.modifiedTime || file.id };
}

export async function drivePush(settings, text, revision) {
  const token = await refreshDriveToken(settings);
  const current = await findDriveFile(token);
  if (current && revision && current.etag && current.etag !== revision) {
    throw new SyncError("The Drive file changed during sync.", "REVISION");
  }
  if (!current) {
    const boundary = `devistic${crypto.randomUUID().replace(/-/g, "")}`;
    const meta = JSON.stringify({ name: DRIVE_FILE, parents: ["appDataFolder"] });
    const body = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${boundary}\r\nContent-Type: application/json\r\n\r\n${text}\r\n--${boundary}--`;
    const response = await fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": `multipart/related; boundary=${boundary}`,
      },
      body,
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new SyncError(`Google Drive did not create the file. ${data.error && data.error.message || ""}`.trim(), "DRIVE");
    }
    settings.drive.fileId = data.id || "";
    return data.etag || null;
  }
  const headers = {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  };
  if (current.etag) headers["If-Match"] = current.etag;
  const response = await fetch(`https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(current.id)}?uploadType=media`, {
    method: "PATCH",
    headers,
    body: text,
  });
  if (response.status === 412) throw new SyncError("The Drive file changed during sync.", "REVISION");
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new SyncError(`Google Drive did not save the file. ${data.error && data.error.message || ""}`.trim(), "DRIVE");
  }
  settings.drive.fileId = data.id || current.id;
  return data.etag || null;
}

export function disconnectDrive(settings) {
  settings.drive.accessToken = "";
  settings.drive.refreshToken = "";
  settings.drive.expiresAt = 0;
  settings.drive.fileId = "";
  return settings;
}
