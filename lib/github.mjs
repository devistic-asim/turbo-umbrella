/** Pure GitHub Contents API helpers. The browser performs the fetch. The token is never put in a URL. */

export const MAX_GITHUB_BYTES = 900_000;

export function assertRepoPath({ owner, repo, path, branch }) {
  const cleanOwner = String(owner || '').trim();
  const cleanRepo = String(repo || '').trim();
  const cleanBranch = String(branch || 'main').trim() || 'main';
  const cleanPath = String(path || 'contacts/backup.json').trim().replace(/^\/+/, '');
  if (!/^[A-Za-z0-9_.-]+$/.test(cleanOwner)) throw new Error('Enter a GitHub username or organization.');
  if (!/^[A-Za-z0-9_.-]+$/.test(cleanRepo)) throw new Error('Enter a repository name.');
  if (!cleanPath || cleanPath.split('/').some((part) => !part || part === '.' || part === '..')) {
    throw new Error('Enter a file path inside the repository.');
  }
  if (!/^[A-Za-z0-9._/-]+$/.test(cleanBranch)) throw new Error('Enter a branch name.');
  return { owner: cleanOwner, repo: cleanRepo, path: cleanPath, branch: cleanBranch };
}

export function contentsUrl(target) {
  const { owner, repo, path, branch } = assertRepoPath(target);
  const encoded = path.split('/').map(encodeURIComponent).join('/');
  const url = new URL(`https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encoded}`);
  url.searchParams.set('ref', branch);
  return url.toString();
}

export function putBody({ message, contentBase64, sha, branch }) {
  const body = {
    message: message || 'Update contacts backup',
    content: contentBase64,
  };
  if (sha) body.sha = sha;
  if (branch) body.branch = branch;
  return body;
}

export function githubHeaders(token) {
  const value = String(token || '').trim();
  if (!value || /\s/.test(value)) throw new Error('Enter a GitHub token. It stays in this browser.');
  return {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${value}`,
    'X-GitHub-Api-Version': '2022-11-28',
  };
}

export function assertBackupSize(text) {
  const bytes = new TextEncoder().encode(text).length;
  if (bytes > MAX_GITHUB_BYTES) {
    throw new Error(`This backup is ${bytes} bytes. GitHub's contents API is a poor fit past ${MAX_GITHUB_BYTES} bytes. Use a file backup, or remove photos and try again.`);
  }
  return bytes;
}
