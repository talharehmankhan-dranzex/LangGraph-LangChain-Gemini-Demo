## Weaviate + LangGraph + LangChain + Gemini Demo

This project shows how to:

- **Run Weaviate in Docker with multi-tenancy**
- **Seed a schema and a few fictional QA entries using the Weaviate JavaScript client**
- **Build a small LangGraph hierarchy with a delegating agent, a RAG agent, and a mocked Chart.js tool**
- **Use Google Gemini (via LangChain) as the LLM backbone**

### 1. Prerequisites

- **Node.js** (v18+ recommended)
- **Docker + Docker Compose**
- A **Google Gemini Free Tier API key** (set it in an environment variable `GEMINI_API_KEY`)

### 2. Install dependencies

From the project root:

```bash
npm install
```

Set your environment (you can export directly in your shell or create a local `.env`):

```bash
export GEMINI_API_KEY="YOUR_GOOGLE_GEMINI_KEY"
export WEAVIATE_SCHEME=http
export WEAVIATE_HOST=localhost:8080
```

### 3. Start Weaviate in Docker

```bash
docker compose up -d
```

Weaviate will listen on `http://localhost:8080`.

### 4. Create schema and insert sample data

```bash
npm run init:weaviate
```

This will:

- Create a multi-tenant class `QAEntry` with properties:
  - `fileId` (string, non-vectorized, not inverted-indexed)
  - `question` (text)
  - `answer` (text)
  - `pageNumber` (text array)
- Create example tenants (`tenant-a`, `tenant-b`)
- Insert **three fictional QA entries** for `tenant-a`

### 5. Run the delegating agent demo

```bash
npm start
# or
node src/index.js "Give me a chart of sales and tell me what the report says about Q1 2024."
```

The delegating agent will:

- Inspect the question and decide whether to:
  - Call the **Chart.js tool** (mocked) to create a config
  - Call the **RAG agent** which:
    - Uses Weaviate's **fetchObjects** API to retrieve QA entries
    - Builds references in the format like **"1- Page 3"**, where `1` is the position of the `fileId` in the returned file list
  - Or answer **directly via Gemini** (if no tools are needed)
- Stream back objects with the shape:

```json
{
  "answer": "string",
  "data": [
    {
      "type": "rag",
      "fileOrder": ["report-2024", "onboarding-guide"],
      "items": [
        {
          "fileId": "report-2024",
          "pages": ["3"],
          "question": "...",
          "answer": "...",
          "references": ["1- Page 3"],
          "raw": { "..." : "original Weaviate object" }
        }
      ]
    },
    {
      "type": "chart",
      "config": { "..." : "Chart.js config" }
    }
  ]
}
```

You can easily adapt `src/index.js` to expose this as an HTTP or WebSocket API
and stream the `{ answer, data }` chunks to your frontend.

### 6. How this maps to the requirements

- **LLM (local or Gemini)**:
  - This demo uses **Google Gemini Free Tier** via `@langchain/google-genai` with the `gemini-2.5-flash` text-out model.
  - You can swap this for a local LLM by replacing the `ChatGoogleGenerativeAI` instances in `src/agents/delegatingAgent.js` and `src/agents/ragAgent.js`.

- **Multi-tenant Weaviate schema**:
  - Class: `QAEntry` (see `src/initWeaviate.js`).
  - Properties:
    - `fileId` (`string`) – **not vectorized / not inverted-indexed**.
    - `question` (`text`), `answer` (`text`), `pageNumber` (`text[]`).
  - Multi-tenancy: `multiTenancyConfig.enabled = true`, with a default tenant `"tenant-a"` created via REST.
  - Data: 3 fictional entries inserted into tenant `"tenant-a"` (no vectors).

- **Weaviate JS client usage**:
  - `src/weaviateClient.js` creates a singleton `weaviateClient` with `weaviate-ts-client`.
  - `src/initWeaviate.js` and `src/agents/ragAgent.js` use this client to create schema, tenants, and query objects.

- **LangGraph agent hierarchy**:
  - `src/agents/delegatingAgent.js` defines a `StateGraph` with:
    - `delegator` node – decides whether the query needs **Chart**, **RAG**, both, or a **direct answer**.
    - `chartTool` node – calls the mocked Chart.js tool (`src/tools/chartTool.js`) to return a fixed bar chart config.
    - `ragAgent` node – calls the RAG agent (`src/agents/ragAgent.js`) to query Weaviate and build references.
    - `directAnswer` node – answers directly via Gemini when no tools are needed.
  - When both charting and RAG are needed, the graph runs **chartTool → ragAgent → END** sequentially and combines their outputs.

- **RAG agent behavior**:
  - Uses `weaviateClient.data.getter()` (non-vector, fetchObjects-style) on the `QAEntry` class and tenant `"tenant-a"`.
  - Ranks results with a simple keyword score.
  - Builds references:
    - `fileOrder`: ordered list of unique `fileId`s.
    - `items`: each includes `fileId`, `pages`, `question`, `answer`, and `references` in the form `"1- Page 3"`, `"2- Page 10"`, etc.
  - The Gemini answer prompt is instructed to mention file + page when relevant.

- **Delegating agent response contract**:
  - `runDelegatingAgent(question)` (see `src/agents/delegatingAgent.js`) is an **async generator** that yields:
    - `answer: string` – the combined text answer from tools and/or direct LLM.
    - `data: object[]` – an array containing:
      - Chart config objects: `{ type: "chart", config: <Chart.js config> }`.
      - RAG reference objects: `{ type: "rag", fileOrder, items: [...] }`.
  - This matches the required schema:
    - Always returns **answer text**.
    - Always returns **all references** and **file/page information** in the `data` array.
    - Includes the Chart.js config in `data` when charting is involved.



