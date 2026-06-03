import { useState, useEffect, useCallback } from "react";
import { Brain, Mic } from "lucide-react";
import UploadZone from "./components/UploadZone";
import DocumentList from "./components/DocumentList";
import ChatInterface from "./components/ChatInterface";
import VoiceQnA from "./pages/VoiceQnA";
import { listDocuments, deleteDocument } from "./api";

export default function App() {
  const [documents, setDocuments] = useState([]);
  const [selectedDocId, setSelectedDocId] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [loadingDocs, setLoadingDocs] = useState(true);
  const [page, setPage] = useState("chat"); // "chat" | "voice"

  const fetchDocuments = useCallback(async () => {
    try {
      const docs = await listDocuments();
      setDocuments(docs);
    } catch {
      // Backend may not be running yet; silently fail
    } finally {
      setLoadingDocs(false);
    }
  }, []);

  useEffect(() => {
    fetchDocuments();
  }, [fetchDocuments]);

  const handleUploadSuccess = (result) => {
    setDocuments((prev) => {
      const exists = prev.find((d) => d.doc_id === result.doc_id);
      if (exists) return prev;
      return [...prev, { doc_id: result.doc_id, filename: result.filename, chunk_count: result.chunk_count }];
    });
    setSelectedDocId(result.doc_id);
  };

  const handleDelete = async (docId) => {
    setDeleting(docId);
    try {
      await deleteDocument(docId);
      setDocuments((prev) => prev.filter((d) => d.doc_id !== docId));
      if (selectedDocId === docId) setSelectedDocId(null);
    } catch {
      // handle silently
    } finally {
      setDeleting(null);
    }
  };

  // ── Voice Q&A full-screen page ─────────────────────────────────────────────
  if (page === "voice") {
    return (
      <VoiceQnA
        documents={documents}
        onBack={() => setPage("chat")}
      />
    );
  }

  // ── Text Q&A page (default) ────────────────────────────────────────────────
  return (
    <div className="flex h-screen bg-slate-950 text-slate-100 overflow-hidden">
      {/* Sidebar */}
      <aside className="w-72 shrink-0 flex flex-col border-r border-slate-800 bg-slate-900">
        {/* Logo */}
        <div className="px-4 py-4 border-b border-slate-800 flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-violet-600 flex items-center justify-center shrink-0">
            <Brain className="w-4 h-4 text-white" />
          </div>
          <div>
            <p className="text-sm font-bold text-slate-100 leading-tight">DocMind</p>
            <p className="text-xs text-slate-500 leading-tight">Vectorless RAG</p>
          </div>
        </div>

        {/* Upload */}
        <div className="px-4 py-4 border-b border-slate-800">
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-widest mb-3">
            Upload Document
          </p>
          <UploadZone onUploadSuccess={handleUploadSuccess} />
        </div>

        {/* Document list */}
        <div className="flex-1 overflow-y-auto px-4 py-4">
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-widest mb-1">
            Documents ({documents.length})
          </p>
          {loadingDocs ? (
            <div className="text-xs text-slate-600 mt-4 text-center">Loading...</div>
          ) : (
            <DocumentList
              documents={documents}
              selectedDocId={selectedDocId}
              onSelect={setSelectedDocId}
              onDelete={handleDelete}
              deleting={deleting}
            />
          )}
        </div>

        {/* Footer — includes Voice Q&A nav button */}
        <div className="shrink-0 px-4 py-3 border-t border-slate-800 space-y-2">
          <button
            onClick={() => setPage("voice")}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg
              border border-slate-700 text-xs text-slate-400 hover:border-violet-600
              hover:text-violet-300 hover:bg-violet-900/20 transition-colors"
          >
            <Mic className="w-3.5 h-3.5" />
            Switch to Voice Q&amp;A
          </button>
          <p className="text-xs text-slate-600 text-center">
            Powered by BM25 + Gemini 2.5 Flash
          </p>
        </div>
      </aside>

      {/* Main chat area */}
      <main className="flex-1 flex flex-col min-w-0 bg-slate-950">
        <ChatInterface selectedDocId={selectedDocId} documents={documents} />
      </main>
    </div>
  );
}
