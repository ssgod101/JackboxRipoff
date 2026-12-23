import { networkInterfaces } from "node:os";
import { join, resolve, sep } from "node:path";
import QRCode from "qrcode";
import { Hub } from "./hub.ts";
import { GAMES } from "./games/registry.ts";

const PORT = Number(process.env.PORT ?? 3000);
const HOST = process.env.HOST ?? "0.0.0.0";
const PUBLIC_DIR = resolve(import.meta.dir, "..", "public");

const MIME_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
};

const hub = new Hub(GAMES);

async function serveFile(name: string): Promise<Response> {
  const file = Bun.file(join(PUBLIC_DIR, name));
  if (!(await file.exists())) {
    return new Response("Not found", { status: 404 });
  }
  return new Response(file, { headers: { "content-type": MIME_TYPES[extensionOf(name)] ?? "application/octet-stream" } });
}

function extensionOf(name: string): string {
  const index = name.lastIndexOf(".");
  return index === -1 ? "" : name.slice(index);
}

function lanUrls(port: number): string[] {
  const addresses: string[] = [];
  for (const entries of Object.values(networkInterfaces())) {
    for (const entry of entries ?? []) {
      if (entry.family === "IPv4" && !entry.internal) {
        addresses.push(entry.address);
      }
    }
  }
  const rank = (address: string): number =>
    address.startsWith("192.168.") ? 0 : address.startsWith("10.") ? 1 : /^172\.(1[6-9]|2\d|3[01])\./.test(address) ? 2 : 3;
  return [...new Set(addresses)]
    .sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))
    .map((address) => `http://${address}:${port}`);
}

const server = Bun.serve<{ role: string }>({
  hostname: HOST,
  port: PORT,
  async fetch(request, serverInstance) {
    const url = new URL(request.url);

    if (url.pathname === "/ws") {
      const role = url.searchParams.get("role");
      if (role !== "display" && role !== "player") {
        return new Response("Query parameter role must be 'display' or 'player'.", { status: 400 });
      }
      if (serverInstance.upgrade(request, { data: { role } })) {
        return undefined as never;
      }
      return new Response("WebSocket upgrade failed.", { status: 400 });
    }

    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response("Method not allowed", { status: 405 });
    }

    switch (url.pathname) {
      case "/":
        return serveFile("player.html");
      case "/display":
        return serveFile("display.html");
      case "/api/info":
        return Response.json(hub.apiInfo());
      case "/api/qr": {
        const urls = lanUrls(PORT);
        const joinUrl = urls[0] ?? url.origin;
        const qr = await QRCode.toDataURL(joinUrl, { margin: 1, width: 320 });
        return Response.json({ url: joinUrl, qr });
      }
      default: {
        if (url.pathname.startsWith("/assets/")) {
          const requested = decodeURIComponent(url.pathname.slice("/assets/".length));
          if (!requested || requested.includes("..") || requested.startsWith("/") || requested.startsWith(sep)) {
            return new Response("Bad request", { status: 400 });
          }
          const filePath = resolve(PUBLIC_DIR, requested);
          if (filePath !== PUBLIC_DIR && !filePath.startsWith(PUBLIC_DIR + sep)) {
            return new Response("Bad request", { status: 400 });
          }
          const file = Bun.file(filePath);
          if (!(await file.exists())) {
            return new Response("Not found", { status: 404 });
          }
          return new Response(file, {
            headers: { "content-type": MIME_TYPES[extensionOf(requested)] ?? "application/octet-stream" },
          });
        }
        return new Response("Not found", { status: 404 });
      }
    }
  },
  websocket: {
    open(socket) {
      const data = socket.data as { role?: string } | undefined;
      if (data?.role === "display") {
        hub.attachDisplay(socket);
      } else {
        hub.attachPlayer(socket);
      }
    },
    message(socket, raw) {
      hub.handleMessage(socket, typeof raw === "string" ? raw : "");
    },
    close(socket) {
      hub.handleClose(socket);
    },
  },
});

const urls = lanUrls(PORT);
console.log(`Jackbox hub listening on ${HOST}:${PORT}`);
console.log(`Room code: ${hub.roomCode}`);
if (urls.length === 0) {
  console.log("No non-internal IPv4 addresses found; phones need a URL on this machine's LAN.");
} else {
  for (const url of urls) {
    console.log(`Players:  ${url}`);
    console.log(`Display:  ${url}/display`);
  }
}
