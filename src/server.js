import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import { runDelegatingAgent } from "./agents/delegatingAgent.js";

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

// Serve the static frontend from /public
app.use(express.static("public"));

app.post("/api/agent", async (req, res) => {
  try {
    const { question } = req.body || {};
    if (!question || typeof question !== "string") {
      return res.status(400).json({ error: "Missing 'question' in request body." });
    }

    // Collect chunks from the delegating agent (currently a single final chunk).
    let lastChunk = null;
    for await (const chunk of runDelegatingAgent(question)) {
      lastChunk = chunk;
    }

    if (!lastChunk) {
      return res.status(500).json({ error: "Agent returned no data." });
    }

    return res.json(lastChunk);
  } catch (err) {
    console.error("Error in /api/agent:", err);
    return res.status(500).json({ error: "Internal server error", details: String(err) });
  }
});

app.listen(PORT, () => {
  console.log(`Server listening on http://localhost:${PORT}`);
});


