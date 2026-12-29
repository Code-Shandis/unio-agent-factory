import { createHash } from "node:crypto";

export const DIMENSIONS = 384;

/**
 * Vectors for semantic search. Uses an OpenAI-compatible embeddings endpoint when one is configured.
 * Without one it falls back to feature hashing of words, which matches shared vocabulary, not meaning.
 */
export async function embed(texts: string[], env: NodeJS.ProcessEnv = process.env): Promise<{ model: string; vectors: number[][] }> {
  const base = env.EMBEDDING_BASE_URL || (env.OPENAI_API_KEY ? "https://api.openai.com/v1" : "");
  if (!base) return { model: "local-hash-384", vectors: texts.map(hashVector) };
  const model = env.EMBEDDING_MODEL || "text-embedding-3-small";
  const key = env.EMBEDDING_API_KEY || env.OPENAI_API_KEY;
  const response = await fetch(`${base.replace(/\/$/, "")}/embeddings`, {
    method: "POST", signal: AbortSignal.timeout(60_000),
    headers: { "content-type": "application/json", ...(key && { authorization: `Bearer ${key}` }) },
    body: JSON.stringify({ model, input: texts, dimensions: DIMENSIONS }),
  });
  if (!response.ok) throw new Error(`Embedding provider returned HTTP ${response.status}.`);
  const vectors: number[][] = ((await response.json()) as any).data.map((d: any) => d.embedding);
  if (vectors.some((v) => v.length !== DIMENSIONS)) throw new Error(`The embedding model must return ${DIMENSIONS} dimensions.`);
  return { model, vectors };
}

export function hashVector(text: string): number[] {
  const vector = new Array<number>(DIMENSIONS).fill(0);
  for (const word of text.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) ?? []) {
    const hash = createHash("sha256").update(word.replace(/(ies|s)$/, "")).digest();
    vector[hash.readUInt16BE(0) % DIMENSIONS] += hash[2] & 1 ? 1 : -1;
  }
  const length = Math.hypot(...vector) || 1;
  return vector.map((v) => v / length);
}
