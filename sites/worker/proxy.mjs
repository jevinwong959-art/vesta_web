const upstreamBase = new URL("https://www.vestaww.shop/_vesta_sites_760/");
const requestHeaders = ["accept", "accept-language", "content-type", "origin", "range", "x-csrf-token"];
const responseHeaders = [
  "accept-ranges", "content-disposition", "content-encoding", "content-language",
  "content-range", "content-security-policy", "content-type", "cross-origin-opener-policy",
  "cross-origin-resource-policy", "permissions-policy", "referrer-policy",
  "retry-after", "strict-transport-security", "x-content-type-options", "x-frame-options",
];
const unavailable = "服务暂时不可用，请稍后重试。 / Service temporarily unavailable. Please try again later.";

function errorResponse(request, status, message) {
  const api = new URL(request.url).pathname.startsWith("/api/v1/");
  return new Response(request.method === "HEAD" ? null : api ? JSON.stringify({ message }) : message, {
    status,
    headers: {
      "cache-control": "no-store",
      "content-type": api ? "application/json; charset=utf-8" : "text/plain; charset=utf-8",
      "x-content-type-options": "nosniff",
    },
  });
}

// Reject ambiguous path encodings before an HTTP server normalizes the path again.
function safePath(path) {
  if (path.includes("//")) return false;
  try {
    return path.split("/").every((segment) => {
      const decoded = decodeURIComponent(segment);
      return decoded !== "." && decoded !== ".." && !/[\\/%\x00-\x1f\x7f]/.test(decoded);
    });
  } catch {
    return false;
  }
}

function selectedHeaders(source, names) {
  const result = new Headers();
  for (const name of names) {
    const value = source.get(name);
    if (value !== null) result.set(name, value);
  }
  return result;
}

function clientAddress(request) {
  const address = request.headers.get("cf-connecting-ip") || "";
  if (/^(?:0|[1-9]\d{0,2})(?:\.(?:0|[1-9]\d{0,2})){3}$/.test(address))
    return address.split(".").every((octet) => Number(octet) <= 255) ? address : null;
  if (address.includes(":") && /^[\da-f:.]+$/i.test(address)) {
    try {
      return new URL("http://[" + address + "]").hostname.slice(1, -1);
    } catch {
      return null;
    }
  }
  return null;
}

function copySessionCookie(upstream, target) {
  const cookies = upstream.getSetCookie?.() ?? upstream.getAll?.("Set-Cookie") ?? [];
  for (const cookie of cookies) {
    const [pair, ...attributes] = cookie.split(";").map((part) => part.trim());
    if (!/^vesta_session=(?:[\da-f]{64})?$/.test(pair)) continue;
    const local = [pair, "Path=/", "HttpOnly", "Secure", "SameSite=Strict"];
    for (const attribute of attributes) {
      if (/^Max-Age=-?\d+$/i.test(attribute)) local.push(attribute);
      if (/^Expires=/i.test(attribute)) {
        const date = new Date(attribute.slice(8));
        if (Number.isFinite(date.getTime())) local.push("Expires=" + date.toUTCString());
      }
    }
    target.append("set-cookie", local.join("; "));
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const api = url.pathname.startsWith("/api/v1/");
    if (!safePath(url.pathname)) return errorResponse(request, 400, "请求路径无效 / Invalid path");
    if (!["GET", "HEAD", "POST"].includes(request.method))
      return errorResponse(request, 405, "请求方法不受支持 / Method not allowed");
    if (request.method === "POST" && request.headers.get("origin") !== url.origin)
      return errorResponse(request, 403, "请求来源无效 / Origin rejected");
    if (!env?.VESTA_ORIGIN_KEY) return errorResponse(request, 503, unavailable);

    const target = new URL(upstreamBase);
    target.pathname += url.pathname.slice(1);
    target.search = url.search;
    const headers = selectedHeaders(request.headers, requestHeaders);
    headers.set("x-vesta-sites-key", env.VESTA_ORIGIN_KEY);
    const ip = clientAddress(request);
    if (ip) headers.set("x-vesta-client-ip", ip);
    const cookie = request.headers.get("cookie") || "";
    const session = cookie.split(";").map((pair) => pair.trim()).find((pair) => /^vesta_session=[\da-f]{64}$/.test(pair));
    if (session) headers.set("cookie", session);

    try {
      const upstream = await fetch(target, {
        method: request.method, headers, body: request.body,
        duplex: "half", redirect: "manual", cache: "no-store", signal: request.signal,
      });
      const result = selectedHeaders(upstream.headers, responseHeaders);
      result.set("cache-control", "no-store");
      const location = upstream.headers.get("location");
      if ([301, 302, 303, 307, 308].includes(upstream.status)) {
        const dest = location && new URL(location, target);
        if (!dest || dest.origin !== target.origin || !dest.pathname.startsWith(upstreamBase.pathname) || !safePath(dest.pathname))
          return errorResponse(request, 502, unavailable);
        result.set("location", "/" + dest.pathname.slice(upstreamBase.pathname.length) + dest.search + dest.hash);
      } else if (api && /^text\/html\b/i.test(result.get("content-type") || "")) {
        return errorResponse(request, upstream.status >= 400 ? upstream.status : 502, unavailable);
      }
      copySessionCookie(upstream.headers, result);
      return new Response(request.method === "HEAD" ? null : upstream.body, { status: upstream.status, headers: result });
    } catch {
      return errorResponse(request, 503, unavailable);
    }
  },
};
