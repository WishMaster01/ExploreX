import "dotenv/config";
import { createHash, randomUUID } from "node:crypto";
import pg from "pg";
import {
  personalizationProfileSchema,
  profileEmbeddingText,
} from "../lib/domain/personalization.ts";
import { requestEmbeddings } from "../lib/rag/embedding-client.ts";

const apply = process.argv.includes("--apply");
const databaseUrl = process.env.DATABASE_URL;
const apiKey = process.env.OPENROUTER_API_KEY;
const model =
  process.env.RAG_EMBEDDING_MODEL || "openai/text-embedding-3-small";
const dimensions = Number(process.env.RAG_EMBEDDING_DIMENSIONS || 1536);
if (dimensions !== 1536)
  throw new Error(
    "The current pgvector profile index requires 1536 dimensions",
  );
if (!databaseUrl) throw new Error("DATABASE_URL is required");
if (apply && !apiKey)
  throw new Error("OPENROUTER_API_KEY is required with --apply");

const pool = new pg.Pool({
  connectionString: databaseUrl,
  max: 2,
  connectionTimeoutMillis: 5_000,
});
let profiles = [];
try {
  const result = await pool.query(
    'SELECT "userId", "profile" FROM "personalization_profiles" ORDER BY "userId"',
  );
  profiles = result.rows;
  const report = {
    apply,
    profiles: profiles.length,
    refreshed: 0,
    unchanged: 0,
    empty: 0,
    failed: 0,
    model,
    dimensions,
  };
  for (const row of profiles) {
    const parsed = personalizationProfileSchema.safeParse(row.profile);
    if (!parsed.success) {
      report.failed += 1;
      continue;
    }
    const content = profileEmbeddingText(parsed.data);
    if (!content) {
      if (apply)
        await pool.query(
          'DELETE FROM "user_preference_embeddings" WHERE "userId" = $1',
          [row.userId],
        );
      report.empty += 1;
      continue;
    }
    const contentHash = createHash("sha256").update(content).digest("hex");
    const existing = await pool.query(
      'SELECT "contentHash", "model", "embeddingDimension" FROM "user_preference_embeddings" WHERE "userId" = $1',
      [row.userId],
    );
    if (
      existing.rows[0]?.contentHash === contentHash &&
      existing.rows[0]?.model === model &&
      existing.rows[0]?.embeddingDimension === dimensions
    ) {
      report.unchanged += 1;
      continue;
    }
    if (!apply) {
      report.refreshed += 1;
      continue;
    }
    try {
      const batch = await requestEmbeddings([content], {
        apiKey,
        model,
        dimensions,
        inputType: "search_document",
      });
      const vector = batch.vectors[0];
      if (!vector || vector.length !== dimensions)
        throw new Error("VECTOR_DIMENSION_MISMATCH");
      await pool.query(
        `INSERT INTO "user_preference_embeddings" ("id","userId","sourceEntity","contentHash","provider","model","embeddingDimension","privacyScope","generatedAt","embedding")
         VALUES ($1,$2,'travel-preference-profile',$3,'openrouter',$4,$5,'USER_PRIVATE',NOW(),$6::vector)
         ON CONFLICT ("userId") DO UPDATE SET "contentHash"=EXCLUDED."contentHash", "provider"=EXCLUDED."provider", "model"=EXCLUDED."model", "embeddingDimension"=EXCLUDED."embeddingDimension", "privacyScope"=EXCLUDED."privacyScope", "generatedAt"=EXCLUDED."generatedAt", "embedding"=EXCLUDED."embedding"`,
        [
          randomUUID(),
          row.userId,
          contentHash,
          batch.model,
          dimensions,
          `[${vector.join(",")}]`,
        ],
      );
      report.refreshed += 1;
    } catch {
      await pool.query(
        'DELETE FROM "user_preference_embeddings" WHERE "userId" = $1',
        [row.userId],
      );
      report.failed += 1;
    }
  }
  console.log(JSON.stringify(report, null, 2));
  if (report.failed) process.exitCode = 1;
} finally {
  await pool.end();
}
