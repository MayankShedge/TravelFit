# TravelFit · Compact MVP demo

**Illustrative only.** All stops, prices, times, windows and transport below are fictional. One traveller, all times IST. Allow five minutes for the day trip and another five for the weekend. Homepage shortcuts invoke the existing example loaders. Confirm replacement only if you want to discard that editor’s draft. No AI, external maps or populated catalogue required.

## Start locally

Follow the [local setup](../README.md#local-quick-start) and [ordinary API and web commands](../README.md#choose-a-local-server). Open the local app on port 5173. Choose **Explore a demo** for either example or visit `/audit` directly for the editor steps below. The TravelFit logo returns home without a reload. A blank catalogue is expected. The examples live in the editors, independent of catalogue fixtures. Start each scenario with a fresh draft. Use fictional inputs only.

## Demonstrate

1. **Create a draft.** Choose **Four-stop day trip** or **Single day → Custom itinerary**. A blank trip starts with date, departure, return deadline and budget. Use **Load illustrative example** to enter four editable visits. Set budget to **1300**. Under Journeys & expenses choose **Use single** for Outbound travel time and enter **150** minutes. Keep the other example inputs.
2. **Check my trip → Jump to findings.** Even the lowest cost of ₹1,375–1,475 exceeds the cap by ₹75. Cave walk starts at 11:00 and lasts 90 minutes, so the planned exit misses closing by ten minutes. The unknown ticket cutoff remains a separate uncertainty. Delaying this visit cannot fix its late exit.
3. **Optimize my trip.** Leave three mandatory. Make Cave walk optional with 7 points. Set Shared from 06:30 until 19:00 and **Confirm for all journeys**. These fictional fares and times apply throughout. In a real trip, use individual windows if estimates differ. **Preview options** cannot confirm a trip yet. Skipping Cave walk leaves a missing connection.
4. **Add shortcut** from Hill garden to Local museum. Enter 30 minutes, ₹0 and a departure window of 09:00–10:00. Preview again. Exporting now still shows the original four visits. The three-stop trip costs ₹1,150–1,250 including ₹200–300 extras and returns at 18:15–18:45. The original remains editable.
5. **Accept and recheck.** Confirm three visits and the fresh audit notice. The 10:00 departure falls on the inclusive upper bound. The audit only checks submitted assumptions.
6. **Try a repair.** Change the trip departure to 06:35 and recheck. Under **Adjust a visit**, permit a maximum delay of 10 minutes for visit 1. **Suggest repair** proposes 09:05, a five-minute delay. Review the warning, then **Accept suggestion**. The fresh report needs confirmation because leaving at 10:05 exceeds the shortcut window. Do not widen it without evidence.

Reload clears the draft. If throttled, wait the displayed interval before retrying manually. This demonstration uses two optimization requests.

## Evidence and fixed slots

- After step 5, try **06:20** departure and a **₹1,100** cap. Recheck. The outbound quote starts at 06:30. Its duration cannot establish later departures. Only ₹250–350 remains known, with no reliable return projection. Review the preserved ₹400 quote. Confirm it for 06:20 only for this fictional case, then recheck. Restored fares now establish an overrun. A missing quote cannot erase an independent closure or admission overrun.
- For mandatory sequencing, reload and use the original illustrative values. Follow [steps 2–3](DEPLOYMENT.md#hosted-sequencing-acceptance--pending) locally. Grant just the reciprocal first-two swap. Compare missing connections with the fully quoted result. Accept explicitly and look for Cave walk first. Optional selection and reordering are separate.

## Weekend and overnight travel

1. Choose **Overnight weekend** on the landing screen or **2–3 days**, then **Load synthetic weekend example**. Check the trip. The fictional night journey departs 2 January 2027 at 23:30 and arrives 3 January at 06:00–06:30. Its ₹450 fare counts once on departure day.
2. Check daily amounts of ₹600–650 and ₹250–300, whole trip ₹850–950, return 16:00 before 17:00. Change day one's cap to ₹400. Recheck to see a daily conflict despite sufficient whole-trip funds. Set the night to unknown to expose incomplete spending.
3. Reload the example between edits. Rename Lantern Pavilion to clear adjacent journey coverage, or change outbound departure to 16:00 to clear the 18:00 point confirmation. The quote stays editable. Changing the first date requires **Confirm dated assumptions** before submission.
4. For a three-day trip or weekend swap use the [fictional fixtures](DEPLOYMENT.md#fictional-hosted-fixtures) locally. Preview with missing evidence first. After **Accept order and recheck**, verify Moon lake first, the stay unchanged, visits locked again and old alternatives cleared.

## Save the audited revision

Use **Download text report** or **Print / Save as PDF**. Select the browser’s PDF destination if available. Check dates, synthetic label, budget completeness, deadline, projected times, findings and accepted search caveats. The report excludes discarded suggestions. Edit a budget and verify both controls disappear until another successful response. Reload clears the browser draft, not files already saved. Keep personal details out of shared reports.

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
