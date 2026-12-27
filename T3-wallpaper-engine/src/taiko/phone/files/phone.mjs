/* oxlint-disable t3code/namespace-node-imports -- runs alone under plain Node */
import crypto from "node:crypto";
import dgram from "node:dgram";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";

const say = (mark) => console.log(`\n@@${JSON.stringify(mark)}`);
const random = () => crypto.randomBytes(24).toString("base64url");
const same = (a, b) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

export function checkPhoneMessage(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  if (
    value.t === "hello" &&
    Object.keys(value).length === 3 &&
    Number.isFinite(value.w) &&
    Number.isFinite(value.h) &&
    value.w >= 10 &&
    value.w <= 1000 &&
    value.h >= 10 &&
    value.h <= 1000
  )
    return { t: "hello", w: value.w, h: value.h };
  if (value.t === "button" && Object.keys(value).length === 2 && value.name === "pause")
    return { t: "button", name: "pause" };
  if (
    value.t === "pad" &&
    Object.keys(value).length === 3 &&
    Number.isFinite(value.at) &&
    Array.isArray(value.f) &&
    value.f.length <= 10
  ) {
    const f = [];
    for (const touch of value.f) {
      if (
        !Array.isArray(touch) ||
        touch.length !== 3 ||
        !Number.isInteger(touch[0]) ||
        touch[0] < 0 ||
        touch[0] > 9 ||
        !Number.isFinite(touch[1]) ||
        !Number.isFinite(touch[2])
      )
        return null;
      f.push([touch[0], Math.max(0, Math.min(1, touch[1])), Math.max(0, Math.min(1, touch[2]))]);
    }
    return { t: "pad", at: value.at, f };
  }
  return null;
}

export class FrameParser {
  buffer = Buffer.alloc(0);
  push(chunk) {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    const frames = [];
    while (this.buffer.length >= 2) {
      const b0 = this.buffer[0],
        b1 = this.buffer[1];
      if (!(b0 & 0x80) || b0 & 0x70 || !(b1 & 0x80))
        throw Object.assign(new Error("bad frame"), { code: 1002 });
      const opcode = b0 & 15;
      if (![1, 8, 9, 10].includes(opcode))
        throw Object.assign(new Error("bad opcode"), { code: opcode === 2 ? 1003 : 1002 });
      let size = b1 & 127,
        offset = 2;
      if (size === 126) {
        if (this.buffer.length < 4) break;
        size = this.buffer.readUInt16BE(2);
        offset = 4;
      } else if (size === 127) {
        if (this.buffer.length < 10) break;
        const n = this.buffer.readBigUInt64BE(2);
        if (n > 4096n) throw Object.assign(new Error("large frame"), { code: 1009 });
        size = Number(n);
        offset = 10;
      }
      if (size > 4096) throw Object.assign(new Error("large frame"), { code: 1009 });
      if (this.buffer.length < offset + 4 + size) break;
      const mask = this.buffer.subarray(offset, offset + 4);
      offset += 4;
      const data = Buffer.from(this.buffer.subarray(offset, offset + size));
      for (let i = 0; i < data.length; i++) data[i] ^= mask[i & 3];
      if (opcode === 8 && data.length === 1)
        throw Object.assign(new Error("bad close"), { code: 1002 });
      if ([8, 9, 10].includes(opcode) && size > 125)
        throw Object.assign(new Error("bad control"), { code: 1002 });
      frames.push({ opcode, data });
      this.buffer = this.buffer.subarray(offset + size);
    }
    return frames;
  }
}

