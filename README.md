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
- Places to Visit: nearby sights with photos (Wikipedia), AI suggested must-see places, and your own places; the route is built through them
- Real train list for every train leg (station codes from OpenStreetMap, trains from IRCTC via RapidAPI or erail.in)
- Photo cards for sights, stays and food places
- Visual budget: estimated cost card, category bars and donut chart
- Blue theme with sidebar on desktop and bottom tab bar on mobile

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
4. Add the environment variable `OPENAI_API_KEY`. Optional: `RAPIDAPI_KEY` (subscribe to the "IRCTC" API by IRCTCAPI on RapidAPI) for official train timings and classes. Without it the app uses the public erail.in list.
5. Click Deploy. If you change the key later, redeploy.

## Notes
- Train data from erail.in is unofficial and can stop working at any time. Use `RAPIDAPI_KEY` for a stable source.
- Stay and food photos are real only when OpenStreetMap has an image for that place; otherwise a sample photo is shown and labelled.
- Images in `img/` are crops of AI-generated mockups, used for decoration and sample photos.
- Prices are rough estimates, not live fares or hotel rates.
- Flight and train distances are based on road distance.
- Public OpenStreetMap, OSRM and Overpass servers are for light use only.
- The `api/plan` endpoint has no login or rate limit. Add one before sharing widely.
