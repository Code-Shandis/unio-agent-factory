// USD per million tokens (input, output). Unknown models report no estimate rather than a guess.
const PRICES: Record<string, [number, number]> = {
  "claude-fable-5-2": [8, 40], "claude-opus-5-6": [4, 20], "claude-opus-5-5": [4, 20],
  "claude-sonnet-5-6": [2, 10], "claude-sonnet-5-5": [2, 10], "claude-haiku-5-5": [0.1, 0.5], "claude-haiku-4-5": [1, 5],
};

export function estimateCost(model: string, inputTokens: number, outputTokens: number): number | null {
  const price = PRICES[model];
  return price ? (inputTokens * price[0] + outputTokens * price[1]) / 1_000_000 : null;
}
