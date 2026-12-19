// Every star in the galaxy. x/z = place on the disc, w/h = pop-up size.
// sim: true marks the decorative stars (their graphs are made up).
export const C = { teal: "#5ee6c8", orange: "#ff8f45", purple: "#a88bfa", pink: "#f46fa6", yellow: "#f4c64a", blue: "#5cb0ff", green: "#67dd8c", white: "#dfe7ea" };

export const STARS = [
  { id: "jarvis", name: "Jarvis", sub: "refresh + system load", color: C.teal, x: 0, z: 0, w: 440, h: 400, core: true },
  { id: "canvas", name: "Canvas", sub: "what's due", color: C.orange, x: -5.3, z: -3.0, w: 430, h: 480 },
  { id: "grades", name: "Grades", sub: "current scores", color: C.orange, x: -7.4, z: -0.6, w: 430, h: 400 },
  { id: "calendar", name: "Calendar", sub: "month + due dates", color: C.yellow, x: -3.1, z: -5.6, w: 460, h: 600 },
  { id: "reminders", name: "Reminders", sub: "apple reminders", color: C.yellow, x: -5.9, z: -5.4, w: 460, h: 480 },
  { id: "clock", name: "Clock", sub: "world time + timer", color: C.teal, x: 0.9, z: -4.5, w: 480, h: 400 },
  { id: "weather", name: "Weather", sub: "forecast", color: C.blue, x: 5.0, z: -6.4, w: 440, h: 560 },
  { id: "flashcards", name: "Flashcards", sub: "my flashcards site", color: C.yellow, x: -7.0, z: 2.3, w: 900, h: 620 },
  { id: "drive", name: "Google Drive", sub: "both accounts", color: C.green, x: -8.6, z: -3.6, w: 560, h: 540 },
  { id: "vault", name: "Vault", sub: "linked notes", color: C.purple, x: -3.7, z: 0.9, w: 840, h: 560 },
  { id: "yt0", name: "Youtube #1", sub: "", color: C.pink, x: 2.6, z: -5.4, w: 450, h: 440, yt: 0 },
  { id: "yt1", name: "Youtube #2", sub: "", color: C.pink, x: 5.9, z: -3.9, w: 450, h: 440, yt: 1 },
  { id: "portfolio", name: "Portfolio", sub: "caedmonjulian.com", color: C.white, x: 7.5, z: -1.2, w: 900, h: 600 },
  { id: "stocks", name: "Stocks", sub: "s&p 500 + watchlist", color: C.green, x: 7.0, z: 1.9, w: 620, h: 560 },
  { id: "markets", name: "Predictions", sub: "polymarket + kalshi", color: C.green, x: 3.9, z: 1.2, w: 800, h: 620 },
  { id: "system", name: "System", sub: "this mac", color: C.blue, x: 4.7, z: 4.5, w: 460, h: 600 },
  { id: "battery", name: "Battery", sub: "power", color: C.green, x: 7.3, z: 4.9, w: 460, h: 560 },
  { id: "claude", name: "Claude Stats", sub: "token usage", color: C.blue, x: 1.3, z: 3.2, w: 460, h: 420 },
  { id: "terminal", name: "Terminal", sub: "zsh", color: C.blue, x: 1.7, z: 5.9, w: 640, h: 420 },
  { id: "workspace", name: "Workspace", sub: "files", color: C.blue, x: -1.9, z: 4.4, w: 520, h: 520 },
  { id: "pulsar", name: "Pulsar", sub: "deep scan", color: C.teal, x: -4.8, z: 5.0, w: 520, h: 380, sim: true },
  { id: "darkmatter", name: "Dark Matter", sub: "lattice", color: C.purple, x: 3.2, z: -2.2, w: 440, h: 420, sim: true },
  { id: "synapse", name: "Synapse", sub: "signal flow", color: C.blue, x: -1.2, z: -2.9, w: 560, h: 400, sim: true },
  { id: "quantum", name: "Quantum Flux", sub: "variance", color: C.orange, x: 0.0, z: -7.2, w: 540, h: 400, sim: true },
  { id: "wormhole", name: "Wormhole", sub: "transit", color: C.pink, x: 9.3, z: 0.4, w: 420, h: 420, sim: true },
];

export const EDGES = [
  ["jarvis", "vault"], ["jarvis", "markets"], ["jarvis", "claude"], ["jarvis", "synapse"], ["jarvis", "darkmatter"],
  ["vault", "canvas"], ["vault", "flashcards"], ["vault", "workspace"], ["vault", "grades"],
  ["canvas", "grades"], ["canvas", "calendar"], ["grades", "flashcards"], ["synapse", "calendar"],
  ["darkmatter", "yt0"], ["yt0", "yt1"], ["yt1", "portfolio"], ["darkmatter", "portfolio"], ["quantum", "yt0"], ["quantum", "calendar"],
  ["markets", "stocks"], ["markets", "system"], ["stocks", "portfolio"], ["stocks", "wormhole"], ["system", "battery"], ["stocks", "battery"], ["reminders", "calendar"], ["reminders", "canvas"], ["clock", "synapse"], ["clock", "quantum"], ["clock", "darkmatter"], ["weather", "yt1"], ["weather", "yt0"],
  ["claude", "system"], ["claude", "terminal"], ["claude", "workspace"], ["terminal", "workspace"], ["terminal", "system"],
  ["drive", "canvas"], ["drive", "grades"], ["pulsar", "workspace"], ["pulsar", "flashcards"],
];
