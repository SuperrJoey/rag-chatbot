import "dotenv/config";
import express from "express";
import cors from "cors";
import multer from "multer";
import crypto from "crypto";
import { createRequire } from "module";
import { createRagFromPdfBuffer, createRagFromPdfBufferStreaming, createRagFromPdfPath, createRagFromPdfPathStreaming } from "./rag.js";

const require = createRequire(import.meta.url);
// @ts-ignore - pdf-parse/lib/pdf-parse exists but TypeScript doesn't resolve it
const pdf = require("pdf-parse/lib/pdf-parse");

console.log("STARTING....\n");

const app = express();
app.use(cors());
app.use(express.json());

type AskFn = (question: string) => Promise<unknown>;
type AskStreamingFn = (question: string, onToken: (token: string) => void) => Promise<void>;

const askByDocumentId = new Map<string, AskFn>();
const askStreamingByDocumentId = new Map<string, AskStreamingFn>();

// default document (your existing notes.pdf)
askByDocumentId.set("default", await createRagFromPdfPath());

askStreamingByDocumentId.set("default", await createRagFromPdfPathStreaming());

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 }, // 15MB
  fileFilter: (_req, file, cb) => {
    const isPdf =
      file.mimetype === "application/pdf" ||
      file.originalname.toLowerCase().endsWith(".pdf");
    if (!isPdf) {
      cb(new Error("Only PDF files are allowed."));
      return;
    }
    cb(null, true);
  },
});

app.post("/upload", upload.single("file"), async (req, res) => {
  try {
    const buffer = req.file?.buffer;
    if (!buffer) {
      res.status(400).json({ error: "Missing file. Send multipart/form-data with field name 'file'." });
      return;
    }

    const documentId = crypto.randomUUID();
    
    // Extract PDF metadata (including page count)
    const pdfData = await pdf(buffer) as any;
    // pdf-parse returns numpages property
    const pageCount = pdfData.numpages || pdfData.pages || 0;
    
    console.log("PDF Data structure:", Object.keys(pdfData));
    console.log("PDF uploaded - Pages:", pageCount, "numpages:", pdfData.numpages, "Filename:", req.file?.originalname);
    
    const ask = await createRagFromPdfBuffer(buffer);
    askByDocumentId.set(documentId, ask);

    const askStreaming = await createRagFromPdfBufferStreaming(buffer);
    askStreamingByDocumentId.set(documentId, askStreaming);
    
    const response = {
      documentId,
      filename: req.file?.originalname,
      size: req.file?.size,
      pageCount: pageCount || 0,
    };

    
    res.json(response);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    res.status(500).json({ error: msg });
  }
});

app.post("/ask", async (req, res) => {
  try {
    const { message, documentId, stream } = req.body ?? {};

    if (typeof message !== "string" || message.trim().length === 0) {
      res.status(400).json({ error: "message is required" });
      return;
    }

    const id = typeof documentId === "string" && documentId.length > 0 ? documentId : "default";
    const useStreaming = stream === true;

    if (useStreaming) {
      // STREAMING MODE (better UX, shows progress)
      const askStreaming = askStreamingByDocumentId.get(id);
      if (!askStreaming) {
        res.status(404).json({ error: "Unknown documentId. Upload a PDF first." });
        return;
      }

      res.setHeader("Content-Type", "text/event-stream");
      res.setHeader("Cache-Control", "no-cache");
      res.setHeader("Connection", "keep-alive");
      res.setHeader("Access-Control-Allow-Origin", "*");

      await askStreaming(message, (token) => {
        res.write(`data: ${JSON.stringify({ token })}\n\n`);
      });

      res.write("data: [DONE]\n\n");
      res.end();
    } else {
      // NON-STREAMING MODE (faster, simpler)
      const ask = askByDocumentId.get(id);
      if (!ask) {
        res.status(404).json({ error: "Unknown documentId. Upload a PDF first." });
        return;
      }

      const answer = await ask(message);
      res.json({ answer, documentId: id });
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (req.body?.stream === true) {
      res.write(`data: ${JSON.stringify({ error: msg })}\n\n`);
      res.end();
    } else {
      res.status(500).json({ error: msg });
    }
  }
});

app.listen(3000, () => {
        console.log("Server is running on port 3000");
})