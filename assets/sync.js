/* File and GitHub backup. The token is sent only to api.github.com. */
(function () {
  function core() { return globalThis.DevisticExpenses; }

  async function explain(response) {
    var message = response.status + " " + response.statusText;
    try {
      var data = await response.json();
      if (data && data.message) message = String(data.message);
    } catch (err) { /* status is enough */ }
    if (response.status === 401) message = "GitHub rejected the token.";
    if (response.status === 404) message = "GitHub could not find that repository or branch.";
    var error = new Error(message);
    error.status = response.status;
    return error;
  }

  function download(filename, text, type) {
    var blob = new Blob([text], { type: type || "application/octet-stream" });
    var url = URL.createObjectURL(blob);
    var link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  async function saveToChosenFile(text, existingHandle) {
    if (!window.showSaveFilePicker && !existingHandle) return { unsupported: true };
    var handle = existingHandle || null;
    try {
      if (!handle) {
        handle = await window.showSaveFilePicker({
          suggestedName: "devistic-expenses.json",
          types: [{ description: "Devistic Expenses JSON", accept: { "application/json": [".json"] } }]
        });
      } else if (handle.queryPermission) {
        var mode = "readwrite";
        var allowed = await handle.queryPermission({ mode: mode });
        if (allowed !== "granted") allowed = await handle.requestPermission({ mode: mode });
        if (allowed !== "granted") return { denied: true };
      }
      var writable = await handle.createWritable();
      await writable.write(text);
      await writable.close();
      return { handle: handle };
    } catch (err) {
      if (err && err.name === "AbortError") return { cancelled: true };
      throw err;
    }
  }

  async function loadFromChosenFile(existingHandle) {
    if (!window.showOpenFilePicker && !existingHandle) return { unsupported: true };
    try {
      var handle = existingHandle || null;
      if (!handle) {
        var picks = await window.showOpenFilePicker({
          types: [{ description: "Devistic Expenses JSON", accept: { "application/json": [".json"] } }]
        });
        handle = picks[0];
      } else if (handle.queryPermission) {
        var allowed = await handle.queryPermission({ mode: "read" });
        if (allowed !== "granted") allowed = await handle.requestPermission({ mode: "read" });
        if (allowed !== "granted") return { denied: true };
      }
      var file = await handle.getFile();
      return { handle: handle, text: await file.text(), name: file.name };
    } catch (err) {
      if (err && err.name === "AbortError") return { cancelled: true };
      throw err;
    }
  }

  async function githubPush(input) {
    var api = core();
    var url = api.githubContentsUrl(input.owner, input.repo, input.path, input.branch);
    if (!url) throw new Error("Check the GitHub owner, repository, branch, and path.");
    if (!input.token) throw new Error("Add a GitHub token first. It stays in this browser.");
    var headers = api.githubHeaders(input.token);
    var got = await fetch(url, { headers: headers });
    var sha = null;
    if (got.status === 200) {
      var current = await got.json();
      sha = current.sha;
    } else if (got.status !== 404) {
      throw await explain(got);
    }
    var body = api.buildGithubPut({
      message: "Update Devistic Expenses ledger",
      contentBase64: api.bytesToBase64(input.bytes),
      sha: sha,
      branch: input.branch
    });
    var put = await fetch(url.split("?")[0], { method: "PUT", headers: headers, body: JSON.stringify(body) });
    if (!put.ok) throw await explain(put);
    var result = await put.json();
    return result.content && result.content.sha;
  }

  async function githubPull(input) {
    var api = core();
    var url = api.githubContentsUrl(input.owner, input.repo, input.path, input.branch);
    if (!url) throw new Error("Check the GitHub owner, repository, branch, and path.");
    if (!input.token) throw new Error("Add a GitHub token first. It stays in this browser.");
    var got = await fetch(url, { headers: api.githubHeaders(input.token) });
    if (got.status === 404) throw new Error("No ledger file at that path yet.");
    if (!got.ok) throw await explain(got);
    var data = await got.json();
    return new TextDecoder().decode(api.decodeGithubContent(data.content || ""));
  }

  globalThis.DevisticExpensesSync = {
    download: download,
    saveToChosenFile: saveToChosenFile,
    loadFromChosenFile: loadFromChosenFile,
    githubPush: githubPush,
    githubPull: githubPull
  };
})();
