import { crawlPakistan } from "./pk-gov-lib.mjs";

function cors(response) {
  const headers = new Headers(response.headers);
  headers.set("Access-Control-Allow-Origin", "*");
  headers.set("Access-Control-Allow-Methods", "GET, OPTIONS");
  headers.set("Access-Control-Allow-Headers", "Accept, Content-Type");
  return new Response(response.body, { status: response.status, headers: headers });
}

export default {
  async fetch(request) {
    if (request.method === "OPTIONS") return cors(new Response(null, { status: 204 }));
    const url = new URL(request.url);
    if (url.pathname !== "/pk-gov") {
      return cors(Response.json({ error: "Use /pk-gov?keywords=react,python" }, { status: 404 }));
    }
    try {
      const body = await crawlPakistan({ keywords: url.searchParams.get("keywords") || "" });
      return cors(Response.json(body));
    } catch (err) {
      return cors(Response.json({ error: String(err && err.message || err).slice(0, 200) }, { status: 500 }));
    }
  }
};
