# Task 6.1 · Offline extraction

17 December 2026 · implementation awaiting review · provider proposed only

## Review boundary

The [contract](../packages/contracts/src/extraction.ts) requires every slot. Use null for gaps and a value with a verbatim excerpt for supplied assumptions. For example, stops[0].feePaise can contain `{"value":[0,0],"excerpt":"Entry is free"}`. A missing fee stays null. Expenses are integer paise up to ₹10 lakh. Equal endpoints mean an exact value. Durations are integer minutes up to 1,440. Dates and IST minute clocks stay separate. Only explicit absence supports "none".

Preserve visit order and repeated names. Use one incoming leg per visit plus the return. For unsupported group, overnight or over-ten-stop itineraries flag the limitation and return no route. Issues identify unresolved paths and quotes. No generated visit IDs, claims, verdicts or actions. Traveller review must check omissions and meaning. A model could silently omit a day or attach a real meal price to admission. Excerpt matching, literal name and price checks, and limited wording checks cannot establish semantic truth.

## Provider review · official pages inspected 17 December 2026

- Propose GroqCloud Free with `openai/gpt-oss-20b` for a fictional trial. [Production list](https://console.groq.com/docs/models) includes 20B and 120B. Prefer 20B for listed throughput and existing familiarity. No quality comparison yet. [20B limits](https://console.groq.com/docs/model/openai/gpt-oss-20b) list 131,072 context and 65,536 maximum output tokens.
- [Structured outputs](https://console.groq.com/docs/structured-outputs) supports strict JSON Schema on both. Require every key and forbid extra properties. Streaming and tools are unavailable in this mode. No function calling needed. Test the generated schema subset, references, patterns and nullable fields before relying on compatibility. Application refinements stay mandatory.
- [Free organization limits](https://console.groq.com/docs/rate-limits) list 10 requests/minute, 100/day, 8,000 tokens/minute and 200,000/day for either model. Actual account limits can differ. Schema, prompt, reasoning and output can exhaust the allowance well before the context window. Start with one short fixture, measure usage, pace serially and stop on 429. Never truncate an itinerary to fit.
- [Quickstart](https://console.groq.com/docs/quickstart) requires console access and an API key. [Billing FAQ](https://console.groq.com/docs/billing-faqs) describes a payment method for upgrading and automatic billing on Developer, including the first $1 threshold. No automatic Free upgrade documented. Verify the actual organization is Free with no billing route before use. Signup checks, available quotas and model access for this account remain unverified.
- [Data controls](https://console.groq.com/docs/your-data) describe usage metadata collection, transient inference by default, possible reliability or abuse logs up to 30 days or longer by law, US storage and configurable zero data retention. Confirm settings. [Services Agreement](https://console.groq.com/docs/legal/services-agreement) covers developer application integration, input permissions, output review and training restrictions unless authorized. Review the [acceptable use policy](https://console.groq.com/docs/legal/ai-policy). Avoid sensitive data. [Gemini unpaid terms](https://ai.google.dev/gemini-api/terms) allow product improvement and human review where applicable, making it less attractive for this use.
- Before 6.2 obtain explicit provider, terms, privacy and ₹0 approval. Use a dedicated server-only key outside Git, native Node fetch, fixed provider origin, capped responses, no tools or retries. Fictional fixtures only. Before traveller use disclose external transfer, minimize or redact identifiers, require explicit opt-in per submission and offer manual entry. Never persist or log text, prompts, excerpts, responses or provider error bodies. Retain only safe aggregate counters.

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

The mock incorrectly treated ₹500 each as a cap. The surrounding text check rejected that candidate. The low coverage makes the last ratio especially easy to misinterpret. The [misattributed lunch test](../apps/api/test/extraction/extract.test.ts) separately catches an invented admission using a genuine ₹99 lunch quote. Real-model performance, latency, token usage, refusal handling, schema compatibility and injection resistance remain unmeasured.
