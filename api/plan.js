// Serverless function (Vercel). The API key stays on the server.
export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Use POST" });
  const key = process.env.OPENAI_API_KEY;
  if (!key) return res.status(500).json({ error: "OPENAI_API_KEY is not set" });
  const trip = JSON.stringify(req.body || {});
  if (trip.length > 4000) return res.status(413).json({ error: "Request too large" });
  try {
    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + key },
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL || "gpt-6.1-terra",
        max_completion_tokens: 4000,
        messages: [
          { role: "developer", content: "You are an India travel planner. Reply in plain English text without markdown. Give a suggested route with stops, a day-wise itinerary, food ideas and money saving tips, ordered by the user's priorities (0-10). Do not invent exact fares or timings." },
          { role: "user", content: trip }
        ]
      })
    });
    const data = await response.json();
    const plan = data?.choices?.[0]?.message?.content;
    if (!response.ok || !plan) {
      const reason = data?.error?.message || "Empty reply";
      console.error("OpenAI error", response.status, reason);
      return res.status(502).json({ error: "OpenAI request failed (" + response.status + ")" });
    }
    return res.status(200).json({ plan });
  } catch (error) {
    return res.status(502).json({ error: "Could not reach OpenAI" });
  }
}
