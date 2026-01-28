import { weaviateClient, QA_CLASS_NAME } from "../weaviateClient.js";
import dotenv from "dotenv";
import { ChatGoogleGenerativeAI } from "@langchain/google-genai";
import { ChatPromptTemplate } from "@langchain/core/prompts";

dotenv.config();

const GEMINI_API_KEY = process.env.GEMINI_API_KEY;

const model =
  GEMINI_API_KEY &&
  new ChatGoogleGenerativeAI({
    apiKey: GEMINI_API_KEY,
    // Use a supported text-out Gemini model from your quota table
    modelName: "gemini-2.5-flash",
    temperature: 0.2,
  });

const ragPrompt = ChatPromptTemplate.fromTemplate(
  [
    "You are a helpful assistant using the following knowledge base entries.",
    "Each entry has a fileId and pageNumber so you can reference them.",
    "",
    "Context:",
    "{context}",
    "",
    "User question:",
    "{question}",
    "",
    "Answer the question clearly. When relevant, mention which file and page supported your answer.",
  ].join("\n")
);

/**
 * Fetch relevant QA entries from Weaviate using fetchObjects (non-vector) API.
 * For simplicity, this example just fetches a limited set and does naive keyword ranking.
 */
async function fetchRelevantEntries(question, { tenant = "tenant-a", limit = 10 } = {}) {
  const response = await weaviateClient.data
    .getter()
    .withClassName(QA_CLASS_NAME)
    .withTenant(tenant)
    .withLimit(limit)
    .do();

  const objects = response?.objects || [];

  // Very naive relevance ranking: count keyword occurrences in question/answer text
  const qLower = question.toLowerCase();
  const ranked = objects
    .map((obj) => {
      const props = obj.properties || {};
      const text =
        (props.question || "").toLowerCase() + " " + (props.answer || "").toLowerCase();
      const score = qLower
        .split(/\s+/)
        .filter(Boolean)
        .reduce(
          (acc, token) => acc + (text.includes(token.toLowerCase()) ? 1 : 0),
          0
        );
      return { score, obj };
    })
    .sort((a, b) => b.score - a.score);

  return ranked.map((r) => r.obj);
}

/**
 * Build reference objects in the form:
 *   "1- Page 3"
 * where the leading number corresponds to the index of the fileId in the
 * ordered list of unique fileIds returned from Weaviate.
 */
function buildReferencesFromObjects(objects) {
  const uniqueFileIds = [];
  const fileIdIndexMap = new Map();

  for (const obj of objects) {
    const fileId = obj.properties?.fileId;
    if (fileId && !fileIdIndexMap.has(fileId)) {
      uniqueFileIds.push(fileId);
      fileIdIndexMap.set(fileId, uniqueFileIds.length); // 1-based
    }
  }

  const items = objects.map((obj) => {
    const { fileId, pageNumber = [], question, answer } = obj.properties || {};
    const ordinal = fileIdIndexMap.get(fileId);
    const references =
      ordinal && Array.isArray(pageNumber)
        ? pageNumber.map((p) => `${ordinal}- Page ${p}`)
        : [];

    return {
      fileId,
      pages: pageNumber,
      question,
      answer,
      references,
      raw: obj,
    };
  });

  return {
    fileOrder: uniqueFileIds,
    items,
  };
}

export async function runRagAgent(question) {
  const objs = await fetchRelevantEntries(question);
  const refs = buildReferencesFromObjects(objs);

  const contextLines = refs.items.map((item) => {
    const refStr =
      item.references && item.references.length > 0
        ? ` (refs: ${item.references.join(", ")})`
        : "";
    return `- fileId=${item.fileId}, pages=${(item.pages || []).join(
      ", "
    )}${refStr}\n  Q: ${item.question}\n  A: ${item.answer}`;
  });

  const context = contextLines.join("\n\n");

  let answerText = "";

  if (model) {
    const chain = ragPrompt.pipe(model);
    const response = await chain.invoke({
      context,
      question,
    });
    answerText = response?.content ?? response?.text ?? "";
  } else {
    // Fallback: simple concatenation if Gemini is not configured
    answerText =
      "LLM not configured. Here are the most relevant entries:\n\n" + context;
  }

  return {
    answer: answerText,
    data: [
      {
        type: "rag",
        fileOrder: refs.fileOrder,
        items: refs.items,
      },
    ],
  };
}


