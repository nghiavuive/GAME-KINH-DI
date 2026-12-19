import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocketServer } from "ws";
import { Hub } from "./rooms.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, "..");
const PORT = process.env.PORT || 8080;

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
};

function serveStatic(req, res) {
  let p = req.url.split("?")[0];
  if (p === "/") p = "/index.html";
  const filePath = path.join(ROOT, p);
  if (!filePath.startsWith(ROOT)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404);
      res.end("Not found");
      return;
    }
    const ext = path.extname(filePath);
    res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
    res.end(data);
  });
}

function startServer() {
  return new Promise((resolve, reject) => {
    const server = http.createServer(serveStatic);
    const wss = new WebSocketServer({ server, path: "/ws" });
    const hub = new Hub();

    wss.on("connection", (ws) => {
      hub.join(ws);
      ws.on("message", (raw) => hub.receive(ws, raw));
      ws.on("close", () => hub.leave(ws));
    });

    setInterval(() => hub.tick(1 / 20), 1000 / 20);

    server.on("error", reject);
    server.listen(PORT, () => resolve(server));
  });
}

startServer()
  .then(() => {
    console.log(`Trường Cũ Online đang chạy: http://localhost:${PORT}  (máy chủ phòng tại /ws)`);
  })
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
