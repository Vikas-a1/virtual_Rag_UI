import { useState, useRef } from "react";
import { UploadCloud, FileText, AlertCircle, CheckCircle2, Loader2 } from "lucide-react";
import { uploadDocument } from "../api";

export default function UploadZone({ onUploadSuccess }) {
  const [isDragging, setIsDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);
  const inputRef = useRef(null);

  const handleFile = async (file) => {
    if (!file) return;
    const name = file.name.toLowerCase();
    if (!name.endsWith(".pdf") && !name.endsWith(".docx")) {
      setError("Only PDF (.pdf) and Word (.docx) files are supported.");
      setSuccess(null);
      return;
    }
    setError(null);
    setSuccess(null);
    setUploading(true);
    setProgress(0);
    try {
      const result = await uploadDocument(file, setProgress);
      setSuccess(`"${result.filename}" uploaded — ${result.chunk_count} chunks indexed.`);
      onUploadSuccess(result);
    } catch (err) {
      const msg = err.response?.data?.detail || "Upload failed. Please try again.";
      setError(msg);
    } finally {
      setUploading(false);
      setProgress(0);
    }
  };

  const onDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    handleFile(file);
  };

  const onInputChange = (e) => {
    const file = e.target.files?.[0];
    handleFile(file);
    e.target.value = "";
  };

  return (
    <div className="w-full">
      <div
        onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={onDrop}
        onClick={() => !uploading && inputRef.current?.click()}
        className={`relative flex flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed p-8 cursor-pointer transition-all duration-200
          ${isDragging ? "border-violet-400 bg-violet-950/40" : "border-slate-600 hover:border-violet-500 hover:bg-slate-800/50"}
          ${uploading ? "cursor-not-allowed opacity-70" : ""}`}
      >
        <input
          ref={inputRef}
          type="file"
          accept=".pdf,.docx"
          className="hidden"
          onChange={onInputChange}
          disabled={uploading}
        />

        {uploading ? (
          <>
            <Loader2 className="w-10 h-10 text-violet-400 animate-spin" />
            <p className="text-sm text-slate-300 font-medium">Uploading... {progress}%</p>
            <div className="w-full max-w-xs bg-slate-700 rounded-full h-1.5 mt-1">
              <div
                className="bg-violet-500 h-1.5 rounded-full transition-all duration-300"
                style={{ width: `${progress}%` }}
              />
            </div>
          </>
        ) : (
          <>
            <UploadCloud className={`w-10 h-10 ${isDragging ? "text-violet-400" : "text-slate-400"}`} />
            <div className="text-center">
              <p className="text-sm font-semibold text-slate-200">
                Drag & drop or <span className="text-violet-400">click to upload</span>
              </p>
              <p className="text-xs text-slate-500 mt-1">PDF or DOCX — up to any size</p>
            </div>
          </>
        )}
      </div>

      {error && (
        <div className="mt-3 flex items-start gap-2 rounded-lg bg-red-950/50 border border-red-800 px-3 py-2 text-sm text-red-300">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {success && (
        <div className="mt-3 flex items-start gap-2 rounded-lg bg-emerald-950/50 border border-emerald-700 px-3 py-2 text-sm text-emerald-300">
          <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
          <span>{success}</span>
        </div>
      )}
    </div>
  );
}
