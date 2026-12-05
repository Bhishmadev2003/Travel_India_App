# TravelAI India

Mobile friendly travel planner for trips in India.

## Features
- Budget, Medium and Luxury categories
- Suggested road route and manual route building on the map
- Stay, food and transport options with editable prices
- Transport ranked by your priorities (cost, speed, comfort)
- Trip cost calculator (total and per person)
- Nearby hotel search (OpenStreetMap data)
- AI itinerary using Sarvam

## Push to GitHub
    git init
    git add .
    git commit -m "TravelAI India"
    git branch -M main
    git remote add origin https://github.com/<username>/travelai-india.git
    git push -u origin main

## Run
- Static only (including GitHub Pages): `python -m http.server`, then open http://localhost:8000. The AI button shows a basic plan.
- With AI: deploy on Vercel and set the `SARVAM_API_KEY` environment variable. Never commit the key.

## Notes
- Prices are rough estimates, not live fares or hotel rates.
- Flight and train distances are based on road distance.
- Public OpenStreetMap, OSRM and Overpass servers are for light use only.
- The `api/plan` endpoint has no login or rate limit. Add one before sharing widely.
