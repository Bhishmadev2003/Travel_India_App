# TravelAI India

Mobile friendly travel planner for trips in India.

## Features
- Budget, Medium and Luxury categories
- Suggested road route and manual route building on the map
- Stay, food and transport options with editable prices
- Transport ranked by your priorities (cost, speed, comfort)
- Trip cost calculator (total and per person)
- Nearby stay and food search (OpenStreetMap data)
- AI itinerary using OpenAI

## Push to GitHub
    git init
    git add .
    git commit -m "TravelAI India"
    git branch -M main
    git remote add origin https://github.com/<username>/travelai-india.git
    git push -u origin main

## Deploy on Vercel
1. Push this folder to a GitHub repository.
2. In Vercel choose Add New > Project and import the repository.
3. Framework Preset: Other. Leave Build Command and Output Directory empty.
4. Add the environment variable `OPENAI_API_KEY`.
5. Click Deploy. If you change the key later, redeploy.

## Notes
- Prices are rough estimates, not live fares or hotel rates.
- Flight and train distances are based on road distance.
- Public OpenStreetMap, OSRM and Overpass servers are for light use only.
- The `api/plan` endpoint has no login or rate limit. Add one before sharing widely.
