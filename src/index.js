import dotenv from "dotenv";
import { runDelegatingAgent } from "./agents/delegatingAgent.js";

dotenv.config();

async function demo() {
  const question =
    process.argv.slice(2).join(" ") ||
    "Based on the report documents, what were Q1 2024 sales and can you give me a chart?";

  console.log("User:", question);

  const stream = runDelegatingAgent(question);

  for await (const chunk of stream) {
    // This is where you would push chunks over HTTP or WebSockets.
    console.log("\nChunk from delegating agent:");
    console.log(JSON.stringify(chunk, null, 2));
  }
}

demo();


