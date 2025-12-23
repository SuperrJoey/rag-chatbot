import "dotenv/config"
import {readFileSync} from "fs";
import { ChatOpenAI } from "@langchain/openai";
import { PromptTemplate } from "@langchain/core/prompts";

const rawText = readFileSync("data/notes.txt", "utf-8");

function chunkText(text: string, chunkSize = 200, overlap = 50): string[] {
    const chunks: string [] = [];
    let start = 0;

    while(start < text.length) {
        const end = start + chunkSize;
        chunks.push(text.slice(start, end));
        start += chunkSize - overlap;
    }

    return chunks;
}

const chunks = chunkText(rawText);
console.log(chunks);

function scoreChunks(chunks: string, query: string): number {
    const queryWords = query.toLowerCase().split(/\s+/);
    const chunkWords = chunks.toLowerCase();

    let score = 0;
    for (const word of queryWords) {
        if (chunkWords.includes(word)) {
            score++;
        }
    }
    return score;
}

function retrieveRelevantChunks(chunks: string[], query: string, topK = 2): string[] {
    return chunks.map(chunk => ({
        chunk,
        score: scoreChunks(chunk, query),
    }))
    .filter(item => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK)
    .map(item => item.chunk);
}

const ragPrompt = new PromptTemplate({
    inputVariables: ["context", "question"],
    template: `
    Answer the question using ONLY the context below.
    If the answer is not in the context, say "I don't know".

    Context:
    {context}

    Question:
    {question}
    `,
});

const llm = new ChatOpenAI({
    apiKey: process.env.OPENROUTER_API_KEY,
    model: "xiaomi/mimo-v2-flash:free",
    temperature: 0,
    configuration: {
      baseURL: "https://openrouter.ai/api/v1",
    },
  });


  async function ask(question: string) {
    const relevantChunks = retrieveRelevantChunks(chunks, question);
  
    console.log("===== RETRIEVED CHUNKS =====");
    console.log(relevantChunks);
  
    const context = relevantChunks.join("\n");
  
    const prompt = await ragPrompt.format({
      context,
      question,
    });
  
    const response = await llm.invoke(prompt);
  
    console.log("\n===== ANSWER =====");
    console.log(response.content);
  }


  ask("Who invented java").catch(console.error);


