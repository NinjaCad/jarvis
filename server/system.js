// Live system telemetry for the HUD, read from the Mac itself:
// CPU (total + per core), memory (Activity Monitor style), disk space + I/O,
// network throughput, battery health, top processes, OS/model info.
import { Router } from "express";
import os from "node:os";
import fs from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);
const mac = process.platform === "darwin";
const sh = async (cmd, args, timeout = 4000) => {
  try {
    return (await run(cmd, args, { timeout, maxBuffer: 4 * 1024 * 1024 })).stdout;
  } catch {
    return "";
  }
};

// ---- CPU: total and per-core usage since the last sample ----
let lastCpu = os.cpus();
function cpuSample() {
  const now = os.cpus();
  const per = now.map((c, i) => {
    const p = lastCpu[i]?.times ?? c.times, t = c.times;
    const busy = t.user - p.user + (t.nice - p.nice) + (t.sys - p.sys) + (t.irq - p.irq);
    const total = busy + (t.idle - p.idle);
    return { busy, total };
  });
  lastCpu = now;
  const sum = per.reduce((a, c) => ({ busy: a.busy + c.busy, total: a.total + c.total }), { busy: 0, total: 0 });
  const pct = (x) => (x.total > 0 ? Math.round((x.busy / x.total) * 100) : 0);
  return { total: pct(sum), cores: per.map(pct) };
}

// ---- Memory: like Activity Monitor's "Memory Used" on macOS ----
async function memory() {
  const total = os.totalmem();
  if (mac) {
    const out = await sh("vm_stat", []);
    const page = Number(out.match(/page size of (\d+)/)?.[1] || 16384);
    const get = (k) => Number(out.match(new RegExp(`${k}:\\s+(\\d+)`))?.[1] || 0) * page;
    if (out) {
      const app = get("Anonymous pages") - get("Pages purgeable");
      const wired = get("Pages wired down");
      const compressed = get("Pages occupied by compressor");
      const cached = get("File-backed pages") + get("Pages purgeable");
      const used = Math.max(0, app) + wired + compressed;
      const swapOut = await sh("sysctl", ["-n", "vm.swapusage"]);
      const swapUsed = Number(swapOut.match(/used = ([\d.]+)M/)?.[1] || 0) * 1048576;
      return { total, used, app: Math.max(0, app), wired, compressed, cached, swapUsed };
    }
  }
  // Linux / fallback
  try {
    const mi = await fs.readFile("/proc/meminfo", "utf8");
    const kb = (k) => Number(mi.match(new RegExp(`${k}:\\s+(\\d+)`))?.[1] || 0) * 1024;
    return { total, used: total - kb("MemAvailable"), cached: kb("Cached"), swapUsed: kb("SwapTotal") - kb("SwapFree") };
  } catch {
    return { total, used: total - os.freemem() };
  }
}

// ---- Network throughput (bytes/s) across physical interfaces ----
let lastNet = null;
async function netCounters() {
  if (mac) {
    const out = await sh("netstat", ["-ibn"]);
    let rx = 0, tx = 0;
    for (const line of out.split("\n")) {
      const c = line.trim().split(/\s+/);
      // Name Mtu Network Address Ipkts Ierrs Ibytes Opkts Oerrs Obytes Coll
      if (c.length >= 10 && c[2]?.startsWith("<Link#") && /^(en|bridge|utun|pdp_ip)\d/.test(c[0]) && !c[0].startsWith("utun")) {
        rx += Number(c[6]) || 0;
        tx += Number(c[9]) || 0;
      }
    }
    return { rx, tx };
  }
  try {
    const d = await fs.readFile("/proc/net/dev", "utf8");
    let rx = 0, tx = 0;
    for (const line of d.split("\n").slice(2)) {
      const [name, rest] = line.split(":");
      if (!rest || name.trim() === "lo") continue;
      const c = rest.trim().split(/\s+/).map(Number);
      rx += c[0];
      tx += c[8];
    }
    return { rx, tx };
  } catch {
    return null;
  }
}
async function network() {
  const now = await netCounters();
  const t = Date.now();
  let rate = { down: 0, up: 0 };
  if (now && lastNet) {
    const dt = (t - lastNet.t) / 1000;
    rate = { down: Math.max(0, (now.rx - lastNet.rx) / dt), up: Math.max(0, (now.tx - lastNet.tx) / dt) };
  }
  if (now) lastNet = { ...now, t };
  const ifaces = Object.entries(os.networkInterfaces()).flatMap(([name, a]) =>
    (a || []).filter((x) => x.family === "IPv4" && !x.internal).map((x) => ({ name, address: x.address })),
  );
  return { ...rate, totalDown: now?.rx ?? null, totalUp: now?.tx ?? null, interfaces: ifaces };
}

