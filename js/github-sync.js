import { bytesToBase64, base64ToBytes } from './base64.js';
import { decryptBytes, encryptBytes } from './crypto-box.js';
import { utf8Text } from './format.js';
import { buildLibraryPackage, parseLibraryManifest, safeSyncTarget } from './library.js';

const API = 'https://api.github.com';

async function gh(token, method, path, body) {
  let response;
  try {
    response = await fetch(API + path, {
      method,
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'devistic-pictures',
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw Object.assign(new Error('OFFLINE'), { code: 'OFFLINE' });
  }
  const text = await response.text();
  let data = null;
  if (text) {
    try { data = JSON.parse(text); }
    catch { data = { message: text.slice(0, 180) }; }
  }
  if (!response.ok) {
    const error = new Error((data && data.message) || `HTTP ${response.status}`);
    error.status = response.status;
    throw error;
  }
  return data;
}

function refPath(branch) {
  return `/git/ref/heads/${encodeURIComponent(branch)}`;
}

async function branchState(token, owner, repo, branch) {
  const root = `/repos/${owner}/${repo}`;
  try {
    const ref = await gh(token, 'GET', `${root}${refPath(branch)}`);
    const commit = await gh(token, 'GET', `${root}/git/commits/${ref.object.sha}`);
    const tree = await gh(token, 'GET', `${root}/git/trees/${commit.tree.sha}?recursive=1`);
    if (tree.truncated) throw Object.assign(new Error('TOO_BIG'), { code: 'TOO_BIG' });
    const paths = (tree.tree || []).filter((item) => item.type === 'blob').map((item) => item.path);
    return { commit: ref.object.sha, tree: commit.tree.sha, paths };
  } catch (error) {
    if (error.code) throw error;
    if (error.status === 409) return { commit: null, tree: null, paths: [] };
    if (error.status === 404) {
      const repoInfo = await gh(token, 'GET', root);
      if (!repoInfo.size) return { commit: null, tree: null, paths: [] };
      throw Object.assign(new Error('MISSING_BRANCH'), { code: 'MISSING_BRANCH' });
    }
    throw error;
  }
}

export async function pushGitHub(token, target, albums, images, passphrase, onProgress) {
  if (!images.length) throw Object.assign(new Error('EMPTY_LIBRARY'), { code: 'EMPTY_LIBRARY' });
  const where = safeSyncTarget(target);
  const encrypted = !!passphrase;
  const pack = buildLibraryPackage(albums, images, { encrypted });
  const state = await branchState(token, where.owner, where.repo, where.branch);
  const root = `/repos/${where.owner}/${where.repo}`;
  const files = [];
  const manifestBytes = encrypted ? await encryptBytes(pack.manifestBytes, passphrase) : pack.manifestBytes;
  files.push({ path: `pics/${pack.manifestName}`, bytes: manifestBytes, name: 'manifest' });
  files.push({ path: `pics/${pack.aboutName}`, bytes: pack.aboutBytes, name: 'about' });
  for (const image of pack.images) {
    const source = images.find((item) => item.id === image.id);
    const plain = source.bytes;
    files.push({
      path: `pics/${image.file}`,
      name: image.name,
      bytes: encrypted ? await encryptBytes(plain, passphrase) : plain,
    });
  }
  const desired = new Set(files.map((file) => file.path));
  const tree = [];
  let index = 0;
  for (const file of files) {
    index += 1;
    if (onProgress) onProgress({ index, total: files.length, name: file.name });
    const blob = await gh(token, 'POST', `${root}/git/blobs`, {
      content: bytesToBase64(file.bytes),
      encoding: 'base64',
    });
    tree.push({ path: file.path, mode: '100644', type: 'blob', sha: blob.sha });
  }
  for (const path of state.paths) {
    if (path.startsWith('pics/') && !desired.has(path)) {
      tree.push({ path, mode: '100644', type: 'blob', sha: null });
    }
  }
  const made = await gh(token, 'POST', `${root}/git/trees`, {
    tree,
    ...(state.tree ? { base_tree: state.tree } : {}),
  });
  const commit = await gh(token, 'POST', `${root}/git/commits`, {
    message: 'Update Pictures library',
    tree: made.sha,
    parents: state.commit ? [state.commit] : [],
  });
  if (state.commit) await gh(token, 'PATCH', `${root}${refPath(where.branch)}`, { sha: commit.sha });
  else await gh(token, 'POST', `${root}/git/refs`, { ref: `refs/heads/${where.branch}`, sha: commit.sha });
  return { commit: commit.sha, files: files.length };
}

export async function pullGitHub(token, target, passphrase, onProgress) {
  const where = safeSyncTarget(target);
  const root = `/repos/${where.owner}/${where.repo}`;
  const state = await branchState(token, where.owner, where.repo, where.branch);
  if (!state.commit) throw Object.assign(new Error('EMPTY_REMOTE'), { code: 'EMPTY_REMOTE' });
  const commit = await gh(token, 'GET', `${root}/git/commits/${state.commit}`);
  const tree = await gh(token, 'GET', `${root}/git/trees/${commit.tree.sha}?recursive=1`);
  const blobs = new Map((tree.tree || []).filter((item) => item.type === 'blob').map((item) => [item.path, item.sha]));
  const manifestPath = blobs.has('pics/manifest.json.enc') ? 'pics/manifest.json.enc' : 'pics/manifest.json';
  if (!blobs.has(manifestPath)) throw Object.assign(new Error('EMPTY_REMOTE'), { code: 'EMPTY_REMOTE' });
  let manifestBytes = await readBlob(token, root, blobs.get(manifestPath));
  if (manifestPath.endsWith('.enc')) {
    if (!passphrase) throw Object.assign(new Error('NEED_PASS'), { code: 'NEED_PASS' });
    manifestBytes = await decryptBytes(manifestBytes, passphrase);
  }
  const manifest = parseLibraryManifest(utf8Text(manifestBytes));
  const images = [];
  let index = 0;
  for (const image of manifest.images) {
    index += 1;
    if (onProgress) onProgress({ index, total: manifest.images.length, name: image.name });
    const path = `pics/${image.file}`;
    if (!blobs.has(path)) throw Object.assign(new Error('BAD_LIBRARY'), { code: 'BAD_LIBRARY' });
    let bytes = await readBlob(token, root, blobs.get(path));
    if (image.file.endsWith('.enc')) {
      if (!passphrase) throw Object.assign(new Error('NEED_PASS'), { code: 'NEED_PASS' });
      bytes = await decryptBytes(bytes, passphrase);
    }
    images.push({ ...image, bytes });
  }
  return { albums: manifest.albums, images };
}

async function readBlob(token, root, sha) {
  const blob = await gh(token, 'GET', `${root}/git/blobs/${sha}`);
  if (blob.encoding !== 'base64') throw Object.assign(new Error('BAD_LIBRARY'), { code: 'BAD_LIBRARY' });
  return base64ToBytes(blob.content || '');
}
