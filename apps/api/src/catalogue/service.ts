import type { CatalogueQuery, CatalogueResponse, EvidenceAvailability } from "@travelfit/contracts";
import { CatalogueError, type openCatalogue } from "./repository.js";

type Reader = Pick<ReturnType<typeof openCatalogue>, "dataset" | "listDestinations" | "latestDestinations">;

function availability(present: boolean | null): EvidenceAvailability {
  if (present === null) return "missing";
  return present ? "recorded" : "unknown";
}

export function createCatalogueService(reader: Reader) {
  return async ({ version }: CatalogueQuery, signal: AbortSignal): Promise<CatalogueResponse> => {
    signal.throwIfAborted();
    const release = version === undefined
      ? await reader.latestDestinations(signal)
      : await reader.listDestinations(version, signal);
    // pg may still finish after the HTTP client has gone away.
    signal.throwIfAborted();
    if (!release) {
      if (version !== undefined) throw new CatalogueError("RELEASE_UNAVAILABLE");
      return { version: null, dataset: reader.dataset, items: [] };
    }
    if (release.dataset !== reader.dataset || (version !== undefined && release.version !== version)) {
      throw new CatalogueError("INVALID_RECORD");
    }

    // Explicit allowlist. Never spread repository records into the public DTO.
    const items = release.destinations.flatMap(destination => destination.attractions.map(item => {
      const { entrance, availability: fields } = item;
      const point = entrance.coordinates;
      return {
        id: item.id, name: item.name, zone: item.zone,
        destination: { id: destination.id, name: destination.name },
        entrance: entrance.label, entranceId: entrance.id,
        coordinates: point === null ? null : { longitude: point.longitude, latitude: point.latitude },
        evidence: {
          fee: availability(fields.fee), hours: availability(fields.hours),
          visitDuration: availability(fields.visitDuration),
        },
      };
    }));
    // Destination ordering alone does not imply global attraction ordering.
    items.sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
    return { version: release.version, dataset: release.dataset, items };
  };
}
export type CatalogueService = ReturnType<typeof createCatalogueService>;
