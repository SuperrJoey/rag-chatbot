before we were doing:
    /ask calls ask(message)
    retrieves relevant chunks
    prompts the prompt
    calls llm.invoke(formatted), waits for full resposne
    returns res.content as a single string

for streaming:
    still retrieve chunks the same way
    format the prompt the same way
    calls llm.stream() instead of llm.invoke()
    send tokens as they arrive via Server-Sent Events(SSE)

llm.invoke() — Blocking / full response
What it does?
Sends the prompt to the LLM
Waits until the model finishes generating
Returns the entire response at once

llm.stream() — Streaming / token-by-token
What it does?
Starts returning output as the model generates it
You receive chunks (tokens or partial text) incrementally