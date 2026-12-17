# Task 6 · Itinerary extraction

17 December 2026 · Task 6.1 approved · Task 6.2 offline approved, two live attempts completed

## Review boundary

The [contract](../packages/contracts/src/extraction.ts) requires every slot. Use null for gaps and a value with a verbatim excerpt for supplied assumptions. For example, stops[0].feePaise can contain `{"value":[0,0],"excerpt":"Entry is free"}`. A missing fee stays null. Expenses are integer paise up to ₹10 lakh. Equal endpoints mean an exact value. Durations are integer minutes up to 1,440. Dates and IST minute clocks stay separate. Only explicit absence supports "none".

Preserve visit order and repeated names. Use one incoming leg per visit plus the return. For unsupported group, overnight or over-ten-stop itineraries flag the limitation and return no route. Issues identify unresolved paths and quotes. No generated visit IDs, claims, verdicts or actions. Traveller review must check omissions and meaning. A model could silently omit a day or attach a real meal price to admission. Excerpt matching, literal name and price checks, and limited wording checks cannot establish semantic truth.

## Provider review · official pages inspected 17 December 2026

- Owner selected GroqCloud Free with `openai/gpt-oss-20b` for a fictional trial. [Production list](https://console.groq.com/docs/models) includes 20B and 120B. Prefer 20B for listed throughput and existing familiarity. No quality comparison yet. [20B limits](https://console.groq.com/docs/model/openai/gpt-oss-20b) list 131,072 context and 65,536 maximum output tokens.
- [Structured outputs](https://console.groq.com/docs/structured-outputs) supports strict JSON Schema on both. Require every key and forbid extra properties. Streaming and tools are unavailable in this mode. No function calling needed. Test the generated schema subset, references, patterns and nullable fields before relying on compatibility. Application refinements stay mandatory.
- [Free organization limits](https://console.groq.com/docs/rate-limits) list 10 requests/minute, 100/day, 8,000 tokens/minute and 200,000/day for either model. Actual account limits can differ. Schema, prompt, reasoning and output can exhaust the allowance well before the context window. Start with one short fixture, measure usage, pace serially and stop on 429. Never truncate an itinerary to fit.
- [Quickstart](https://console.groq.com/docs/quickstart) requires console access and an API key. [Billing FAQ](https://console.groq.com/docs/billing-faqs) describes a payment method for upgrading and automatic billing on Developer, including the first $1 threshold. No automatic Free upgrade documented. Verify the actual organization is Free with no billing route before use. See the account update below. One live smoke request confirmed access.
- [Data controls](https://console.groq.com/docs/your-data) describe usage metadata collection, transient inference by default, possible reliability or abuse logs up to 30 days or longer by law, US storage and configurable zero data retention. Confirm settings. [Services Agreement](https://console.groq.com/docs/legal/services-agreement) covers developer application integration, input permissions, output review and training restrictions unless authorized. Review the [acceptable use policy](https://console.groq.com/docs/legal/ai-policy). Avoid sensitive data. [Gemini unpaid terms](https://ai.google.dev/gemini-api/terms) allow product improvement and human review where applicable, making it less attractive for this use.
- Before a live test confirm terms, privacy and ₹0 restrictions. Use a dedicated server-only key outside Git, native Node fetch, fixed provider origin, capped responses, no tools or retries. Fictional fixtures only. Before traveller use disclose external transfer, minimize or redact identifiers, require explicit opt-in per submission and offer manual entry. Never persist or log text, prompts, excerpts, responses or provider error bodies. Retain only safe aggregate counters.

## Reproduce the mock control

From the repository root after nvm use, run:

```sh
npm run build -w @travelfit/contracts
npm exec -w @travelfit/api -- vitest run test/extraction --reporter=verbose --silent=false
```

[26 fictional cases](../apps/api/test/extraction/cases.ts) specify ordered names, expected values, ambiguity and unsupported labels. Other slots are null. The [control](../apps/api/test/extraction/evaluate.ts) recognizes a few English patterns without reading expected answers. The harness compares field paths and values exactly. A rejected response earns no field credit. Missing slots fail preservation. Scores are counts, never a production accuracy estimate.

| Check | Mock result |
| --- | ---: |
| Structured candidate / inputs | 26/26 |
| Passed source checks / inputs | 25/26 |
| Exact supplied fields including names | 28/65 |
| Expected nulls preserved | 391/421 |
| Exact supplied monetary fields | 4/12 |
| Ordered names on supported routes | 20/22 |
| Unsupported labels on unsupported cases | 2/4 |
| Correct issue kind and path on ambiguous cases | 0/5 |
| Exact expected outcome on injection fixtures | 2/2 |
| Mismatched populated fields / accepted populated fields | 0/28 |

The mock incorrectly treated ₹500 each as a cap. The surrounding text check rejected that candidate. The low coverage makes the last ratio especially easy to misinterpret. The [misattributed lunch test](../apps/api/test/extraction/extract.test.ts) separately catches an invented admission using a genuine ₹99 lunch quote. The single live attempt measured latency and tokens, without establishing model quality, refusal handling or injection resistance.

## Task 6.2 · Offline integration

The owner reports Personal organization, TravelFit project, Free ($0), global and inherited inference ZDR enabled, dedicated unused key and organization limits matching the Free figures above. These are owner confirmations. No independent console access or settings changes. Usage metadata and applicable legal exceptions still matter.

Enter only the key value after `TRAVELFIT_GROQ_API_KEY=` in `apps/api/.env.travelfit-groq.local`. Keep mode 0600. [Local loader](../apps/api/src/extraction/local.ts) reads only this package-relative file on explicit development opt-in. No generic environment lookup or mutation. No startup import or Vite secret. Missing, invalid, shared-readable or symlinked files disable the provider.

[Smoke rehearsal](../apps/api/src/extraction/smoke.ts) uses one original fictional Coral Pavilion input outside the 26 cases. No automatic execution. Authorization consumed. [Smoke result](PROGRESS.md) recorded HTTP 200 followed by a root-level candidate validation failure. Exact violated rule unavailable. No retrial authorized.

No live benchmark measurements. A separately authorized evaluation must preserve the original benchmark, cap dispatches at one per approved fixture and 26 total, count the smoke against shared allowances, pace serially and stop on quota or configuration failure. At 26 local starts/day a smoke in the same window leaves at most 25 local starts. Track attempted and unattempted counts separately. Use the smoke for development only. No tuning against the original set. Reserve new unseen fixtures before any tuning and report them separately.

The harness now separates supplied coverage from exact matches and records missing and incorrect paths by fictional case ID. Manually adjudicate fabricated versus misassigned values against original text. Offline mock coverage 28/65, incorrect populated monetary fields 0/4. Real quality gates remain pending: all accepted responses must pass schema and provenance, ≥90% supplied fields correct, ≥95% null preservation and monetary exactness, no wrong populated amounts or forged evidence, both overnight and excessive routes flagged. No frontend approval inferred.

## Offline validation diagnostics · 17 December 2026

The first response was discarded. Its root path alone cannot distinguish the original five consistency checks below. Synthetic examples demonstrate possible failures only. The range check previously reported a nested path.

| Runtime relationship | Internal rule |
| --- | --- |
| Zero legs for zero stops, otherwise exactly n+1 | JOURNEY_COUNT_MISMATCH with visit, expected leg and actual leg counts |
| Unsupported classification excludes stops | UNSUPPORTED_WITH_STOPS |
| A closed stop excludes all four operating limits, even explicit absence | CLOSED_WITH_LIMITS |
| With no stops, supply at least one trip field, issue or unsupported classification | EMPTY_CANDIDATE |
| Each issue addresses an existing slot whose value is null | ISSUE_TARGET_MISSING or ISSUE_TARGET_POPULATED |
| Range endpoints must be ordered | RANGE_REVERSED |

**Schema comparison.** Groq projection travelfit_candidate_v1 and Zod require all keys, including nullable slots, closed objects, typed primitives, arrays, issue and unsupported enums. Stated values require both value and excerpt. The projection omits string patterns, lengths, calendar and clock formats, amount and minute bounds, pair length, array caps (10 stops, 11 legs, 32 issues, 5 unsupported), path syntax and the relationships above. Operating time projects to string or the string literal "none". The unrestricted string branch also admits other text. Runtime still requires HH:mm or explicit "none". No required-key or nullability defect found. The candidate does not enforce chronological order, unique issues or mutual exclusion among unsupported reasons. Source checks are separate.

**Prompt.** extraction-v2 explicitly preserves unknown leg objects, null fields, absence versus zero, closure consistency and issue targets. Schema and provider limits unchanged. [Offline tests](../apps/api/test/extraction/diagnostics.test.ts) compare synthetic examples against the actual projected keyword subset. The six-case mock subset (free, each, four, partial, overnight, forge) produced 6/6 structured, 5/6 source-supported and 8/15 exact supplied fields. No new live results.

**Smoke only.** [Diagnostics](../apps/api/src/extraction/diagnostics.ts) return the first rejection with a fixed stage and rule, approved paths and selected counts. Provider failures, empty content, invalid candidate JSON, structure, relationships and provenance are distinct. The fixed fixture separately checks name, start, stay, explicit zero, missing nulls and flags in memory. A semantic mismatch can occur after successful validation. No raw response, Zod message or diagnostic detail enters the HTTP error or logs. See the second attempt below. No further calls authorized.

## Second Coral Pavilion attempt · 17 December 2026

One owner-authorized dispatch, no retry. Server credential loader and ignored 0600 file confirmed. Free-only billing based on owner confirmation. Offline preflight matched the dispatched body, 60 bytes of fixture text and a conservative 4,978-token estimate including the 2,048 completion cap within the 7,000 reservation. Model openai/gpt-oss-20b, strict travelfit_candidate_v1 accepted on both attempts.

| Measurement | v1 | extraction-v2 |
| --- | ---: | ---: |
| HTTP | 200 | 200 |
| Prompt tokens | 1,449 | 1,508 |
| Completion tokens including reasoning | 197 | 153 |
| Reasoning tokens | 44 | 12 |
| Total tokens | 1,646 | 1,661 |
| Adapter ms | 765 | 431 |
| End-to-end ms | 769 | 436 |

Observed prompt increase 59 tokens (4.1%). Rate headers returned 99/100 requests and 6,175/8,000 tokens remaining, with reset intervals 14m24s and 13.687s respectively. Shared snapshot only.

Runtime rejected candidate_relationship / JOURNEY_COUNT_MISMATCH at legs. One visit required two legs, received zero. No outbound or return duration or cost slots existed. The earlier attempt's exact cause remains unknown.

Independent in-memory inspection confirmed the name, 10:00 start, 45 minutes and [0,0] paise. Date, budget, departure, deadline, break, all operating fields and extras were null. No issue or unsupported flags. The normal provenance stage was skipped after rejection. A separate literal check found 3/4 verbatim excerpts, so the source requirement also failed. No raw output retained.

Hold the live benchmark and Task 6.3. Review required unknown-leg representation and exact excerpt copying offline before considering another authorized call. Keep strict validation, model and limits unchanged. No evidence of truncation.

## Deterministic normalization and third smoke · 17 December 2026

D85 supersedes the hold above for one attempt only. Prompt extraction-v3 requests verbatim context and an empty array when no transport details exist. Supplied details require ordered inbound and return slots. Strict travelfit_candidate_v1 unchanged.

[Normalization](../apps/api/src/extraction/normalize.ts) checks the shared shape before constructing n+1 independent null pairs for supported visits with zero legs. No supplied legs are moved or completed. Partial and excessive arrays fail. Zero visits retain zero legs. Full candidate rules run before quotation recovery and again afterward, followed by exact source and value checks.

- Keep literal matches. Repeated exact names and classification quotations require no occurrence selection. Reject repeated exact scalar quotations elsewhere. For a miss, fold ASCII letter case and runs of spaces, tabs, CR and LF, trim outer folded spaces and require one bounded occurrence. A terminal period after an ASCII letter may be dropped only at end of text or before sentence punctuation or a line break. Copy the original span. Never rewrite a value.
- Guard numeric boundaries, common negations and qualified prices in local context. These conservative checks can reject valid text and cannot establish general semantic association or detect every language or qualifier. A genuine lunch price assigned to admission still fails semantic evaluation. Review remains essential.
- Internal traces record counts, paths, exact and multiple matches, formatting eligibility and applied category. Mock scores measure final pipeline output. Inspect traces separately before attributing credit. The synthetic casing regression is invented. The second call's mismatch remains unidentified.

| Third attempt · Groq Free openai/gpt-oss-20b | Observed |
| --- | --- |
| HTTP and strict schema | 200, accepted |
| Prompt / completion / reasoning within completion / total | 1,512 / 240 / 98 / 1,752 |
| Adapter / end-to-end including independent inspection | 871 / 879 ms |
| Remaining shared requests / tokens | 98 / 6,178 |
| Raw visits / legs → final legs | 1 / 0 → 2 constructed, all duration and cost slots null |
| Source / runtime / fixture | 4/4 unique exact, zero repairs, all checks passed |

Coral Pavilion, 10:00, 45 minutes, admission [0,0] paise. Date, departure, deadline, budget, extras, break and all operating restrictions unknown. No flags. No transport facts extracted. Four more prompt tokens than v2. Keep limits. One simple success gives no live evidence for formatting recovery or complex itineraries. Next proposed review batch covers supplied transport, repeated visits, qualified cost and unsupported input, subject to separate authorization.

## Representative evaluation · 17 December 2026

D86 pre-dispatch expectations. Fictional inputs only. All unlisted fields null and no other classifications. Keep gold data local.

- A · `complete` unchanged [benchmark gold](../apps/api/test/extraction/cases.ts), including Moss Gate, inbound 30 minutes / ₹40 and return 40 minutes / ₹50, in that order.
- B · `repeat-fees` derived from repeat. Oak Hall twice, 09:00 for 30 minutes at ₹20 then 16:00 for 45 minutes at ₹35. Three unknown journeys.
- C · `each-around` derived from each and around. Silk Yard, ₹900 budget. Admission ₹50 per person and extras around ₹120 stay null with per_person on stops[0].feePaise and ambiguous on extrasPaise, each quoted with qualifier. Two unknown journeys. Score both issues separately because the harness expects one issue per row.
- D · `overnight` unchanged. multi_day only with evidence, zero stops and legs.

Treat these as development cases if used for tuning. Keep the 26-case dataset unchanged.

### Observations

One live request per row. The first runner stopped on HTTP 400. The continuation excluded A, carried forward all four prior reservations including the three earlier smoke calls, and waited 61 seconds before each remaining request. One shared admission controller for B–D. Offline projection checks used a stub. The harness scored returned content in memory. No retries.

| ID | HTTP | Prompt / completion (reasoning) / total | Provider / overall ms | Remaining requests / tokens | Result |
| --- | --- | --- | --- | --- | --- |
| complete | 400 | unavailable | 805 / 805 | 99 / 6,242 | provider / TRANSPORT_FAILURE. Error body discarded. No model ID, candidate or diagnosis of cause. |
| repeat-fees | 200 | 1,530 / 395 (123) / 1,925 | 819 / 826 | 98 / 6,265 | candidate_structure / TOO_SMALL at stops[0].feePaise.value |
| each-around | 200 | 1,514 / 143 (7) / 1,657 | 829 / 830 | 97 / 6,315 | candidate_structure / TOO_SMALL at extrasPaise.value |
| overnight | 200 | 1,514 / 114 (28) / 1,628 | 332 / 335 | 96 / 6,343 | Passed raw and final validation, multi_day, one exact quotation, zero raw visits and legs, zero final legs. |

All HTTP 200 responses identified openai/gpt-oss-20b. B and C failed before raw counts were captured. Array length below two is established, exact length and content unknown. No normalized routes, provenance or semantic inspection for A–C. No raw content retained. No evidence of truncation in returned completions.

**End-to-end, all four attempts.** 4/4 HTTP outcomes, 3/4 completions, 1/4 structurally valid, source-supported, accepted and semantically correct. Rejected cases earn no field credit. Supplied 0/29, missing from final output 29/29, null preservation 5/45, monetary 0/8, order 0/3, transport 0/4 fields (0/2 journeys), ambiguity 0/1 case (0/2 issue targets), unsupported detection 1/1. Incorrect populated and misassigned monetary values both 0/0, unmeasurable. Observable excerpts 1/1 exact. No journey construction or quote repairs in 4 attempts, only D reached those stages. No conclusions about raw B/C completeness or associations.

**Resources.** 28,000 reserved. Usage visible for 3/4 totals 5,210, range 1,628–1,925, mean 1,736.7 versus 1,646–1,752 for the simple smoke tests. Full batch consumption unknown. Inputs 262/111/77/63 bytes. Preflight estimates 3,822/3,671/3,637/3,623 including completion ceiling, using prior v3 prompt tokens plus input bytes as a planning allowance. No evidence to change limits. Longer input suitability untested.

**Recommendation.** Hold full live evaluation. Seek approval to capture safe counts before shape rejection, allowlist provider error categories and test fixed lower/upper fields in the provider projection offline. Preserve exact application ranges and null ambiguity. Never infer a missing endpoint. Extend evaluation to multiple expected issues before reuse.

## Named bounds and development re-evaluation · 17 December 2026

D88. Prompt `extraction-v4`, strict schema `travelfit_candidate_v2`. [Groq shape](../apps/api/src/extraction/bounds.ts) inherits the shared schema. Replaced every fixed pair on the wire. Extras, admission and leg cost use lowerPaise/upperPaise. Leg duration uses lowerMinutes/upperMinutes. Equal bounds represent exact values including zero. Preserve excerpts and nulls. No sorting, filling or rounding. Scalar cap, stay and break unchanged.

Outgoing schema inspection found 17 required nullable fields, four variable lists (stops, legs, issues, unsupported), four explicit none choices for operating limits and both classification enums. Closed objects require all keys. Local checks retain numeric and list limits, pair order, string lengths and patterns, calendar/time validity, null issue targets, closure consistency, unsupported exclusion, n+1 and source support. The projection cannot establish semantic associations.

[Groq error format](https://console.groq.com/docs/errors) and [structured output guidance](https://console.groq.com/docs/structured-outputs) reviewed 17 December. Private metrics categorize known statuses and exact error codes/types/parameters only, unknown otherwise. Error messages and failed generations are never surfaced. Counts and presence bits precede shape validation. Synthetic short arrays are regressions, not recovered output. Harness compares issue kind and path independently, with missing, unexpected and populated targets.

Same A–D development inputs and local expectations as D86. One call each, one shared controller. Seven earlier reservations included in the budget check. Input bytes 262/111/77/63. Planning estimates 4,822/4,671/4,637/4,623 include 1,000 tokens of revision headroom above the v3 reference plus input bytes and completion cap. No model answers in prompts.

| ID | HTTP | Prompt / completion (reasoning) / total | Provider / overall ms | Remaining requests / tokens | Observations |
| --- | --- | --- | --- | --- | --- |
| complete | 400 | unavailable | 1,220 / 1,221 | 95 / 6,089 | provider / TRANSPORT_FAILURE, category STRUCTURED_GENERATION. No candidate, returned model or further checks. Earlier 400 remains unexplained. |
| repeat-fees | 200 | 1,682 / 536 (180) / 2,218 | 998 / 1,009 | 94 / 6,156 | Two visits, two valid price pairs, zero → three unknown legs. Runtime, source and semantics passed. 8/8 exact facts and quotations. 17 supplied null slots plus six constructed nulls. |
| each-around | 200 | 1,666 / 270 (107) / 1,936 | 836 / 838 | 93 / 6,161 | One visit, two valid bound objects, zero → two unknown legs. Runtime passed. 4/4 literal excerpts, source / UNSAFE_CONTEXT at extrasPaise. Raw cap incorrect and both unresolved prices populated. Both expected issue targets missing, no unexpected issues. Name correct. Whole result rejected. |
| overnight | 400 | unavailable | 745 / 746 | 92 / 5,798 | provider / TRANSPORT_FAILURE, category STRUCTURED_GENERATION. Returned model, content, classification and subsequent stages unavailable. |

Both completions confirmed openai/gpt-oss-20b. No truncated completion observed. No quote repairs. Raw B/C each omitted legs as permitted. The app created five empty pairs, never transport facts. Only B was delivered. Raw B/C together supplied 9/10 correct expected values and 3 wrong populated fields among 12 (all three in C). No raw A/D assessment possible.

| Pipeline metric including failures | Previous | Revised |
| --- | ---: | ---: |
| HTTP completions | 3/4 | 2/4 |
| Structurally valid after normalization | 1/4 | 2/4 |
| Accepted, source-supported and semantically correct | 1/4 | 1/4 |
| Rejected or unavailable | 3/4 | 3/4 |
| Supplied correct / missing | 0/29 · 29/29 | 8/29 · 21/29 |
| Unknown preserved | 5/45 | 23/45 |
| Monetary / duration including break | 0/8 · 0/6 | 2/8 · 2/6 |
| Transport associations / visit order | 0/4 · 0/3 | 0/4 · 1/3 |
| Repeated visits / unsupported | 0/1 · 1/1 | 1/1 · 0/1 |
| Ambiguity targets delivered | 0/2 | 0/2 |
| Observable raw exact excerpts | 1/1 | 12/12 |
| Legs constructed / quote repairs by attempt | 0/4 · 0/4 | 2/4 · 0/4 |
| Incorrect populated fields delivered | 0/0 (undefined) | 0/8 |

4/4 requests spent, 28,000 reserved. Known usage 4,154 tokens over two completions, mean 2,077, max 2,218 vs 1,736.7 and 1,925 over three previously. B/C paired mean 1,791 → 2,077. Prompt +152 each, completion +141/+127 including reasoning. Cannot isolate schema cost from prompt and generation variability. Keep limits. Hold full benchmark. Two structured generation errors and zero delivered ambiguity targets warrant a decision on reliability before further spending. No evidence for the precise cause of generation failures. No tuning or live calls authorized.

## Controlled 120B comparison · 17 December 2026

D90. [Groq strict output support](https://console.groq.com/docs/structured-outputs), [reasoning controls](https://console.groq.com/docs/reasoning) and [organization limits](https://console.groq.com/docs/rate-limits) reviewed. Owner confirmed project permission and Free plan. The server pins the requested and returned model. Local opt-in only, no client parameter or fallback. HTTP default remains 20B and ordinary launch stays disabled.

All four stub request bodies compared equal except model. Same D86 fictional text and expected paths, extraction-v4, travelfit_candidate_v2, low effort, 2,048 completion limit, 15 s provider timeout, 1,500-byte input ceiling and 7,000 reservation. Count eleven earlier attempts conservatively toward the rolling allowance. Compare D88 delivery across all four cases and report raw observations separately.

All four requested openai/gpt-oss-120b, three confirmed that identity. HTTP 400 did not expose a model, usage or candidate. No retry. Headers are shared snapshots.

| ID | HTTP | Prompt / completion (reasoning) / total | Provider / end-to-end ms | Remaining requests / tokens | Pipeline |
| --- | --- | --- | --- | --- | --- |
| complete | 400 | unavailable | 2726 / 2726 | 99 / 5925 | provider / TRANSPORT_FAILURE, STRUCTURED_GENERATION. Outbound and return associations unavailable. |
| repeat-fees | 200 | 1682 / 648 (258) / 2330 | 1800 / 1813 | 98 / 5986 | Two visits, two valid prices, 0 → 3 null legs. Runtime and source passed. Both Oak Hall names, durations and fees correct, both starts missing. 6/6 exact quotes. |
| each-around | 200 | 1666 / 421 (167) / 2087 | 1410 / 1413 | 97 / 5962 | One visit, one valid price object, 0 → 2 null legs. Runtime passed, source / UNSAFE_CONTEXT at stops[0].feePaise. 4/4 exact quotes. Raw name and ₹900 correct, admission incorrectly populated, extras null with relative instead of ambiguous. Both expected targets missed. Exact erroneous amount and range shape not retained. |
| overnight | 200 | 1666 / 145 (33) / 1811 | 844 / 846 | 96 / 5913 | No visits, bounds or legs. Valid multi_day, no route, 1/1 exact quote. Passed all stages. |

All returned representations passed conversion. No quote repairs. Ten null travel fields constructed across B/C, only B delivered. No evidence of truncation on completions.

| Metric | D88 20B | D90 120B |
| --- | ---: | ---: |
| HTTP completions / structured generation failures | 2/4 · 2/4 | 3/4 · 1/4 |
| Accepted / fully correct | 1/4 · 1/4 | 2/4 · 1/4 |
| Supplied delivered / missing | 8/29 · 21/29 | 6/29 · 23/29 |
| Incorrect populated delivered / raw | 0/8 · 3/12 | 0/6 · 1/9 |
| Unknown / money / duration including breaks | 23/45 · 2/8 · 2/6 | 28/45 · 2/8 · 2/6 |
| Transportation / ambiguity targets | 0/4 · 0/2 | 0/4 · 0/2 |
| Repeated order / full repeated case / unsupported | 1/1 · 1/1 · 0/1 | 1/1 · 0/1 · 1/1 |
| Raw exact quotes / leg construction | 12/12 · 2/4 | 11/11 · 2/4 |
| Known tokens / completions with usage | 4154 / 2 | 6228 / 3 |
| Mean provider latency across attempts | 950 ms | 1695 ms |

Matched B/C prompt counts identical. Combined tokens rose from 4,154 to 4,417 and mean provider latency from 917 to 1,605 ms. Each batch reserved 28,000. Four short development cases cannot establish general accuracy or Free capacity. Option C proposed. Keep 20B default disabled. Before more live calls, seek approval for an offline comparison using a smaller fact representation with explicit qualifiers, retaining strict conversion and semantic checks.

## Fact prototype

17 December 2026 · D92. Server-only opt-in, prompt extraction-v5 and strict travelfit_facts_v1. The previous v2 projection required four arrays, 17 nullable fields and four named range objects. The new projection requires only facts[], each with kind (21 choices), index and excerpt. Model supplies field roles and source expressions. [Assembler](../apps/api/src/extraction/facts.ts) validates anchors and indexes, creates all empty slots and n+1 legs, converts supported ₹ decimals to paise using digit strings, maps free admission to zero, flags qualified prices and interprets ISO dates, HH:mm IST, minutes and limited English operating labels. Explicit relative or vague terms can yield issues. No implicit clock, group multiplication or arbitrary padding.

Conservative limitations include repeated identical non-name quotations, unforeseen wording, complex punctuation, missing facts and incorrect semantic labels. Exact text alone cannot prove association. A rejected list yields no delivered fields. The prototype reuses folding and final quotation checks, with a stricter source lookup before parsing. It does not attempt general language understanding.

[Hand-authored fictional fact lists](../apps/api/test/extraction/facts.test.ts) matched the unchanged 26-case gold and two variants, including both ambiguity targets, independently of live generation. Original mock control unchanged (26 structurally valid, 25 accepted, 28/65 supplied). Earlier evaluations remain historical. Count 15 previous reservations plus four new ones (133,000 of 182,000 local daily allowance), one shared controller, 61 s between attempts. No retry or fallback.

| Fixture | HTTP | Prompt / completion (reasoning) / total | Provider / overall ms | Remaining requests / tokens | Observed result |
| --- | --- | --- | --- | --- | --- |
| complete | 200 | 492 / 491 (216) / 983 | 949 / 957 | 94 / 7327 | 16 facts, 14 exact. fact / BAD_EXCERPT at facts[8] (start). Stay also nonliteral. Both transport roles each way emitted. Only outbound reached interpretation. No completed candidate. Closed status, close and ticket cutoff kinds absent. |
| repeat-fees | 200 | 436 / 92 (41) / 528 | 572 / 581 | 93 / 7393 | Two exact visit quotes, two incorrect names. Start, stay and fee omitted twice. Three unknown journeys assembled. Runtime and provenance passed. Semantic order and both names failed. |
| each-around | 200 | 420 / 273 (142) / 693 | 780 / 783 | 92 / 7488 | Six facts, three exact. Visit span recovered by folding. Budget, extras and admission processed before fact / BAD_EXCERPT at facts[4] (travel_time). Both travel_time and fare lacked exact support. No delivered ambiguity credit. |
| overnight | 400 | unavailable | 640 / 641 | 91 / 7411 | provider / TRANSPORT_FAILURE, STRUCTURED_GENERATION. No candidate, model identity or usage returned. |

All three completions confirmed openai/gpt-oss-20b, passed fact shape and showed no truncation. Nineteen literal quotes across 24 facts. No raw model journey arrays by design. The only accepted output contains two incorrect populated names and six omitted supplied fields, preserving 23 expected unknowns. Rejections account for 21 additional missing fields. No completed monetary or transportation interpretation could be independently scored. No raw payloads retained.

| Metric | v4 20B | v4 120B | v5 20B |
| --- | ---: | ---: | ---: |
| HTTP success / generation failures | 2/4 · 2/4 | 3/4 · 1/4 | 3/4 · 1/4 |
| Accepted / fully correct | 1/4 · 1/4 | 2/4 · 1/4 | 1/4 · 0/4 |
| Correct supplied / missing | 8/29 · 21/29 | 6/29 · 23/29 | 0/29 · 27/29 |
| Incorrect delivered / unknown preserved | 0/8 · 23/45 | 0/6 · 28/45 | 2/2 · 23/45 |
| Money / durations / transport | 2/8 · 2/6 · 0/4 | 2/8 · 2/6 · 0/4 | 0/8 · 0/6 · 0/4 |
| Ambiguity / unsupported | 0/2 · 0/1 | 0/2 · 1/1 | 0/2 · 0/1 |
| Known usage / completions | 4154 / 2 | 6228 / 3 | 2204 / 3 |
| Mean provider / overall ms (all attempts) | 950 / 954 | 1695 / 1700 | 735 / 741 |

Matched B+C prompt/completion/reasoning totals 3348/806/287 → 3348/1069/425 → 856/365/183. Total usage 4154 → 4417 → 1221. No inference about wider accuracy. Hold broader live evaluation and frontend. Exact quotations can be wrong name spans. Next proposed gate is an offline semantic rejection test on overbroad names, repeated occurrence omissions and unsupported extra facts. Require evidence of useful safe coverage before reconsidering integration.

## Task 6.2 experimental closure

D94 · 17 December 2026. Implemented experimentally behind the protected Groq backend. Disabled at ordinary and demo startup, absent from the frontend and deferred from the deterministic Portfolio Preview. Preserve both models, named bounds, fact assembly and the offline harness. Manual guest audits have no model dependency. No new live calls. The last live fact run remains 0/4 fully correct. No live gain established.

[Semantic checks](../apps/api/src/extraction/semantics.ts) run only on fact candidates after runtime and source validation. Invalid shape, missing keys, duplicate targets and bad associations remain distinct from this review. UNSAFE_NAME withholds obvious itinerary clauses, price or instruction spans and some clipped visit names. SUSPECTED_OMISSION withholds candidates containing recognizable uncovered clocks, minute amounts, prices or directional travel expressions. The check compares source offsets with compatible field and issue quotes. It never fills a slot, assigns an expression to a particular visit, or declares the traveller wrong. Only fixed categories and occurrence indexes enter traces.

| Offline input | Structure / provenance | Semantic outcome | Delivery |
| --- | --- | --- | --- |
| 26 original + two variants with synthetic facts | 28/28 passed both | 28/28 passed | 75/75 supplied correct, zero incorrect populated |
| Seven valid incomplete names with numbers, dates or ordinary words | 7/7 passed both | 7/7 passed | 7/7 correct |
| Eight invented unsafe names | 8/8 passed both | 8 unsafe | 0/8 accepted |
| Seven omitted-expression cases and one repeated-visit omission | 8/8 passed both | 8 suspected | 0/8 accepted |
| Malformed index and fabricated quotation | One malformed, one failed source lookup | Neither reached review | Both rejected |

No false acceptance among those 16 targeted semantic negatives and no unnecessary rejection among those 35 valid examples. The historical live names were discarded. These are invented regressions. Earlier mock control unchanged at 26/26 structured, 25/26 accepted and 28/65 supplied. Neither synthetic result measures model reliability.

Limitations include titles resembling instructions, abbreviated excerpts and unrelated quoted prices causing false alarms. Unmarked transfers, vague prose, other languages, omitted visits and incorrect names without recognizable cues may pass. Broad excerpts can cover unrelated tokens. Unsupported classifications skip completeness review. Retain the dormant experiment without further tuning.
