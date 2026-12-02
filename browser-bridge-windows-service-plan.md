# Plan: Windows Service → Logged-in Browser → Backend Data Bridge

**Goal:** A Windows Service that attaches to your *already logged-in* browser (ChatGPT / Gemini / any page), runs a console/JS script in that page, and sends the fetched data to a backend for querying — without you logging in again.

**Recommended stack:** C# .NET 8 Worker Service (you already live in .NET) + Chrome DevTools Protocol (CDP). No Selenium, no new login.

---

## 1. Core idea (how it actually works)

Your browser already holds the live session (cookies, tokens) for ChatGPT/Gemini. Instead of re-authenticating, we **attach** to that same running browser over the **Chrome DevTools Protocol** and run JavaScript inside the open tab. Whatever the page can see, the script can read.

```
[Windows Service (.NET)]
        │  CDP (ws://localhost:9222)
        ▼
[Your Chrome/Edge, already logged in]  ──runs──►  [console/JS script in the page]
        │
        ▼  extracted JSON
[Windows Service] ──HTTP──► [Backend API + DB]  ──query──► you
```

Key requirement: the browser must be started with a remote-debugging port.

---

## 2. One-time browser setup

Close Chrome fully, then launch it with debugging on (keeps your existing profile = stays logged in):

```bat
chrome.exe --remote-debugging-port=9222 --user-data-dir="C:\Users\<you>\AppData\Local\Google\Chrome\User Data"
```

- Edge works the same (`msedge.exe --remote-debugging-port=9222 ...`).
- Using your real `--user-data-dir` is what keeps the ChatGPT/Gemini login alive.
- The service will later connect to `http://localhost:9222/json` to find open tabs.

---

## 3. Components

| Component | Tech | Job |
|---|---|---|
| **Collector** | .NET 8 Worker Service (Windows Service) | Runs on a timer, attaches to the browser, runs the script, posts results |
| **CDP client** | `PuppeteerSharp` NuGet (`ConnectAsync`) | Talks CDP, evaluates JS in the page |
| **Backend API** | ASP.NET Core minimal API | Receives JSON, stores it |
| **Store** | SQL Server / SQLite | Holds fetched data for querying |
| **Query** | EF Core or Dapper | Query endpoints / reports |

---

## 4. The browser-side script (what runs in the page)

The service injects JS into the tab via `page.EvaluateFunctionAsync`. Two patterns:

- **DOM scrape** — read rendered content (messages, answers, tables).
- **Fetch replay** — call the site's own XHR/fetch endpoints using the live session, e.g.
  ```js
  const r = await fetch('/backend-api/conversations?limit=50', {credentials:'include'});
  return await r.json();
  ```
  This reuses the logged-in cookies, so no auth step is needed.

---

## 5. Windows Service skeleton (C#)

```csharp
public class CollectorWorker : BackgroundService
{
    private readonly IHttpClientFactory _http;
    public CollectorWorker(IHttpClientFactory http) => _http = http;

    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        while (!ct.IsCancellationRequested)
        {
            try
            {
                var browser = await Puppeteer.ConnectAsync(new ConnectOptions
                {
                    BrowserURL = "http://localhost:9222"   // already-running browser
                });

                var pages = await browser.PagesAsync();
                var page = pages.FirstOrDefault(p => p.Url.Contains("chatgpt.com")
                                                  || p.Url.Contains("gemini.google.com"));

                if (page is not null)
                {
                    var data = await page.EvaluateFunctionAsync<string>(@"
                        async () => {
                            const r = await fetch('/backend-api/conversations?limit=50',
                                                  { credentials: 'include' });
                            return JSON.stringify(await r.json());
                        }");

                    var client = _http.CreateClient();
                    await client.PostAsync("https://localhost:5001/ingest",
                        new StringContent(data, Encoding.UTF8, "application/json"), ct);
                }

                await browser.DisconnectAsync();
            }
            catch (Exception ex) { /* log */ }

            await Task.Delay(TimeSpan.FromMinutes(5), ct);
        }
    }
}
```

Register + install as a service:

```csharp
Host.CreateDefaultBuilder(args)
    .UseWindowsService()
    .ConfigureServices(s => { s.AddHttpClient(); s.AddHostedService<CollectorWorker>(); })
    .Build().Run();
```

```powershell
sc.exe create BrowserBridge binPath= "C:\apps\BrowserBridge\BrowserBridge.exe" start= auto
sc.exe start BrowserBridge
```

---

## 6. Backend (ingest + query)

```csharp
app.MapPost("/ingest", async (JsonElement body, AppDb db) =>
{
    db.Records.Add(new Record { Json = body.GetRawText(), FetchedAt = DateTime.UtcNow });
    await db.SaveChangesAsync();
    return Results.Ok();
});

app.MapGet("/query", (string? q, AppDb db) =>
    db.Records.Where(r => q == null || r.Json.Contains(q))
              .OrderByDescending(r => r.FetchedAt).Take(100));
```

---

## 7. Build order (fastest path)

1. Launch Chrome with `--remote-debugging-port=9222`, confirm `http://localhost:9222/json` lists your tab.
2. Console app: `Puppeteer.ConnectAsync` → find tab → `EvaluateFunctionAsync` → print JSON. (Proves the bridge.)
3. Add the ASP.NET Core `/ingest` + DB.
4. Wrap the console app as a .NET Worker Service, install with `sc.exe`.
5. Add `/query` endpoints / reports.

---

## 8. Caveats (read these)

- **Only your own accounts/data.** This drives *your* logged-in session; use it for data you're allowed to read. ChatGPT and Gemini terms restrict automated access and may rate-limit or block it, and private endpoints can change without notice — expect maintenance.
- The browser must stay open with the debug port on; if you close it, the service just retries.
- Keep the debug port bound to `localhost` only — anything on that port can drive your session.
- Services run under their own account; point `--user-data-dir` / the browser launch at a profile that account can reach, or run the browser in your user session and have the service connect over localhost (simplest).

---

## 9. Why C# here

You're a senior .NET dev, Windows Service + `UseWindowsService()` is first-class, and PuppeteerSharp gives full CDP. If you'd rather, the exact same design works in **Node.js** (`puppeteer.connect({ browserURL })`) run as a service via `node-windows` — say the word and I'll give that version too.
