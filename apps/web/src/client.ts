import {
  weekendSequenceRequest, weekendSequenceResponse, type WeekendSequenceRequest,
  multiDayItinerary, multiDayAuditResponse, type MultiDayItinerary,
  referenceResponse, apiError, auditRequest, auditResponse, catalogueQuery, catalogueResponse,
  guestSequenceRequest, guestSequenceResponse, type GuestSequenceRequest,
  guestOptimizationRequest, guestOptimizationResponse, type GuestOptimizationRequest,
  guestRepairRequest, guestRepairResponse, type GuestRepairRequest, type GuestAuditResponse,
  guestAuditRequest, guestAuditResponse, type GuestAuditRequest, type ApiError, type AuditRequest,
} from "@travelfit/contracts";

export class ApiFailure extends Error {
  constructor(
    readonly kind: "network" | "timeout" | "invalid" | "http",
    readonly requestId?: string,
    readonly status?: number,
    readonly detail?: ApiError,
    readonly retryAfter?: string,
  ) {
    super(kind);
  }
}

type Validator<T> = {
  safeParse(value: unknown): { success: true; data: T } | { success: false };
};

function health<T extends "live" | "ready">(status: T): Validator<{ status: T }> {
  return {
    safeParse(value) {
      return value && typeof value === "object" && "status" in value &&
        value.status === status && Object.keys(value).length === 1
        ? { success: true, data: { status } } : { success: false };
    },
  };
}

export function createClient(origin: string, timeoutMs = 5000) {
  async function request<T>(path: string, schema: Validator<T>, caller: AbortSignal, draft?: WeekendSequenceRequest | MultiDayItinerary | AuditRequest | GuestAuditRequest | GuestRepairRequest | GuestOptimizationRequest | GuestSequenceRequest) {
    const deadline = AbortSignal.timeout(timeoutMs);
    const signal = AbortSignal.any([caller, deadline]);
    let requestId: string | undefined;
    try {
      signal.throwIfAborted();
      const response = await fetch(origin + "/api/v1/" + path, {
        signal, credentials: origin ? "omit" : "same-origin", redirect: "error", cache: "no-store",
        headers: { Accept: "application/json", ...(draft && { "Content-Type": "application/json" }) },
        ...(draft && { method: "POST", body: JSON.stringify(draft) }),
      });
      requestId = response.headers.get("X-Request-Id") ?? undefined;
      const invalid = () => new ApiFailure("invalid", requestId, response.status);
      if (!/^application\/json(?:;|$)/i.test(response.headers.get("Content-Type") ?? "")) throw invalid();
      const json: unknown = await response.json();
      signal.throwIfAborted();
      if (!response.ok) {
        const error = apiError.safeParse(json);
        if (!error.success || (requestId && error.data.requestId !== requestId)) throw invalid();
        throw new ApiFailure("http", error.data.requestId, response.status, error.data,
          response.headers.get("Retry-After") ?? undefined);
      }
      const result = schema.safeParse(json);
      if (!result.success) throw invalid();
      return { data: result.data, requestId };
    } catch (error) {
      if (signal.aborted) {
        if (signal.reason === deadline.reason) throw new ApiFailure("timeout", requestId);
        throw signal.reason;
      }
      if (error instanceof ApiFailure) throw error;
      throw new ApiFailure(error instanceof SyntaxError ? "invalid" : "network", requestId);
    }
  }

  return {
    live: (signal: AbortSignal) => request("health/live", health("live"), signal),
    ready: (signal: AbortSignal) => request("health/ready", health("ready"), signal),
    references: (signal: AbortSignal) => request("references", referenceResponse, signal),
    async catalogue(signal: AbortSignal, version?: string) {
      const query = catalogueQuery.parse({ version });
      const response = await request("catalogue" + (query.version ? "?version=" + query.version : ""),
        catalogueResponse, signal);
      if (version && response.data.version !== version) throw new ApiFailure("invalid", response.requestId);
      return response;
    },
    async sequenceWeekend(draft: WeekendSequenceRequest, signal: AbortSignal) {
      return request("guest-multi-day-sequences", weekendSequenceResponse, signal, weekendSequenceRequest.parse(draft));
    },
    async multiDay(draft: MultiDayItinerary, signal: AbortSignal) {
      const input = multiDayItinerary.parse(draft);
      const result = await request("guest-multi-day-audits", multiDayAuditResponse, signal, input);
      const { schedule, budget, overnights } = result.data;
      if (schedule.deadline !== Date.parse(input.deadline) / 60000 ||
          schedule.visits.length !== input.stops.length || schedule.visits.some((v,i) => v.id !== input.stops[i]?.id) ||
          budget.cumulative.capPaise !== input.capPaise || budget.daily.length !== input.days.length ||
          budget.daily.some((d,i) => d.date !== input.days[i]?.date || d.capPaise !== input.days[i]?.capPaise) ||
          JSON.stringify(overnights) !== JSON.stringify(input.overnights)) throw new ApiFailure("invalid", result.requestId);
      return result;
    },
    async guest(draft: GuestAuditRequest, signal: AbortSignal) {
      const input = guestAuditRequest.parse(draft);
      const response = await request("guest-audits", guestAuditResponse, signal, input);
      checkGuest(input, response.data, response.requestId);
      return response;
    },
    async sequence(draft: GuestSequenceRequest, signal: AbortSignal) {
      return request("guest-sequences",guestSequenceResponse,signal,guestSequenceRequest.parse(draft));
    },
    async optimize(draft: GuestOptimizationRequest, signal: AbortSignal) {
      return request("guest-optimizations", guestOptimizationResponse, signal, guestOptimizationRequest.parse(draft));
    },
    async repair(draft: GuestRepairRequest, signal: AbortSignal) {
      const input = guestRepairRequest.parse(draft);
      const response = await request("guest-repairs", guestRepairResponse, signal, input);
      checkGuest(input.itinerary, response.data.original, response.requestId);
      const change = response.data.proposal?.change;
      if (change && !input.flexibility.some(p => p.id === change.id && p.maxDelayMinutes >= change.delayMinutes)) {
        throw new ApiFailure("invalid", response.requestId);
      }
      return response;
    },
    async audit(draft: AuditRequest, signal: AbortSignal) {
      const response = await request("audits", auditResponse, signal, auditRequest.parse(draft));
      if (response.data.version !== draft.version) throw new ApiFailure("invalid", response.requestId);
      return response;
    },
  };
}

function checkGuest(input: GuestAuditRequest, { date, schedule, budget }: GuestAuditResponse, requestId?: string) {
  if (date !== input.date || budget.capPaise !== input.capPaise || schedule.deadline !== input.deadline ||
      schedule.stops.length !== input.stops.length || schedule.stops.some((s, i) =>
        s.id !== input.stops[i]?.id || s.plannedStart !== input.stops[i]?.start)) {
    throw new ApiFailure("invalid", requestId);
  }
}
