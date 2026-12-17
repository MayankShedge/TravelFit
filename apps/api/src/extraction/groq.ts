import { z } from "zod";
import { factSchemaName } from "./facts.js";
import { ProviderFailure, type Provider } from "./extract.js";

export const groqSettings = Object.freeze({ provider: "groq", model: "openai/gpt-oss-20b", timeoutMs: 15000 });
export const comparisonSettings = Object.freeze({ ...groqSettings, model: "openai/gpt-oss-120b" });
export type GroqModel = typeof groqSettings.model | typeof comparisonSettings.model;
export const MAX_COMPLETION = 2048;
export const TOKEN_RESERVATION = 7000;
export const MAX_TEXT_BYTES = 1500;
const endpoint = "https://api.groq.com/openai/v1/chat/completions";
const maxBytes = 96 * 1024;

// Project only the shape. Keep numeric, array, format and cross-field checks in Zod.
type Node = {
  $ref?: string; $defs?: Record<string, Node>; type?: string; properties?: Record<string, Node>;
  items?: Node; enum?: string[]; const?: string; anyOf?: Node[];
};
function project(root: Node) {
  function visit(node: Node): object {
    if (node.$ref) {
      const definition = root.$defs?.[node.$ref.replace(/^#\/\$defs\//, "")];
      if (!definition) throw new ProviderFailure("invalid_response");
      return visit(definition);
    }
    if (node.anyOf) return { anyOf: node.anyOf.map(visit) };
    if (node.type === "object" && node.properties) {
      const properties = Object.fromEntries(Object.entries(node.properties).map(([k, v]) => [k, visit(v)]));
      return { type: "object", properties, required: Object.keys(properties), additionalProperties: false };
    }
    if (node.items) return { type: "array", items: visit(node.items) };
    if (node.const !== undefined) return { type: node.type, enum: [node.const] };
    return node.enum ? { type: node.type, enum: node.enum } : { type: node.type };
  }
  return visit(root);
}

const count = z.int().nonnegative();
const completion = z.object({
  model: z.enum([groqSettings.model, comparisonSettings.model]),
  choices: z.array(z.object({
    finish_reason: z.string(),
    message: z.object({
      role: z.literal("assistant"), content: z.string().nullable().optional(),
      refusal: z.string().nullish(), tool_calls: z.array(z.unknown()).max(0).nullish(),
      function_call: z.null().optional(),
    }),
  })).length(1),
  usage: z.object({
    prompt_tokens: count, completion_tokens: count, total_tokens: count,
    completion_tokens_details: z.object({ reasoning_tokens: count.optional() }).nullish(),
  }).nullish(),
});

async function readJson(response: Response, limit: number): Promise<unknown> {
  const reader = response.body?.getReader();
  if (!reader) throw new ProviderFailure("invalid_response");
  try {
    if (!/^application\/json(?:;|$)/i.test(response.headers.get("content-type") ?? "") ||
        Number(response.headers.get("content-length")) > limit) throw new Error();
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.length;
      if (size > limit) throw new Error();
      chunks.push(part.value);
    }
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)));
  } catch {
    await reader.cancel().catch(() => {});
    throw new ProviderFailure("invalid_response");
  } finally {
    reader.releaseLock();
  }
}

async function classify(response: Response) {
  const { status } = response;
  if (status === 401 || status === 403 || status === 429 || status >= 500) {
    await response.body?.cancel().catch(() => {});
    if (status === 429) return "RATE_LIMIT";
    return status >= 500 ? "SERVICE" : "AUTH";
  }
  const details = z.object({ error: z.object({
    code: z.string().nullish(), type: z.string().nullish(), param: z.string().nullish(),
  }) }).safeParse(await readJson(response, 8192).catch(() => null));
  if (!details.success) return "UNKNOWN";
  const { error } = details.data;
  switch (error.code) {
    case "json_validate_failed": return "STRUCTURED_GENERATION";
    case "model_not_found": case "model_decommissioned": return "MODEL_UNAVAILABLE";
    case "context_length_exceeded": return "CONTEXT_LIMIT";
    case "invalid_json_schema": return "SCHEMA";
  }
  if (error.type === "invalid_request_error") {
    if (error.param === "response_format.json_schema.schema") return "SCHEMA";
    return "INVALID_REQUEST";
  }
  return "UNKNOWN";
}

