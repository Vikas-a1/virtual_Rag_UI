import { FileText, Trash2, Loader2, FileBox } from "lucide-react";

export default function DocumentList({ documents, selectedDocId, onSelect, onDelete, deleting }) {
  if (documents.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 py-6 text-slate-500">
        <FileBox className="w-8 h-8" />
        <p className="text-sm">No documents yet</p>
      </div>
    );
  }

  return (
    <ul className="space-y-2 mt-2">
      {/* "All documents" option */}
      <li>
        <button
          onClick={() => onSelect(null)}
          className={`w-full flex items-center gap-2 rounded-lg px-3 py-2 text-sm transition-colors
            ${selectedDocId === null
              ? "bg-violet-600 text-white"
              : "text-slate-300 hover:bg-slate-700"}`}
        >
          <FileText className="w-4 h-4 shrink-0" />
          <span className="truncate font-medium">All documents</span>
        </button>
      </li>

      {documents.map((doc) => (
        <li key={doc.doc_id}>
          <div
            className={`flex items-center gap-2 rounded-lg px-3 py-2 text-sm transition-colors group
              ${selectedDocId === doc.doc_id
                ? "bg-violet-600 text-white"
                : "text-slate-300 hover:bg-slate-700"}`}
          >
            <button
              onClick={() => onSelect(doc.doc_id)}
              className="flex items-center gap-2 flex-1 min-w-0 text-left"
            >
              <FileText className="w-4 h-4 shrink-0" />
              <div className="min-w-0">
                <p className="truncate font-medium">{doc.filename}</p>
                <p className={`text-xs ${selectedDocId === doc.doc_id ? "text-violet-200" : "text-slate-500"}`}>
                  {doc.chunk_count} chunks
                </p>
              </div>
            </button>
            <button
              onClick={() => onDelete(doc.doc_id)}
              disabled={deleting === doc.doc_id}
              className={`shrink-0 p-1 rounded opacity-0 group-hover:opacity-100 transition-opacity
                ${selectedDocId === doc.doc_id
                  ? "hover:bg-violet-700 text-violet-200"
                  : "hover:bg-slate-600 text-slate-400"}`}
              title="Delete document"
            >
              {deleting === doc.doc_id ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Trash2 className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        </li>
      ))}
    </ul>
  );
}
