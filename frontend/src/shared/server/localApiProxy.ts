import http from "node:http";
import https from "node:https";
import { Readable } from "node:stream";
import zlib from "node:zlib";

const HOP_BY_HOP = new Set([
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailers",
  "transfer-encoding",
  "upgrade",
  "host",
  "content-length",
  "accept-encoding",
  "content-encoding",
]);

function backendOrigin() {
  const raw = process.env.API_PROXY_TARGET || process.env.NEXT_PUBLIC_API_URL || "https://127.0.0.1:5001/api";
  return raw.replace(/\/api\/?$/, "");
}

function copyHeaders(source: Headers) {
  const headers: Record<string, string> = {};
  source.forEach((value, key) => {
    if (!HOP_BY_HOP.has(key.toLowerCase())) headers[key] = value;
  });
  headers["accept-encoding"] = "identity";
  return headers;
}

function withBodyLength(headers: Record<string, string>, body?: Buffer) {
  if (body?.length) headers["content-length"] = String(body.length);
  return headers;
}

function decodedStream(upstream: http.IncomingMessage) {
  const encoding = String(upstream.headers["content-encoding"] || "").toLowerCase();
  if (encoding === "gzip") return upstream.pipe(zlib.createGunzip());
  if (encoding === "deflate") return upstream.pipe(zlib.createInflate());
  if (encoding === "br") return upstream.pipe(zlib.createBrotliDecompress());
  return upstream;
}

export async function proxyLocalApi(req: Request, targetPath: string) {
  const incoming = new URL(req.url);
  const target = new URL(`${backendOrigin()}${targetPath}${incoming.search}`);
  const body = req.method === "GET" || req.method === "HEAD" ? undefined : Buffer.from(await req.arrayBuffer());
  const transport = target.protocol === "https:" ? https : http;

  const upstream = await new Promise<http.IncomingMessage>((resolve, reject) => {
    const request = transport.request(
      target,
      {
        method: req.method,
        headers: withBodyLength(copyHeaders(req.headers), body),
        rejectUnauthorized: false,
      },
      resolve,
    );
    request.on("error", reject);
    if (body?.length) request.write(body);
    request.end();
  });

  const headers = new Headers();
  for (const [key, value] of Object.entries(upstream.headers)) {
    if (!value || HOP_BY_HOP.has(key.toLowerCase())) continue;
    if (Array.isArray(value)) {
      for (const item of value) headers.append(key, item);
    } else {
      headers.set(key, value);
    }
  }

  const status = upstream.statusCode || 502;
  const emptyBody = status === 204 || status === 205 || status === 304 || req.method === "HEAD";
  if (emptyBody) upstream.resume();
  return new Response(emptyBody ? null : (Readable.toWeb(decodedStream(upstream)) as ReadableStream), {
    status,
    headers,
  });
}
