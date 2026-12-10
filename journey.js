"use strict";
// Full journey view. Uses helpers from app.js.
function mapSearch(query, text) {
  return link("https://www.google.com/maps/search/" + encodeURIComponent(query), text);
}
function renderJourney(j) {
  const text = v => escapeHtml(v || "");
  const steps = j.steps.map((s, i) => {
    const road = /train|flight/i.test(s.mode || "") ? "transit" : "driving";
    const maps = "https://www.google.com/maps/dir/?api=1&origin=" + encodeURIComponent(s.from || "") +
      "&destination=" + encodeURIComponent(s.to || "") + "&travelmode=" + road;
    const check = /train/i.test(s.mode || "") ? link("https://www.irctc.co.in/", "Check trains on IRCTC") :
      /bus/i.test(s.mode || "") ? link("https://www.redbus.in/", "Check buses") :
      /flight/i.test(s.mode || "") ? link("https://www.google.com/travel/flights", "Check flights") : "";
    return '<div class="step"><b>' + (i + 1) + ". " + text(s.from) + " &rarr; " + text(s.to) + '</b><span class="badge">' + text(s.mode) + "</span>" +
      (s.service ? "<p>Suggested service: " + text(s.service) + " (verify)</p>" : "") +
      "<p>" + text(s.duration) + "</p>" + (Number(s.approxCostPerPerson) > 0 ? "<p><b>AI estimate:</b> " + rs(Number(s.approxCostPerPerson)) + " per person, " + rs(Number(s.approxCostPerPerson) * people()) + " for " + people() + "</p>" : "") + "<p>" + text(s.details) + '</p><div class="links">' + link(maps, "Directions") + check + "</div></div>";
  }).join("");
  const meal = (label, m, city) => {
    if (!m || !(m.name || m.area)) return "";
    const what = m.name || "Food in " + m.area;
    return "<p><b>" + label + ":</b> " + mapSearch((m.name || "restaurants " + m.area) + " " + city, what) +
      (m.name && m.area ? " (" + text(m.area) + ")" : "") + "</p>";
  };
  const days = j.days.map(d => {
    const city = d.city || "";
    const transit = /transit/i.test(d.stayArea || "");
    const stay = !(d.stayName || d.stayArea) ? "" : "<p><b>Stay:</b> " + (transit ? text(d.stayArea) :
      mapSearch((d.stayName || "hotels " + d.stayArea) + " " + city, d.stayName || "Hotels in " + d.stayArea) +
      (d.stayName && d.stayArea ? " (" + text(d.stayArea) + ")" : "")) + "</p>";
    return '<div class="step"><b>Day ' + text(String(d.day)) + ": " + text(city) + "</b><p>" + text(d.plan) + "</p>" + stay +
      meal("Breakfast", d.breakfast, city) + meal("Lunch", d.lunch, city) + meal("Dinner", d.dinner, city) + "</div>";
  }).join("");
  const warnings = (j.warnings || []).filter(Boolean).map(w => "<li>" + text(w) + "</li>").join("");
  return "<p>" + text(j.summary) + "</p>" + (warnings ? '<ul class="warn">' + warnings + "</ul>" : "") +
    "<h3>How to travel</h3>" + steps + (j.steps.some(s => Number(s.approxCostPerPerson) > 0) ? "<p><b>Outward travel (AI estimate): " +
      rs(j.steps.reduce((a, s) => a + (Number(s.approxCostPerPerson) || 0), 0) * people()) + " for " + people() + " person(s)</b>. Steps without an estimate are not included.</p>" : "") + "<h3>Day by day: stay and food</h3>" + days +
    (j.returnNote ? "<h3>Return</h3><p>" + text(j.returnNote) + "</p>" : "") +
    '<p class="note">AI suggestions. Trains, availability, timings and places are not verified. Confirm before booking.</p>';
}
$("journeyBtn").onclick = e => busy(e.target, async () => {
  if (!state.legs.length) throw new Error("Plan a route first.");
  const trip = tripData();
  $("journey").innerHTML = '<p class="note">Building your journey. This can take up to a minute...</p>';
  try {
    const data = await getJson("api/journey", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(trip) });
    $("journey").innerHTML = '<p class="note">Made for: ' + escapeHtml(trip.route.join(" > ")) + ", " + escapeHtml(trip.category) +
      ", " + trip.days + " day(s). Generate again after any change.</p>" + renderJourney(data.journey);
  } catch (err) {
    $("journey").innerHTML = '<p class="note">Could not get full details: ' + escapeHtml(err.message) + "</p>";
  }
});

