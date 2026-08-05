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
