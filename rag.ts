import "dotenv/config";
import { TextLoader } from "@langchain/classic/document_loaders/fs/text"

async function main() {
    const loader = new TextLoader("data/notes.txt");
    const docs = await loader.load();

    console.log("LOADED DOCUMENTS:");
    console.log(docs);
}

main().catch(console.error);