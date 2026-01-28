import weaviate from "weaviate-ts-client";
import dotenv from "dotenv";

dotenv.config();

const WEAVIATE_SCHEME = process.env.WEAVIATE_SCHEME || "http";
const WEAVIATE_HOST = process.env.WEAVIATE_HOST || "localhost:8080";

export const weaviateClient = weaviate.client({
  scheme: WEAVIATE_SCHEME,
  host: WEAVIATE_HOST,
});

export const QA_CLASS_NAME = "QAEntry";
