import dotenv from "dotenv";
import { StateGraph, END, START } from "@langchain/langgraph";
import { ChatGoogleGenerativeAI } from "@langchain/google-genai";
import { ChatPromptTemplate } from "@langchain/core/prompts";
import { generateChartConfig } from "../tools/chartTool.js";
import { runRagAgent } from "./ragAgent.js";

dotenv.config();

const GEMINI_API_KEY = process.env.GEMINI_API_KEY;

const baseModel =
  GEMINI_API_KEY &&
  new ChatGoogleGenerativeAI({
    apiKey: GEMINI_API_KEY,
    // Use a supported text-out Gemini model from your quota table
    modelName: "gemini-2.5-flash",
    temperature: 0.3,
  });

const directPrompt = ChatPromptTemplate.fromTemplate(
  "You are a concise assistant.\n\nUser question:\n{question}\n\nAnswer:"
);

/**
 * Simple state definition for LangGraph.
 * answer: accumulated answer text
 * data: array of reference objects (chart configs, RAG references, etc.)
 */
const graph = new StateGraph({
  channels: {
    question: { type: "string" },
    answer: { type: "string", default: "" },
    data: { type: "array", default: [] },
    requireChart: { type: "boolean", default: false },
    requireRag: { type: "boolean", default: false },
  },
});

/**
 * Delegating node: inspects the question and decides which tools to use.
 */
graph.addNode("delegator", async (state) => {
  const q = state.question.toLowerCase();

  const requireChart =
    /chart|plot|graph|visualize|bar chart|line chart/.test(q) || state.requireChart;
  const requireRag =
    /document|report|file|page|knowledge base|kb|docs?/.test(q) || state.requireRag;

  // If neither is explicitly needed, default to a direct LLM answer
  return {
    ...state,
    requireChart,
    requireRag,
  };
});

/**
 * Chart node: calls the mocked Chart.js tool.
 */
graph.addNode("chartTool", async (state) => {
  const config = generateChartConfig({
    description: `Chart for question: ${state.question}`,
  });

  const chartData = {
    type: "chart",
    config,
  };

  const chunk =
    "I have created a Chart.js configuration for your request. " +
    "You can render it on the frontend using Chart.js.";

  return {
    ...state,
    answer: (state.answer || "") + (state.answer ? " " : "") + chunk,
    data: [...(state.data || []), chartData],
  };
});

/**
 * RAG node: queries Weaviate and uses Gemini (if configured) to answer.
 */
graph.addNode("ragAgent", async (state) => {
  const ragResult = await runRagAgent(state.question);

  return {
    ...state,
    answer: (state.answer || "") + (state.answer ? " " : "") + ragResult.answer,
    data: [...(state.data || []), ...ragResult.data],
  };
});

/**
 * Direct LLM node: uses Gemini to answer without hitting tools.
 */
graph.addNode("directAnswer", async (state) => {
  let answerText = "";

  if (baseModel) {
    const chain = directPrompt.pipe(baseModel);
    const resp = await chain.invoke({ question: state.question });
    answerText = resp?.content ?? resp?.text ?? "";
  } else {
    answerText =
      "LLM not configured. Please set GEMINI_API_KEY to use direct answering.";
  }

  return {
    ...state,
    answer: (state.answer || "") + (state.answer ? " " : "") + answerText,
  };
});

/**
 * Conditional routing from delegator:
 * - both: run chart and RAG
 * - rag: only RAG
 * - chart: only chart
 * - direct: direct answer
 */
graph.addConditionalEdges(
  "delegator",
  (state) => {
    if (state.requireChart && state.requireRag) return "both";
    if (state.requireChart) return "chartOnly";
    if (state.requireRag) return "ragOnly";
    return "directOnly";
  },
  {
    // both: run chart first, then RAG (we chain via explicit edges below)
    both: "chartTool",
    ragOnly: "ragAgent",
    chartOnly: "chartTool",
    directOnly: "directAnswer",
  }
);

// Entry and terminal edges
graph.addEdge(START, "delegator");
// When both are required, go chartTool -> ragAgent -> END
graph.addEdge("chartTool", "ragAgent");
graph.addEdge("ragAgent", END);
graph.addEdge("directAnswer", END);

const app = graph.compile();

/**
 * Run the delegating agent and expose a streamed async generator
 * that yields objects in the required shape:
 *
 *   { answer: string; data: object[] }
 *
 * For simplicity, we stream in two phases:
 *  - partial answer while the graph is running
 *  - final answer + full data at the end.
 */
export async function* runDelegatingAgent(question) {
  const initialState = { question };

  // Here we keep it simple: invoke the graph once and stream the final result
  const finalState = await app.invoke(initialState);

  // A basic "stream" that yields a single chunk. You can expand this
  // to token-level or node-level streaming using LangGraph's stream APIs.
  yield {
    answer: finalState.answer,
    data: finalState.data,
  };
}


