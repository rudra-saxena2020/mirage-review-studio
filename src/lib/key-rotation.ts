/** Stores only positions, never credentials. Each worker maintains its own cursor. */
export function createKeyRotation() {
  const positions = new Map<string, number>();
  return (provider: string, count: number): number[] => {
    if (!Number.isInteger(count) || count < 1) return [];
    const start = (positions.get(provider) ?? 0) % count;
    positions.set(provider, (start + 1) % count);
    return Array.from({ length: count }, (_, offset) => (start + offset) % count);
  };
}