function delay(headers: Headers) {
  const retry = headers.get("retry-after");
  if (retry && /^\d{1,5}$/.test(retry)) return Math.max(1, Number(retry));
  return 60;
}

export type Measurement = {
  category?: Awaited<ReturnType<typeof classify>>; status: number; model?: string; elapsedMs: number; remainingRequests?: number; remainingTokens?: number;
  promptTokens?: number; completionTokens?: number; totalTokens?: number; reasoningTokens?: number;
};

export function groqProvider(key: string, send: typeof fetch, observe?: (m: Measurement) => void,
  pinned: GroqModel = groqSettings.model, facts = false): Provider {
  if (pinned !== groqSettings.model && pinned !== comparisonSettings.model) throw new Error("Invalid provider configuration");
  if (!/^[a-zA-Z0-9_-]{20,256}$/.test(key)) throw new Error("Invalid provider configuration");
  return {
    id: groqSettings.provider, facts, namedBounds: !facts,
    async generate({ model, system, user, schema }, signal) {
      if (model !== pinned) throw new ProviderFailure("unauthorized");
      signal.throwIfAborted();
      const start = performance.now();
      if (Buffer.byteLength(user) > MAX_TEXT_BYTES) throw new ProviderFailure("invalid_response");
      const response = await send(endpoint, {
        method: "POST", redirect: "error", signal, credentials: "omit", cache: "no-store",
        headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
        body: JSON.stringify({
          model, stream: false, max_completion_tokens: MAX_COMPLETION, reasoning_effort: "low",
          messages: [{ role: "system", content: system }, { role: "user", content: user }],
          response_format: { type: "json_schema", json_schema: {
            name: facts ? factSchemaName : "travelfit_candidate_v2", strict: true, schema: project(schema as Node),
          } },
        }),
      }).catch(() => { throw new ProviderFailure("upstream"); });
      const metrics: Measurement = { status: response.status, elapsedMs: 0 };
      const remaining = (suffix: string) => response.headers.get("x-ratelimit-remaining-" + suffix);
      const requests = remaining("requests"), tokens = remaining("tokens");
      if (requests && /^\d{1,9}$/.test(requests)) metrics.remainingRequests = Number(requests);
      if (tokens && /^\d{1,9}$/.test(tokens)) metrics.remainingTokens = Number(tokens);
      try {
        if (response.status !== 200) {
          metrics.category = await classify(response);
          if (response.status === 429) throw new ProviderFailure("rate_limited", delay(response.headers));
          if ([401,403].includes(response.status)) throw new ProviderFailure("unauthorized");
          throw new ProviderFailure("upstream");
        }
        const parsed = completion.safeParse(await readJson(response, maxBytes));
        if (!parsed.success || parsed.data.model !== pinned) throw new ProviderFailure("invalid_response");
        const { choices, usage, model: returnedModel } = parsed.data;
        metrics.model = returnedModel;
        if (usage) {
          metrics.promptTokens = usage.prompt_tokens;
          metrics.completionTokens = usage.completion_tokens;
          metrics.totalTokens = usage.total_tokens;
          const reasoning = usage.completion_tokens_details?.reasoning_tokens;
          if (reasoning !== undefined) metrics.reasoningTokens = reasoning;
        }
        const { finish_reason, message } = choices[0]!;
        if (finish_reason === "length") throw new ProviderFailure("truncated");
        if (message.refusal || finish_reason === "content_filter") throw new ProviderFailure("refused");
        if (finish_reason !== "stop") throw new ProviderFailure("invalid_response");
        if (!message.content?.trim()) throw new ProviderFailure("invalid_response", undefined, true);
        return { json: message.content, ...(usage && { usage: {
          inputTokens: usage.prompt_tokens, outputTokens: usage.completion_tokens, totalTokens: usage.total_tokens,
          reasoningTokens: metrics.reasoningTokens,
        } }) };
      } finally {
        metrics.elapsedMs = Math.round(performance.now() - start);
        observe?.(metrics);
      }
    },
  };
}
