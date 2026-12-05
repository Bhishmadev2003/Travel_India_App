// Serverless function (Vercel). Fetches nearby stays and food places from OpenStreetMap (Overpass).
const SERVERS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter"
];

export default async function handler(req, res) {
  const lat = Number(req.query.lat);
  const lng = Number(req.query.lng);
  if (!req.query.lat || !req.query.lng || !(Math.abs(lat) <= 90) || !(Math.abs(lng) <= 180)) {
    return res.status(400).json({ error: "Invalid location" });
  }
  const around = "(around:6000," + lat + "," + lng + ");";
  const query = '[out:json][timeout:15];' +
    '(nwr["tourism"~"^(hotel|guest_house|hostel|motel|apartment|chalet|camp_site)$"]["name"]' + around +
    'nwr["leisure"="resort"]["name"]' + around + ');out center 80;' +
    'nwr["amenity"~"^(restaurant|cafe|fast_food|food_court|ice_cream)$"]["name"]' + around + 'out center 80;';
  for (const server of SERVERS) {
    try {
      const response = await fetch(server, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": "TravelAI-India/1.0" },
        body: new URLSearchParams({ data: query }).toString(),
        signal: AbortSignal.timeout(18000)
      });
      if (!response.ok) throw new Error("Status " + response.status);
      const data = await response.json();
      if (data.remark && !data.elements.length) throw new Error(data.remark);
      res.setHeader("Cache-Control", "s-maxage=3600");
      return res.status(200).json({ elements: data.elements });
    } catch (error) {
      console.error("Overpass error", server, error.message);
    }
  }
  return res.status(502).json({ error: "Map data servers are busy" });
}
