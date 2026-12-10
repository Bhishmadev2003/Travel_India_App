// Serverless function (Vercel). Lists real trains between the stations nearest to two points.
// Stations: OpenStreetMap (Overpass) railway stations with an Indian Railways station code.
// Trains: RapidAPI "IRCTC" API when RAPIDAPI_KEY is set, otherwise the public erail.in train list.
const OVERPASS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter"
];
const CODE = /^[A-Z]{1,5}$/;

function km(a, b) {
  const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
}
function parsePoint(text) {
  const [lat, lng] = String(text || "").split(",").map(Number);
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !isNaN(lat) && !isNaN(lng) ? { lat, lng } : null;
}

async function overpass(query) {
  for (const server of OVERPASS) {
    try {
      const response = await fetch(server, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": "TravelAI-India/1.0" },
        body: new URLSearchParams({ data: query }).toString(),
        signal: AbortSignal.timeout(15000)
      });
      if (!response.ok) throw new Error("Status " + response.status);
      return (await response.json()).elements || [];
    } catch (error) {
      console.error("Overpass error", server, error.message);
    }
  }
  throw new Error("Map data servers are busy");
}

// Up to 8 stations within 30 km, big stations (Junction, Terminus, Central) first.
async function stationsNear(p) {
  const around = "(around:30000," + p.lat + "," + p.lng + ")";
  const elements = await overpass("[out:json][timeout:15];(nwr[\"railway\"=\"station\"][\"railway:ref\"]" + around +
    ";nwr[\"railway\"=\"station\"][\"ref\"]" + around + ";);out center 80;");
  const seen = new Set();
  return elements.map(e => {
    const t = e.tags || {};
    const code = String(t["railway:ref"] || t.ref || "").trim().toUpperCase();
    const at = { lat: e.lat ?? e.center?.lat, lng: e.lon ?? e.center?.lon };
    return { code, name: t["name:en"] || t.name || code, km: Math.round(km(p, at) * 10) / 10 };
  }).filter(s => CODE.test(s.code) && !seen.has(s.code) && seen.add(s.code))
    .map(s => ({ ...s, big: /junction|jn\b|terminus|central|cantt|main/i.test(s.name) }))
    .sort((a, b) => (b.big - a.big) || a.km - b.km)
    .slice(0, 8)
    .map(({ big, ...s }) => s);
}

async function rapidTrains(from, to, date) {
  const url = "https://irctc1.p.rapidapi.com/api/v3/trainBetweenStations?fromStationCode=" + from + "&toStationCode=" + to + "&dateOfJourney=" + date;
  const response = await fetch(url, {
    headers: { "x-rapidapi-key": process.env.RAPIDAPI_KEY, "x-rapidapi-host": "irctc1.p.rapidapi.com" },
    signal: AbortSignal.timeout(15000)
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new Error("IRCTC API status " + response.status);
  return (Array.isArray(data.data) ? data.data : []).map(t => ({
    number: String(t.train_number || ""), name: String(t.train_name || ""),
    depart: t.from_std || t.from_sta || "", arrive: t.to_sta || t.to_std || "",
    duration: t.duration || "", days: Array.isArray(t.run_days) ? t.run_days.join(" ") : "",
    classes: Array.isArray(t.class_type) ? t.class_type : null
  }));
}

// erail.in returns "~" separated text. Fields are found by pattern so small format changes do not break it.
async function erailTrains(from, to) {
  const url = "https://erail.in/rail/getTrains.aspx?Station_From=" + from + "&Station_To=" + to + "&DataSource=0&Language=0&Cache=true";
  const response = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 TravelAI-India/1.0" }, signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error("erail status " + response.status);
  const text = await response.text();
  const out = [];
  for (const record of text.split("^")) {
    const f = record.split("~").map(x => x.trim()).filter(Boolean);
    const at = f.findIndex(x => /^\d{5}$/.test(x));
    if (at < 0 || !f[at + 1]) continue;
    const times = f.slice(at + 2).filter(x => /^\d{1,2}[.:]\d{2}$/.test(x)).map(x => x.replace(".", ":"));
    out.push({ number: f[at], name: f[at + 1], depart: times[0] || "", arrive: times[1] || "", duration: times[2] ? times[2] + " h" : "", days: "", classes: null });
  }
  const unique = new Map(out.map(t => [t.number, t]));
  return [...unique.values()];
}

async function trainsBetween(from, to, date) {
  if (process.env.RAPIDAPI_KEY) {
    try { return { trains: await rapidTrains(from, to, date), source: "IRCTC (RapidAPI)" }; }
    catch (error) { console.error("RapidAPI error", error.message); }
  }
  return { trains: await erailTrains(from, to), source: "erail.in" };
}

export default async function handler(req, res) {
  const a = parsePoint(req.query.from), b = parsePoint(req.query.to);
  if (!a || !b) return res.status(400).json({ error: "Invalid location" });
  const pick = v => (CODE.test(String(v || "").toUpperCase()) ? String(v).toUpperCase() : "");
  const fromCode = pick(req.query.fromCode), toCode = pick(req.query.toCode);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(req.query.date || "") ? req.query.date : new Date(Date.now() + 864e5).toISOString().slice(0, 10);
  try {
    const [fromStations, toStations] = await Promise.all([stationsNear(a), stationsNear(b)]);
    const base = { fromStations, toStations, from: null, to: null, trains: [], source: "" };
    if (!fromCode && !fromStations.length) return res.status(200).json({ ...base, notice: "No railway station with a code found within 30 km of the start." });
    if (!toCode && !toStations.length) return res.status(200).json({ ...base, notice: "No railway station with a code found within 30 km of the destination." });
    const named = (code, list) => list.find(s => s.code === code) || { code, name: code, km: 0 };
    // Try the chosen pair, or up to 4 pairs of nearby stations until trains are found.
    const pairs = fromCode && toCode ? [[fromCode, toCode]] :
      fromStations.slice(0, 2).flatMap(f => toStations.slice(0, 2).map(t => [f.code, t.code]));
    let last = null;
    for (const [f, t] of pairs) {
      if (f === t) continue;
      try {
        const found = await trainsBetween(f, t, date);
        last = { ...base, ...found, from: named(f, fromStations), to: named(t, toStations) };
        if (found.trains.length) break;
      } catch (error) {
        console.error("Train list error", f, t, error.message);
        last = last || { ...base, from: named(f, fromStations), to: named(t, toStations), notice: "Train data service is not reachable right now. Try again later." };
      }
    }
    res.setHeader("Cache-Control", "s-maxage=21600");
    return res.status(200).json(last || { ...base, notice: "No station pair to search." });
  } catch (error) {
    console.error("Trains error", error.message);
    return res.status(502).json({ error: "Could not load trains: " + error.message });
  }
}
