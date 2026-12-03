import { VAULT_FILENAME } from "./crypto.js";
import { b64ToBytes, bytesToB64, bytesToB64Url, bytesToUtf8, randomBytes, utf8ToBytes } from "./bytes.js";

export function parseGithubRepo(input) {
  const text = String(input || "").trim().replace(/\.git$/, "");
  const fromUrl = text.match(/github\.com[:/]([^/\s]+)\/([^/\s#]+)$/i);
  const fromPair = text.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/);
  const hit = fromUrl || fromPair;
  if (!hit) {
    const error = new Error("repo-format");
    error.code = "repo-format";
    throw error;
  }
  return { owner: hit[1], repo: hit[2] };
}

async function github(path, token, fetchImpl, options = {}) {
  return fetchImpl(`https://api.github.com${path}`, {
    ...options,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "devistic-vault",
      ...(options.headers || {}),
    },
  });
}

export async function githubReadVault({ token, repo, branch = "main", fetchImpl = fetch }) {
  const { owner, repo: name } = parseGithubRepo(repo);
  const response = await github(
    `/repos/${owner}/${name}/contents/${VAULT_FILENAME}?ref=${encodeURIComponent(branch)}`,
    token,
    fetchImpl
  );
  if (response.status === 404) return { exists: false, sha: null, text: null };
  if (!response.ok) throw new Error(`GitHub read failed (${response.status}).`);
  const data = await response.json();
  let text = "";
  if (data.content) text = bytesToUtf8(b64ToBytes(String(data.content).replace(/\s+/g, "")));
  else if (data.download_url) {
    const raw = await fetchImpl(data.download_url, {
      headers: { Authorization: `Bearer ${token}`, "User-Agent": "devistic-vault" },
    });
    if (!raw.ok) throw new Error(`GitHub download failed (${raw.status}).`);
    text = await raw.text();
  } else throw new Error("GitHub did not return the vault file.");
  return { exists: true, sha: data.sha, text };
}

export async function githubWriteVault({ token, repo, branch = "main", sha = null, text, fetchImpl = fetch }) {
  const { owner, repo: name } = parseGithubRepo(repo);
  const body = {
    message: "Update encrypted vault",
    content: bytesToB64(utf8ToBytes(text)),
    branch,
  };
  if (sha) body.sha = sha;
  const response = await github(`/repos/${owner}/${name}/contents/${VAULT_FILENAME}`, token, fetchImpl, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (response.status === 409 || response.status === 422) {
    const error = new Error("github-conflict");
    error.code = "github-conflict";
    throw error;
  }
  if (!response.ok) throw new Error(`GitHub write failed (${response.status}).`);
  const data = await response.json();
  return { sha: data.content?.sha || null };
}

export function randomVerifier() {
  return bytesToB64Url(randomBytes(32));
}

export async function codeChallenge(verifier) {
  const digest = await crypto.subtle.digest("SHA-256", utf8ToBytes(verifier));
  return bytesToB64Url(new Uint8Array(digest));
}

export function googleAuthUrl({ clientId, redirectUri, state, challenge }) {
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "https://www.googleapis.com/auth/drive.appdata");
  url.searchParams.set("code_challenge", challenge);
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("state", state);
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("prompt", "consent");
  return url.toString();
}

export async function postForm(url, fields, fetchImpl = fetch) {
  const response = await fetchImpl(url, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams(fields),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.error) {
    throw new Error(data.error_description || data.error || `Token request failed (${response.status}).`);
  }
  return data;
}

export async function gdriveFind({ accessToken, fetchImpl = fetch, name = VAULT_FILENAME }) {
  const query = encodeURIComponent(`name='${name.replace(/'/g, "")}' and trashed=false`);
  const response = await fetchImpl(
    `https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&fields=files(id,name,modifiedTime)&q=${query}`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!response.ok) throw new Error(`Drive list failed (${response.status}).`);
  const data = await response.json();
  const files = [...(data.files || [])].sort((a, b) => String(b.modifiedTime).localeCompare(String(a.modifiedTime)));
  return { file: files[0] || null, extra: Math.max(0, files.length - 1) };
}

export async function gdriveRead({ accessToken, fileId, fetchImpl = fetch }) {
  const response = await fetchImpl(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!response.ok) throw new Error(`Drive read failed (${response.status}).`);
  return response.text();
}

export async function gdriveWrite({ accessToken, fileId, text, fetchImpl = fetch, name = VAULT_FILENAME }) {
  if (!fileId) {
    const boundary = `devistic${[...randomBytes(9)].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
    const meta = JSON.stringify({ name, parents: ["appDataFolder"] });
    const body = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${boundary}\r\nContent-Type: application/json\r\n\r\n${text}\r\n--${boundary}--`;
    const response = await fetchImpl("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": `multipart/related; boundary=${boundary}`,
      },
      body,
    });
    if (!response.ok) throw new Error(`Drive create failed (${response.status}).`);
    return response.json();
  }
  const response = await fetchImpl(
    `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(fileId)}?uploadType=media`,
    {
      method: "PATCH",
      headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
      body: text,
    }
  );
  if (!response.ok) throw new Error(`Drive update failed (${response.status}).`);
  return response.json();
}
