import "dotenv/config";
import fs from "fs";
import path from "path";
import { createRequire } from "module";
import { ChatOpenAI } from "@langchain/openai";
import { PromptTemplate } from "@langchain/core/prompts";

const require = createRequire(import.meta.url);
// @ts-ignore - pdf-parse/lib/pdf-parse exists but TypeScript doesn't resolve it
const pdf = require("pdf-parse/lib/pdf-parse");

const DEFAULT_PDF_PATH = path.join("data", "notes.pdf");

async function loadPdfTextFromBuffer(buffer: Buffer): Promise<string> {
  const data = await pdf(buffer);
  return data.text;
}

async function createRagFromTextStreaming(raw: string) {
  const chunks = splitText(raw);

  const llm = new ChatOpenAI({
    apiKey: process.env.OPENROUTER_API_KEY,
    model: "xiaomi/mimo-v2-flash:free",
    temperature: 0,
    configuration: { baseURL: "https://openrouter.ai/api/v1" },
  });

  const prompt = new PromptTemplate({
    inputVariables: ["context", "question"],
    template: ` 
    Answer ONLY from the context below.
If not found, say "I don't know based on the document."

Context:
{context}

Question:
{question}
    `,
  });

  return async function askStreaming(
    question: string,
    onToken: (token: string) => void
  ) {
    const relevant = chunks
      .map(c => ({c, s: keywordScore(c, question)}))
      .filter(x => x.s > 0)
      .sort((a, b) => b.s - a.s)
      .slice(0, 3)
      .map(x => x.c);

    if (relevant.length === 0) {
      onToken(" I dont know based on the document");
      return;
    }

    const formatted = await prompt.format({
      context: relevant.join("\n\n"),
      question,
    });

    const stream = await llm.stream(formatted);
    for await (const chunk of stream) {
      const content = chunk.content;
      const token = typeof content === "string" 
        ? content 
        : Array.isArray(content)
        ? content.map(c => typeof c === "string" ? c : (c as any).text || String(c)).join("")
        : String(content);
      onToken(token);
    }
  };
}

async function loadPdfTextFromPath(pdfPath: string): Promise<string> {
  const buffer = fs.readFileSync(pdfPath);
  return loadPdfTextFromBuffer(buffer);
}

function splitText(text: string, chunkSize = 400, overlap = 80) {
  const chunks: string[] = [];
  let start = 0;

  while (start < text.length) {
    const end = start + chunkSize;
    chunks.push(text.slice(start, end));
    start = end - overlap;
  }
  return chunks;
}

function keywordScore(chunk: string, query: string) {
  const cw = chunk.toLowerCase().split(/\W+/);
  const qw = query.toLowerCase().split(/\W+/);
  return qw.reduce((s, q) => s + cw.filter(w => w === q).length, 0);
}

async function createRagFromText(raw: string) {
  const chunks = splitText(raw);

  const llm = new ChatOpenAI({
    apiKey: process.env.OPENROUTER_API_KEY,
    model: "xiaomi/mimo-v2-flash:free",
    temperature: 0,
    configuration: { baseURL: "https://openrouter.ai/api/v1" },
  });

  const prompt = new PromptTemplate({
    inputVariables: ["context", "question"],
    template: `
Answer ONLY from the context below.
If not found, say "I don't know based on the document."

Context:
{context}

Question:
{question}
`,
  });

  return async function ask(question: string) {
    const relevant = chunks
      .map(c => ({ c, s: keywordScore(c, question) }))
      .filter(x => x.s > 0)
      .sort((a, b) => b.s - a.s)
      .slice(0, 3)
      .map(x => x.c);

    if (relevant.length === 0) {
      return "I don't know based on the document.";
    }

    const formatted = await prompt.format({
      context: relevant.join("\n\n"),
      question,
    });

    const res = await llm.invoke(formatted);
    return res.content;
  };
}

export async function createRagFromPdfPath(pdfPath = DEFAULT_PDF_PATH) {
  const raw = await loadPdfTextFromPath(pdfPath);
  return createRagFromText(raw);
}

export async function createRagFromPdfBuffer(buffer: Buffer) {
  const raw = await loadPdfTextFromBuffer(buffer);
  return createRagFromText(raw);
}

//exporting streaming versions that work with both file paths and buffers, matching your existing pattern
export async function createRagFromPdfPathStreaming(pdfPath = DEFAULT_PDF_PATH) {
  const raw = await loadPdfTextFromPath(pdfPath);
  return createRagFromTextStreaming(raw);
}

export async function createRagFromPdfBufferStreaming(buffer: Buffer) {
  const raw = await loadPdfTextFromBuffer(buffer);
  return createRagFromTextStreaming(raw);
}