function frame(opcode, data = Buffer.alloc(0)) {
  const body = Buffer.isBuffer(data) ? data : Buffer.from(data);
  const head =
    body.length < 126
      ? Buffer.from([0x80 | opcode, body.length])
      : Buffer.from([0x80 | opcode, 126, body.length >> 8, body.length & 255]);
  return Buffer.concat([head, body]);
}
function send(socket, value) {
  if (!socket.destroyed) socket.write(frame(1, JSON.stringify(value)));
}
function close(socket, code) {
  if (!socket.destroyed) {
    const b = Buffer.alloc(2);
    b.writeUInt16BE(code);
    socket.end(frame(8, b));
  }
}
async function ipAddress() {
  try {
    const address = await new Promise((resolve, reject) => {
      const socket = dgram.createSocket("udp4");
      const timer = setTimeout(() => {
        socket.close();
        reject(new Error("route lookup timed out"));
      }, 250);
      socket.once("error", (error) => {
        clearTimeout(timer);
        socket.close();
        reject(error);
      });
      socket.connect(53, "8.8.8.8", () => {
        clearTimeout(timer);
        const ip = socket.address().address;
        socket.close();
        resolve(ip);
      });
    });
    return address;
  } catch {}
  for (const [name, entries] of Object.entries(os.networkInterfaces())) {
    if (/vEthernet|WSL|VirtualBox|Tailscale/i.test(name)) continue;
    const found = entries?.find((item) => item.family === "IPv4" && !item.internal);
    if (found) return found.address;
  }
  return "127.0.0.1";
}

