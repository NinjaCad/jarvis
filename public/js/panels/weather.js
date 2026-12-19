// Weather star: current conditions, next 24 hours, 7 days (Open-Meteo).
const CODE = (c) => (c === 0 ? ["Clear", "☀"] : c <= 2 ? ["Partly cloudy", "⛅"] : c === 3 ? ["Cloudy", "☁"] : c <= 48 ? ["Fog", "≋"] : c <= 57 ? ["Drizzle", "☂"] : c <= 67 ? ["Rain", "☂"] : c <= 77 ? ["Snow", "❄"] : c <= 82 ? ["Showers", "☂"] : c <= 86 ? ["Snow showers", "❄"] : ["Thunderstorms", "⚡"]);
export default {
  mount(el, { api, esc, frame, meta, toast, bus, onRefresh }) {
    const { body, tools } = frame(el, "", `<button id="wx-change">Change city</button><button class="re">↻ Refresh</button>`);
    let place = null;
    function pick() {
      body.innerHTML = `<form class="inline" id="wx-f"><input placeholder="your city" aria-label="Your city" /><button>Search</button></form><div id="wx-r"></div>`;
      body.querySelector("#wx-f").onsubmit = async (e) => {
        e.preventDefault();
        const q = e.target.querySelector("input").value.trim(), out = body.querySelector("#wx-r");
        if (!q) return;
        try {
          const r = await api(`/api/int/weather/places?q=${encodeURIComponent(q)}`);
          out.innerHTML = r.map((p, i) => `<button class="wide" data-i="${i}">${esc(p.name)}</button>`).join("") || `<div class="muted">No match. Try just the city name.</div>`;
          out.querySelectorAll("[data-i]").forEach((b) => (b.onclick = () => { place = r[b.dataset.i]; api("/api/brain/store/weather", { method: "PUT", body: { value: place } }).catch((er) => toast(er.message)); load(); }));
        } catch (er) { toast(er.message); }
      };
    }
    async function load() {
      if (!place) return pick();
      try {
        const d = await api(`/api/int/weather/now?lat=${place.lat}&lon=${place.lon}&us=${place.us ? 1 : 0}`), c = d.current, [label, icon] = CODE(c.weather_code), t = d.hourly.temperature_2m, lo = Math.min(...t), k = Math.max(...t) - lo || 1;
        const min = Math.min(...d.daily.temperature_2m_min), span = Math.max(...d.daily.temperature_2m_max) - min || 1, time = (s) => new Date(s).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
        body.innerHTML = `<div class="wx"><b>${Math.round(c.temperature_2m)}°</b><div><span>${icon} ${label}</span><small>${esc(place.name)}</small><small>Feels ${Math.round(c.apparent_temperature)}° · wind ${Math.round(c.wind_speed_10m)} ${place.us ? "mph" : "km/h"} · humidity ${c.relative_humidity_2m}%</small></div></div>
          <div class="section-lbl">Next 24 hours</div><div class="hours"><svg viewBox="0 0 600 70" preserveAspectRatio="none">${d.hourly.precipitation_probability.map((p, i) => `<rect x="${i * 25 + 2}" width="21" y="${70 - p * 0.7}" height="${p * 0.7}"/>`).join("")}<polyline points="${t.map((v, i) => `${i * 26},${60 - ((v - lo) / k) * 50}`).join(" ")}"/></svg></div>
          <div class="axis"><span>now ${Math.round(t[0])}°</span><span>line: temperature, bars: chance of rain</span><span>+24h ${Math.round(t.at(-1))}°</span></div>
          <div class="section-lbl">7 days</div>${d.daily.time.map((x, i) => { const a = d.daily.temperature_2m_min[i], b = d.daily.temperature_2m_max[i]; return `<div class="wx-d"><span>${i ? new Date(x + "T12:00").toLocaleDateString([], { weekday: "short" }) : "Today"}</span><em title="${CODE(d.daily.weather_code[i])[0]}">${CODE(d.daily.weather_code[i])[1]}</em><small>${d.daily.precipitation_probability_max[i] ?? 0}%</small><span>${Math.round(a)}°</span><div><i style="left:${((a - min) / span) * 100}%;width:${((b - a) / span) * 100}%"></i></div><span>${Math.round(b)}°</span></div>`; }).join("")}
          <div class="foot">Sunrise ${time(d.daily.sunrise[0])}, sunset ${time(d.daily.sunset[0])}. Data: Open-Meteo.</div>`;
        meta("weather", `${Math.round(c.temperature_2m)}° ${icon}`);
        bus.emit("weather", { temp: Math.round(c.temperature_2m), label, hi: Math.round(d.daily.temperature_2m_max[0]), lo: Math.round(d.daily.temperature_2m_min[0]) });
      } catch (e) { body.innerHTML = `<div class="int-empty amber">${esc(e.message)}</div>`; }
    }
    tools.querySelector("#wx-change").onclick = pick;
    tools.querySelector(".re").onclick = load;
    meta("weather", "set city");
    api("/api/brain/store/weather").then((d) => (place = d.value)).catch(() => {}).finally(load);
    onRefresh(() => place && load());
  },
};
