import axios from "axios";

const BASE_URL = "http://localhost:8000/api";

const api = axios.create({
  baseURL: BASE_URL,
});

export async function uploadDocument(file, onProgress) {
  const formData = new FormData();
  formData.append("file", file);
  const response = await api.post("/upload", formData, {
    headers: { "Content-Type": "multipart/form-data" },
    onUploadProgress: (e) => {
      if (onProgress && e.total) {
        onProgress(Math.round((e.loaded * 100) / e.total));
      }
    },
  });
  return response.data;
}

export async function listDocuments() {
  const response = await api.get("/documents");
  return response.data;
}

export async function deleteDocument(docId) {
  const response = await api.delete(`/documents/${docId}`);
  return response.data;
}

export async function askQuestion(question, docId = null, threadId = null) {
  const payload = { question };
  if (docId) payload.doc_id = docId;
  if (threadId) payload.thread_id = threadId;
  const response = await api.post("/ask", payload);
  return response.data;
}

/**
 * Stream ask via SSE. Callbacks: onEvent(eventObject).
 * Resolves with the final `done` payload.
 */
export async function askQuestionStream(question, docId = null, threadId = null, onEvent) {
  const payload = { question };
  if (docId) payload.doc_id = docId;
  if (threadId) payload.thread_id = threadId;

  const response = await fetch(`${BASE_URL}/ask/stream`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    let detail = "Stream request failed";
    try {
      const err = await response.json();
      detail = err.detail || detail;
    } catch {
      /* ignore */
    }
    throw new Error(detail);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let donePayload = null;

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const parts = buffer.split("\n\n");
    buffer = parts.pop() || "";

    for (const part of parts) {
      const line = part
        .split("\n")
        .map((l) => l.trim())
        .find((l) => l.startsWith("data:"));
      if (!line) continue;
      const raw = line.replace(/^data:\s*/, "");
      let event;
      try {
        event = JSON.parse(raw);
      } catch {
        continue;
      }
      if (onEvent) onEvent(event);
      if (event.type === "done") donePayload = event;
      if (event.type === "error") {
        throw new Error(event.detail || "Pipeline error");
      }
    }
  }

  if (!donePayload) {
    throw new Error("Stream ended without a final answer");
  }
  return donePayload;
}
