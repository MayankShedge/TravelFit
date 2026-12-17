// Translate pairs in legacy synthetic fixtures only. Never used to decode provider output.
export function named(key: string, item: unknown) {
  if (!item || typeof item !== "object" || !("value" in item) || !Array.isArray(item.value)) return item;
  const [low, high] = item.value;
  return { ...item, value: key === "duration" ? { lowerMinutes: low, upperMinutes: high }
    : { lowerPaise: low, upperPaise: high } };
}
