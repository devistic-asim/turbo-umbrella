/**
 * Read and write one file in a repository the user chooses.
 * The token is sent only to api.github.com, as a Bearer header.
 */

const API = "https://api.github.com";

function assertPart(value, label, pattern) {
  const text = String(value || "").trim();
  if (!pattern.test(text)) throw new Error(`Check the GitHub ${label}.`);
  return text;
}

export function contentsUrl(owner, repo, filePath, branch) {
  const safeOwner = assertPart(owner, "owner", /^[A-Za-z0-9_.-]+$/);
  const safeRepo = assertPart(repo, "repository", /^[A-Za-z0-9_.-]+$/);
  const cleanPath = String(filePath || "").split("/").filter(Boolean);
  if (!cleanPath.length || cleanPath.some((part) => part === "." || part === ".." || !/^[\w.@+-]+$/.test(part))) {
    throw new Error("Check the file path.");
  }
  let url = `${API}/repos/${encodeURIComponent(safeOwner)}/${encodeURIComponent(safeRepo)}/contents/${cleanPath.map(encodeURIComponent).join("/")}`;
  if (branch) {
    const safeBranch = assertPart(branch, "branch", /^[A-Za-z0-9._/-]+$/);
    url += `?ref=${encodeURIComponent(safeBranch)}`;
  }
  return url;
}

export function githubHeaders(token) {
  if (!token || typeof token !== "string") throw new Error("Add a GitHub token first.");
  return {
    Accept: "application/vnd.github+json",
    Authorization: `Bearer ${token}`,
    "X-GitHub-Api-Version": "2022-11-28",
    "Content-Type": "application/json",
    "User-Agent": "roz-todo",
  };
}

export function encodeContent(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  const chunk = 0x8000;
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
  }
  return btoa(binary);
}

export function decodeContent(value) {
  const binary = atob(String(value).replace(/\s/g, ""));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return new TextDecoder().decode(bytes);
}

async function fail(response) {
  if (response.status === 401 || response.status === 403) {
    throw new Error("GitHub refused that token. It needs access to the repository.");
  }
  throw new Error(`GitHub answered ${response.status}.`);
}

export async function getRepoFile({ owner, repo, path, branch, token }) {
  const response = await fetch(contentsUrl(owner, repo, path, branch), { headers: githubHeaders(token) });
  if (response.status === 404) return { notFound: true };
  if (!response.ok) await fail(response);
  const body = await response.json();
  if (!body || body.encoding !== "base64" || typeof body.content !== "string") {
    throw new Error("That path is not a file Roz can read.");
  }
  return { notFound: false, text: decodeContent(body.content), sha: body.sha };
}

export async function putRepoFile({ owner, repo, path, branch, token, content, message, sha }) {
  const payload = {
    message: message || "Update Roz tasks",
    content: encodeContent(content),
    branch: branch || "main",
  };
  if (sha) payload.sha = sha;
  const response = await fetch(contentsUrl(owner, repo, path), {
    method: "PUT",
    headers: githubHeaders(token),
    body: JSON.stringify(payload),
  });
  if (response.status === 409) throw new Error("The file changed on GitHub. Pull, then push again.");
  if (response.status === 404) throw new Error("Repository or branch was not found.");
  if (!response.ok) await fail(response);
  const body = await response.json();
  return { sha: body.content?.sha || "" };
}
