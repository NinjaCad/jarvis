// Small helpers shared by routers.

// Start a newline-delimited JSON stream response. Returns send(obj) and end().
export function ndjson(res) {
  res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders?.();
  let closed = false;
  res.on("close", () => (closed = true));
  return {
    send(obj) {
      if (!closed) res.write(JSON.stringify(obj) + "\n");
    },
    end() {
      if (!closed) res.end();
    },
    get closed() {
      return closed;
    },
    onClose(fn) {
      res.on("close", fn);
    },
  };
}

export function expandHome(p, homeDir) {
  if (!p) return homeDir;
  if (p === "~") return homeDir;
  if (p.startsWith("~/")) return homeDir + p.slice(1);
  return p;
}