// ---------- Detailed cost ----------
function costRow(cells, tag) {
  return "<tr>" + cells.map(c => "<" + (tag || "td") + ">" + escapeHtml(c) + "</" + (tag || "td") + ">").join("") + "</tr>";
}
function costTable(head, rows) {
  return '<div class="scroll"><table class="detail">' + costRow(head, "th") + rows.map(r => costRow(r)).join("") + "</table></div>";
}
function costDetails() {
  const r = calculate();
  const round = $("roundTrip").checked;
  const nights = r.days - 1, rooms = Math.ceil(r.people / r.stay.sleeps), buffer = 1 + num("buffer") / 100;

  const travel = r.legs.map(x => {
    const m = x.mode, units = m.seats ? Math.ceil(r.people / m.seats) : r.people;
    const each = Math.max(m.rate * m.km, m.min);
    return [x.leg.from.name + " to " + x.leg.to.name, m.group + " " + m.name,
      (m.rate * m.km < m.min ? "Minimum " + rs(m.min) : Math.round(m.km) + " km x Rs " + m.rate) +
      " x " + units + (m.seats ? " vehicle(s)" : " person(s)"), rs(each * units), x.times > 1 ? rs(each * units) : "-", rs(m.cost * x.times)];
  });
  // Main legs: going on day 1, return on the last day. Sightseeing legs: day 2 (or day 1 for a one day trip).
  const mainOneWay = r.legs.filter(x => !x.leg.local).reduce((a, x) => a + x.mode.cost, 0);
  const localTravel = r.legs.filter(x => x.leg.local).reduce((a, x) => a + x.mode.cost, 0);

  const stayTotal = priceOf(r.stay) * rooms * nights;
  const foodTotal = priceOf(r.food) * r.people * r.days;
  const localTotal = num("local") * r.days;
  const activityTotal = num("activity") * r.people * r.days;
  const other = [
    ["Stay: " + r.stay.name, rs(priceOf(r.stay)) + " x " + rooms + " room(s) x " + nights + " night(s)", rs(stayTotal)],
    ["Food: " + r.food.name, rs(priceOf(r.food)) + " x " + r.people + " person(s) x " + r.days + " day(s)", rs(foodTotal)],
    ["Local travel", rs(num("local")) + " x " + r.days + " day(s)", rs(localTotal)],
    ["Activities", rs(num("activity")) + " x " + r.people + " person(s) x " + r.days + " day(s)", rs(activityTotal)],
    ["Buffer", num("buffer") + "% of all costs", rs(r.total - r.total / buffer)]];

  const daily = [];
  for (let d = 1; d <= r.days; d++) {
    let move = 0;
    if (d === 1) move += mainOneWay;
    if (round && d === r.days) move += mainOneWay;
    if (d === Math.min(2, r.days)) move += localTravel;
    const stay = d <= nights ? priceOf(r.stay) * rooms : 0;
    const food = priceOf(r.food) * r.people;
    const extra = num("local") + num("activity") * r.people;
    daily.push(["Day " + d, rs(move), rs(stay), rs(food), rs(extra), rs((move + stay + food + extra) * buffer)]);
  }

  return "<h3>Transport, leg by leg</h3>" +
    (travel.length ? costTable(["Route", "Transport", "Calculation (one way)", "Going", "Return", "Total"], travel) : '<p class="note">Plan a route first.</p>') +
    "<h3>Stay, food and other costs</h3>" + costTable(["Item", "Calculation", "Total"], other) +
    "<h3>Day by day spending</h3>" + costTable(["Day", "Transport", "Stay", "Food", "Local and activities", "Total with buffer"], daily) +
    '<p class="note">Grand total ' + rs(r.total) + " | " + rs(r.perPerson) + " per person. These are estimates, not live prices.</p>";
}
const baseRenderBudget = renderBudget;
renderBudget = function () {
  baseRenderBudget();
  $("breakdown").innerHTML = costDetails();
};