async function serve() {
  const token = random(),
    key = random();
  let phoneClient = null,
    desk = null,
    state = null,
    fingers = false,
    lastAt = 0;
  let lastDesk = Date.now();
  const server = http.createServer((req, res) => {
    if (req.method !== "GET") {
      res.writeHead(404).end();
      return;
    }
    if (req.url === "/favicon.ico") {
      res.writeHead(204).end();
      return;
    }
    if (req.url !== "/") {
      res.writeHead(404).end();
      return;
    }
    try {
      const html = fs.readFileSync(path.join(import.meta.dirname, "phone.html"));
      res
        .writeHead(200, {
          "Content-Type": "text/html; charset=utf-8",
          "Content-Security-Policy":
            "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self' ws:; img-src data:",
          "X-Content-Type-Options": "nosniff",
          "Referrer-Policy": "no-referrer",
          "Cache-Control": "no-store",
          "X-Frame-Options": "DENY",
        })
        .end(html);
    } catch {
      res.writeHead(500).end();
    }
  });
  const ws = (req, socket, head) => {
    socket.on("error", () => socket.destroy());
    if (
      req.headers.upgrade?.toLowerCase() !== "websocket" ||
      typeof req.headers["sec-websocket-key"] !== "string"
    ) {
      socket.end("HTTP/1.1 400 Bad Request\r\n\r\n");
      return;
    }
    let url;
    try {
      url = new URL(req.url, `http://${req.headers.host}`);
    } catch {
      socket.end("HTTP/1.1 403 Forbidden\r\n\r\n");
      return;
    }
    const role = url.pathname;
    const loop =
      socket.remoteAddress === "127.0.0.1" ||
      socket.remoteAddress === "::1" ||
      socket.remoteAddress === "::ffff:127.0.0.1";
    const host = req.headers.host ?? "";
    const validHost =
      net.isIPv4(host.split(":")[0]) && Number(host.split(":")[1]) === server.address()?.port;
    const originOk = req.headers.origin === `http://${host}`;
    if (
      (role === "/desk" && (!loop || !same(url.searchParams.get("token") ?? "", token))) ||
      (role === "/phone" && (!validHost || !originOk))
    ) {
      socket.end("HTTP/1.1 403 Forbidden\r\n\r\n");
      return;
    }
    if (role !== "/desk" && role !== "/phone") {
      socket.end("HTTP/1.1 404 Not Found\r\n\r\n");
      return;
    }
    const keyOk = role !== "/phone" || same(url.searchParams.get("key") ?? "", key);
    const accept = crypto
      .createHash("sha1")
      .update(req.headers["sec-websocket-key"] + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11")
      .digest("base64");
    socket.setNoDelay(true);
    socket.write(
      `HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`,
    );
    const client = { socket, parser: new FrameParser(), times: [], lastSeen: Date.now() };
    if (!keyOk) {
      close(socket, 4003);
      return;
    }
    if (role === "/phone") {
      if (fingers && desk) send(desk.socket, { t: "pad", at: lastAt, f: [] });
      fingers = false;
      if (phoneClient) close(phoneClient.socket, 4001);
      phoneClient = client;
      if (desk) send(desk.socket, { t: "phone", on: true });
      if (state) send(phoneClient.socket, state);
    } else {
      if (desk) close(desk.socket, 4001);
      desk = client;
      lastDesk = Date.now();
      send(desk.socket, { t: "phone", on: !!phoneClient });
    }
    socket.on("data", (chunk) => {
      try {
        for (const item of client.parser.push(chunk)) {
          if (item.opcode === 9) {
            socket.write(frame(10, item.data));
            continue;
          }
          if (item.opcode === 10) {
            client.lastSeen = Date.now();
            continue;
          }
          if (item.opcode === 8) {
            client.closeCode = item.data.length >= 2 ? item.data.readUInt16BE(0) : 1000;
            close(socket, 1000);
            return;
          }
          if (item.opcode !== 1) throw Object.assign(new Error("bad"), { code: 1003 });
          client.lastSeen = Date.now();
          let message;
          try {
            message = JSON.parse(item.data.toString("utf8"));
          } catch {
            continue;
          }
          if (role === "/phone") {
            const now = Date.now();
            client.times = client.times.filter((at) => now - at < 1000);
            client.times.push(now);
            if (client.times.length > 1000) {
              close(socket, 1008);
              return;
            }
            const checked = checkPhoneMessage(message);
            if (!checked) continue;
            if (checked.t === "pad") {
              fingers = checked.f.length > 0;
              lastAt = checked.at;
            }
            if (desk) send(desk.socket, checked);
          } else {
            if (message?.t === "state") state = message;
            if (phoneClient) send(phoneClient.socket, message);
          }
        }
      } catch (error) {
        close(socket, error.code ?? 1002);
      }
    });
    socket.on("close", () => {
      if (role === "/phone" && phoneClient === client) {
        phoneClient = null;
        if (desk) {
          if (fingers) send(desk.socket, { t: "pad", at: lastAt, f: [] });
          send(desk.socket, { t: "phone", on: false });
        }
        fingers = false;
      }
      if (role === "/desk" && desk === client) {
        desk = null;
        lastDesk = Date.now();
        if (client.closeCode === 1000) {
          process.exit(0);
        }
      }
    });
    if (head.length) socket.emit("data", head);
  };
  server.on("upgrade", ws);
  let port;
  for (let i = 0; i < 128; i++) {
    port = 49200 + crypto.randomInt(0, 15801);
    try {
      await new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(port, "0.0.0.0", resolve);
      });
      break;
    } catch (error) {
      if (i === 127) throw error;
    }
  }
  setInterval(() => {
    if (!desk && Date.now() - lastDesk >= 15000) {
      process.exit(0);
    }
  }, 1000);
  setInterval(() => {
    for (const client of [phoneClient, desk])
      if (client && !client.socket.destroyed) {
        if (Date.now() - client.lastSeen > 12000) {
          client.socket.destroy();
          continue;
        }
        client.socket.write(frame(9));
      }
  }, 5000).unref();
  const ip = await ipAddress();
  const phone = {
    port: server.address().port,
    token,
    url: `http://${ip}:${server.address().port}/#${key}`,
  };
  say({ ok: true, phone });
  return phone;
}

async function main() {
  if (process.argv[2] === "serve") {
    try {
      await serve();
    } catch (error) {
      say({ ok: false, error: String(error.message).slice(0, 300) });
      process.exitCode = 1;
    }
    return;
  }
  try {
    const child = spawn(process.execPath, [fileURLToPath(import.meta.url), "serve"], {
      detached: true,
      windowsHide: true,
      stdio: ["ignore", "pipe", "ignore"],
    });
    child.unref();
    const mark = await new Promise((resolve, reject) => {
      let text = "";
      child.stdout.on("data", (data) => {
        text += data;
        const match = text.match(/\n@@(\{[^\n]+\})/);
        if (match) resolve(JSON.parse(match[1]));
      });
      child.on("error", reject);
      child.on("exit", (code) => reject(new Error(`Server exited with ${code}`)));
    });
    say(mark);
  } catch (error) {
    say({ ok: false, error: String(error.message).slice(0, 300) });
  }
  process.exit(0);
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  void main();