// ---- Disk space + I/O throughput ----
let lastIo = null;
async function disk() {
  let space = null;
  try {
    const s = await fs.statfs(mac ? "/System/Volumes/Data" : "/");
    space = { total: s.blocks * s.bsize, free: s.bavail * s.bsize };
    space.used = space.total - space.free;
  } catch {}
  let read = null, write = null;
  if (mac) {
    // Cumulative bytes read/written by all block devices since boot.
    const out = await sh("ioreg", ["-c", "IOBlockStorageDriver", "-r", "-w", "0", "-d", "1"]);
    const r = [...out.matchAll(/"Bytes \(Read\)"=(\d+)/g)].reduce((a, m) => a + Number(m[1]), 0);
    const w = [...out.matchAll(/"Bytes \(Write\)"=(\d+)/g)].reduce((a, m) => a + Number(m[1]), 0);
    const t = Date.now();
    if (lastIo && out) {
      const dt = (t - lastIo.t) / 1000;
      read = Math.max(0, (r - lastIo.r) / dt);
      write = Math.max(0, (w - lastIo.w) / dt);
    }
    if (out) lastIo = { r, w, t };
  }
  return { ...space, read, write };
}

// ---- Battery: charge, state, time left, health, cycles ----
let batteryHealth = { at: 0, data: null };
async function battery() {
  if (!mac) return null;
  const out = await sh("pmset", ["-g", "batt"]);
  const m = out.match(/(\d+)%;\s*([^;]+);\s*([^\n]*)/);
  if (!m) return null;
  const remaining = m[3].match(/(\d+:\d+) remaining/)?.[1] || null;
  const source = out.match(/Now drawing from '([^']+)'/)?.[1] || null;
  if (Date.now() - batteryHealth.at > 60_000) {
    const io = await sh("ioreg", ["-rn", "AppleSmartBattery"]);
    const num = (k) => Number(io.match(new RegExp(`"${k}" = (\\d+)`))?.[1]) || null;
    const maxCap = num("AppleRawMaxCapacity") || num("NominalChargeCapacity");
    const design = num("DesignCapacity");
    const tempRaw = num("Temperature");
    batteryHealth = {
      at: Date.now(),
      data: {
        cycles: num("CycleCount"),
        health: maxCap && design ? Math.round((maxCap / design) * 100) : null,
        temperatureC: tempRaw ? Math.round(tempRaw / 10 - 273.15 * (tempRaw > 2000 ? 1 : 0)) : null,
      },
    };
  }
  return { percent: Number(m[1]), state: m[2].trim(), remaining, source, ...batteryHealth.data };
}

// ---- Top processes by CPU ----
async function processes() {
  const args = mac ? ["-Aceo", "pid=,pcpu=,pmem=,rss=,comm=", "-r"] : ["-Aeo", "pid=,pcpu=,pmem=,rss=,comm=", "--sort=-pcpu"];
  const out = await sh("ps", args);
  const rows = out
    .split("\n")
    .map((l) => l.trim().match(/^(\d+)\s+([\d.]+)\s+([\d.]+)\s+(\d+)\s+(.+)$/))
    .filter(Boolean)
    .map((m) => ({ pid: Number(m[1]), cpu: Number(m[2]), mem: Number(m[3]), rss: Number(m[4]) * 1024, name: m[5] }));
  return { count: rows.length, top: rows.slice(0, 7) };
}

// ---- Static-ish info (cached) ----
let info = null;
async function staticInfo() {
  if (info) return info;
  info = {
    hostname: os.hostname(),
    user: os.userInfo().username,
    platform: process.platform,
    arch: os.arch(),
    cpuModel: os.cpus()[0]?.model,
    cores: os.cpus().length,
    osVersion: mac ? `macOS ${(await sh("sw_vers", ["-productVersion"])).trim()}` : `${os.type()} ${os.release()}`,
    model: mac ? (await sh("sysctl", ["-n", "hw.model"])).trim() : null,
  };
  return info;
}

export function systemRouter() {
  const r = Router();
  r.get("/", async (_req, res) => {
    const cpu = cpuSample();
    const [base, mem, net, dsk, batt, procs] = await Promise.all([staticInfo(), memory(), network(), disk(), battery(), processes()]);
    res.json({
      ...base,
      cpu: cpu.total,
      perCore: cpu.cores,
      load: os.loadavg(),
      mem,
      disk: dsk,
      net,
      battery: batt,
      processes: procs,
      uptime: os.uptime(),
      time: Date.now(),
    });
  });
  return r;
}
