# A four-stop day on ₹1,300

**Illustrative only.** All stops, prices, times, windows and transport below are fictional. One traveller, one day, IST. Allow about five minutes. No AI, external maps or populated catalogue required.

## Start locally

Use the [one-time setup](../README.md#local-quick-start) first. Start Postgres.app with the migrated development database. From the repository root in terminal A run

```sh
nvm use
unset GROQ_API_KEY TRAVELFIT_GROQ_API_KEY
npm run db:check:dev
NODE_ENV=development TRAVELFIT_PORT=14387 TRAVELFIT_CORS_ORIGIN=http://127.0.0.1:15187 npm start -w @travelfit/api
```

Wait for the API to listen. From the root in terminal B run

```sh
nvm use
cd apps/web
TRAVELFIT_API_ORIGIN=http://127.0.0.1:14387 ../../node_modules/.bin/vite build --outDir tmp/demo91
../../node_modules/.bin/vite preview --outDir tmp/demo91 --host 127.0.0.1 --port 15187 --strictPort
```

This uses the built React client and ordinary development API on separate ports so an existing Vite dev session can stay open. Rebuild after edits. Open http://127.0.0.1:15187. An empty catalogue is expected. Keep the hostname and ports consistent. [Troubleshooting](API.md#startup-troubleshooting). Stop both terminals with Ctrl+C.

## Demonstrate

1. **Create a draft.** Choose **Custom itinerary**. A blank trip starts with date, departure, return deadline and budget. Use **Load illustrative example** to enter four editable visits. Set budget to **1300**. Under Journeys & expenses choose **Use single** for Outbound travel time and enter **150** minutes. Keep the other example inputs.
2. **Check my trip → Jump to findings.** Even the lowest cost of ₹1,375–1,475 exceeds the cap by ₹75. Cave walk starts at 11:00 and lasts 90 minutes, so the planned exit misses closing by ten minutes. The unknown ticket cutoff remains a separate uncertainty. Delaying this visit cannot fix its late exit.
3. **Optimize my trip.** Leave three mandatory. Make Cave walk optional with 7 points. Set Shared from 06:30 until 19:00 and **Confirm for all journeys**. These fictional fares and times apply throughout. In a real trip, use individual windows if estimates differ. **Preview options** cannot confirm a trip yet. Skipping Cave walk leaves a missing connection.
4. **Add shortcut** from Hill garden to Local museum. Enter 30 minutes, ₹0 and a departure window of 09:00–10:00. Preview again. The three-stop trip costs ₹1,150–1,250 including ₹200–300 extras and returns at 18:15–18:45. The original remains editable.
5. **Accept and recheck.** Confirm three visits and the fresh audit notice. The 10:00 departure falls on the inclusive upper bound. The audit only checks submitted assumptions.
6. **Try a repair.** Change the trip departure to 06:35 and recheck. Under **Adjust a visit**, permit a maximum delay of 10 minutes for visit 1. **Suggest repair** proposes 09:05, a five-minute delay. Review the warning, then **Accept suggestion**. The fresh report needs confirmation because leaving at 10:05 exceeds the shortcut window. Do not widen it without evidence.

Reload clears the draft. If throttled, wait the displayed interval before retrying manually. This demonstration uses two optimization requests.

## Product review · 19 December 2026

Engineering walkthrough and Chrome checks only. No participant feedback collected. Impact and effort are estimates. The populated example exposed 59 visible inputs/selects after checking, including defaults and optional fields. This is a measure of screen complexity, not 59 required actions.

| Friction | Impact / effort | External dependency | Disposition |
|---|---|---|---|
| Blank catalogue can look like a dead end | High / small | None | Added directions to the fictional custom example |
| Findings below adjustment controls require long mobile scrolling | High / small | None | Added a keyboard-focusable jump to findings and guidance on delaying versus skipping |
| A time window can be mistaken for arrival or visit hours | High / small | None | Clarified departure, shared coverage and individual overrides |
| Five journeys plus shortcuts need direction-specific time and fare inputs | High / large | Gate, route, fare and date evidence | Keep selective prompts. Test evidence-backed assistance later |
| Long repeated visit forms and cutoff terminology | High / medium | None for presentation | Observe mobile completion before collapsing fields. Preserve unknown versus no restriction |
| Shared confirmation and fresh recheck can feel repetitive | Medium / small | None | Retain both. One attests applicability, the other validates a changed trip. Test comprehension first |
| Users may interpret a successful check as verified travel advice | High / medium | Verified sources for stronger claims | Keep assumption warnings. Ask participants what remains uncertain |

Use the separate [participant card](USABILITY.md) before showing anyone the walkthrough.
