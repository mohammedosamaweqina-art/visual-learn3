// Visual Learn — zero-dependency Node server (Node 18+)
const http = require("http"), fs = require("fs"), path = require("path");
const PORT = process.env.PORT || 3000;
const KEY = process.env.ANTHROPIC_API_KEY || "";
const MODEL = process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5";
const MIME = { ".html": "text/html; charset=utf-8", ".png": "image/png", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".ico": "image/x-icon" };

const PROMPT = `You are Visual Learn, an educational design engine. Analyze the lesson and reply ONLY with JSON (no markdown) in the SAME language as the lesson: {"title":str,"summary":str(3-5 sentences),"stats":[{"value":str,"label":str}](0-4 key numbers/facts),"points":[{"emoji":str,"heading":str,"text":str}](4-8),"mind":{"center":str,"branches":[{"label":str,"children":[str]}]}(3-6 branches, 2-3 short children),"flow":[{"step":str,"detail":str}](3-7 ordered steps or stages),"cards":[{"q":str,"a":str}](6-10)}. Keep labels short.`;

const send = (res, code, obj) => { res.writeHead(code, { "Content-Type": "application/json" }); res.end(JSON.stringify(obj)); };

async function analyze(body) {
  const { text = "", file = null } = body;
  if (!KEY) return file
    ? { code: 400, out: { error: "Images and PDFs need AI analysis. Set ANTHROPIC_API_KEY on the server." } }
    : { code: 200, out: { error: "AI key not set on the server, so this is a quick local analysis." } };
  const content = [];
  if (file) {
    const isPdf = file.media_type === "application/pdf";
    content.push(isPdf
      ? { type: "document", source: { type: "base64", media_type: "application/pdf", data: file.data } }
      : { type: "image", source: { type: "base64", media_type: file.media_type, data: file.data } });
  }
  content.push({ type: "text", text: PROMPT + "\n\nLESSON:\n" + (text || "(see the attached file)") });
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": KEY, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({ model: MODEL, max_tokens: 4000, messages: [{ role: "user", content }] })
  });
  const j = await r.json();
  if (!r.ok) return { code: 502, out: { error: "AI error: " + (j.error && j.error.message || r.status) } };
  const raw = (j.content || []).map(c => c.text || "").join("");
  const s = raw.indexOf("{"), e = raw.lastIndexOf("}");
  try { return { code: 200, out: { data: JSON.parse(raw.slice(s, e + 1)) } }; }
  catch { return { code: 502, out: { error: "The AI reply could not be read. Please try again." } }; }
}

http.createServer((req, res) => {
  const url = req.url.split("?")[0];
  if (url === "/health") return send(res, 200, { ok: true, ai: !!KEY });
  if (req.method === "POST" && url === "/api/analyze") {
    let size = 0; const chunks = [];
    req.on("data", c => { size += c.length; if (size > 25e6) req.destroy(); else chunks.push(c); });
    req.on("end", async () => {
      try { const { code, out } = await analyze(JSON.parse(Buffer.concat(chunks).toString() || "{}")); send(res, code, out); }
      catch (e) { send(res, 500, { error: "Server error: " + e.message }); }
    });
    return;
  }
  // Only these two files are public (server.js and package.json are never exposed)
  const f = url === "/logo.png" ? path.join(__dirname, "logo.png") : path.join(__dirname, "index.html");
  res.writeHead(200, { "Content-Type": MIME[path.extname(f)] });
  fs.createReadStream(f).pipe(res);
}).listen(PORT, "0.0.0.0", () => console.log("Visual Learn running on port " + PORT + (KEY ? " (AI on)" : " (AI key missing: local mode)")));
