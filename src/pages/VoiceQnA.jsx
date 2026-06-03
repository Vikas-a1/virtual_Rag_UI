import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft, Mic, MicOff, FileText, Trash2, Brain,
  Loader2, AlertCircle, Radio, Volume2, Zap,
} from "lucide-react";
import { useDocMindLive } from "../hooks/useDocMindLive";

// ─── Phase config ─────────────────────────────────────────────────────────────
const PHASE_CONFIG = {
  idle: {
    label    : "Ready to start",
    sublabel : "Select a document and start your voice session",
    ringColor: "border-slate-700",
    glowColor: "",
    iconColor: "text-slate-400",
    bgColor  : "bg-slate-800",
    pulse    : false,
  },
  connecting: {
    label    : "Connecting…",
    sublabel : "Establishing WebRTC connection",
    ringColor: "border-yellow-500",
    glowColor: "shadow-yellow-500/30",
    iconColor: "text-yellow-400",
    bgColor  : "bg-yellow-900/20",
    pulse    : true,
  },
  ready: {
    label    : "Ready — ask a question",
    sublabel : "Speak clearly into your microphone",
    ringColor: "border-emerald-500",
    glowColor: "shadow-emerald-500/25",
    iconColor: "text-emerald-400",
    bgColor  : "bg-emerald-900/20",
    pulse    : false,
  },
  listening: {
    label    : "Listening…",
    sublabel : "Go ahead, I'm hearing you",
    ringColor: "border-red-500",
    glowColor: "shadow-red-500/30",
    iconColor: "text-red-400",
    bgColor  : "bg-red-900/20",
    pulse    : true,
  },
  thinking: {
    label    : "Processing…",
    sublabel : "DocMind is thinking about your question",
    ringColor: "border-amber-500",
    glowColor: "shadow-amber-500/25",
    iconColor: "text-amber-400",
    bgColor  : "bg-amber-900/20",
    pulse    : true,
  },
  speaking: {
    label    : "DocMind is speaking",
    sublabel : "Listen to the response",
    ringColor: "border-violet-500",
    glowColor: "shadow-violet-500/30",
    iconColor: "text-violet-400",
    bgColor  : "bg-violet-900/20",
    pulse    : true,
  },
};

// ─── Phase ring animation ─────────────────────────────────────────────────────
function PhaseRings({ phase }) {
  const cfg = PHASE_CONFIG[phase] ?? PHASE_CONFIG.idle;
  return (
    <div className="relative flex items-center justify-center">
      {/* Outer ping ring (visible when active) */}
      {cfg.pulse && (
        <span
          className={`absolute inline-flex h-40 w-40 rounded-full border-2 ${cfg.ringColor} opacity-30 animate-ping`}
        />
      )}
      {/* Mid ring */}
      <span
        className={`absolute inline-flex h-32 w-32 rounded-full border-2 ${cfg.ringColor} opacity-50`}
      />
      {/* Inner button */}
      <div
        className={`relative z-10 flex h-24 w-24 items-center justify-center rounded-full border-2 ${cfg.ringColor} ${cfg.bgColor} shadow-xl ${cfg.glowColor} transition-all duration-500`}
      >
        {phase === "connecting" ? (
          <Loader2 className={`h-9 w-9 ${cfg.iconColor} animate-spin`} />
        ) : phase === "thinking" ? (
          <Zap className={`h-9 w-9 ${cfg.iconColor}`} />
        ) : phase === "speaking" ? (
          <Volume2 className={`h-9 w-9 ${cfg.iconColor}`} />
        ) : phase === "listening" ? (
          <Radio className={`h-9 w-9 ${cfg.iconColor}`} />
        ) : (
          <Mic className={`h-9 w-9 ${cfg.iconColor}`} />
        )}
      </div>
    </div>
  );
}

// ─── Transcript bubble ────────────────────────────────────────────────────────
function Bubble({ item }) {
  const isUser = !item.isModel;
  return (
    <div className={`flex gap-3 ${isUser ? "flex-row-reverse" : "flex-row"}`}>
      <div
        className={`shrink-0 w-8 h-8 rounded-full flex items-center justify-center
          ${isUser ? "bg-violet-600" : "bg-slate-700"}`}
      >
        {isUser ? (
          <Mic className="w-4 h-4 text-white" />
        ) : (
          <Brain className="w-4 h-4 text-violet-300" />
        )}
      </div>
      <div className={`max-w-[78%] flex flex-col ${isUser ? "items-end" : "items-start"}`}>
        <p className="text-[10px] font-medium uppercase tracking-widest mb-1 text-slate-500">
          {isUser ? "You" : "DocMind"}
        </p>
        <div
          className={`rounded-2xl px-4 py-3 text-sm leading-relaxed
            ${isUser
              ? "bg-violet-600 text-white rounded-tr-sm"
              : "bg-slate-800 border border-slate-700 text-slate-100 rounded-tl-sm"}
            ${!item.sealed ? "border-b-2 border-b-violet-500/40" : ""}`}
        >
          {item.text}
          {!item.sealed && (
            <span className="ml-1 inline-block w-0.5 h-3.5 bg-current align-middle animate-pulse" />
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Document selector ────────────────────────────────────────────────────────
function DocSelector({ documents, selectedDocId, onChange, disabled }) {
  return (
    <div className="flex items-center gap-2">
      <FileText className="w-4 h-4 text-slate-500 shrink-0" />
      <select
        value={selectedDocId ?? ""}
        onChange={(e) => onChange(e.target.value || null)}
        disabled={disabled}
        className="flex-1 bg-slate-800 border border-slate-700 text-sm text-slate-200
          rounded-lg px-3 py-2 outline-none focus:border-violet-600 disabled:opacity-50
          disabled:cursor-not-allowed transition-colors cursor-pointer"
      >
        <option value="">All documents</option>
        {documents.map((d) => (
          <option key={d.doc_id} value={d.doc_id}>
            {d.filename}
          </option>
        ))}
      </select>
    </div>
  );
}

// ─── Main page ─────────────────────────────────────────────────────────────────
export default function VoiceQnA({ documents, onBack }) {
  const [selectedDocId, setSelectedDocId] = useState(null);
  const transcriptEndRef = useRef(null);

  const { isActive, isConnecting, error, phase, transcripts, start, stop, clearTranscripts } =
    useDocMindLive();

  const isLive   = isActive || isConnecting;
  const cfg      = PHASE_CONFIG[phase] ?? PHASE_CONFIG.idle;
  const hasNoDocs = documents.length === 0;

  // Auto-scroll transcripts
  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [transcripts]);

  const handleToggle = () => {
    if (isLive) {
      stop();
    } else {
      start(selectedDocId);
    }
  };

  return (
    <div className="flex flex-col h-screen bg-slate-950 text-slate-100 overflow-hidden">

      {/* ── Header ─────────────────────────────────────────────────────────── */}
      <header className="shrink-0 flex items-center gap-3 px-5 py-4 border-b border-slate-800 bg-slate-900">
        <button
          onClick={() => { stop(); onBack(); }}
          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors"
          title="Back to text Q&A"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-2 flex-1">
          <div className="w-7 h-7 rounded-lg bg-violet-600 flex items-center justify-center shrink-0">
            <Brain className="w-4 h-4 text-white" />
          </div>
          <div>
            <p className="text-sm font-bold text-slate-100 leading-tight">DocMind</p>
            <p className="text-xs text-slate-500 leading-tight">Voice Q&amp;A</p>
          </div>
        </div>

        {/* Session status badge */}
        {isLive && (
          <div className={`flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full border
            ${isActive
              ? "border-emerald-600 bg-emerald-900/30 text-emerald-300"
              : "border-yellow-600 bg-yellow-900/30 text-yellow-300"}`}>
            <span className={`w-1.5 h-1.5 rounded-full ${isActive ? "bg-emerald-400 animate-pulse" : "bg-yellow-400"}`} />
            {isActive ? "Live" : "Connecting"}
          </div>
        )}
      </header>

      {/* ── Controls ───────────────────────────────────────────────────────── */}
      <div className="shrink-0 px-5 py-3 border-b border-slate-800 space-y-3">
        <DocSelector
          documents={documents}
          selectedDocId={selectedDocId}
          onChange={setSelectedDocId}
          disabled={isLive}
        />

        {/* No-documents warning */}
        {hasNoDocs && (
          <div className="flex items-center gap-2 text-xs text-amber-400 bg-amber-900/20 border border-amber-800/50 rounded-lg px-3 py-2">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            Upload a document first to ground the voice session in your content.
          </div>
        )}

        {/* Error banner */}
        {error && (
          <div className="flex items-center gap-2 text-xs text-red-400 bg-red-900/20 border border-red-800/50 rounded-lg px-3 py-2">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            {error}
          </div>
        )}
      </div>

      {/* ── Voice interface ─────────────────────────────────────────────────── */}
      <div className="shrink-0 flex flex-col items-center justify-center gap-6 py-8 px-5">
        <PhaseRings phase={phase} />

        {/* Phase text */}
        <div className="text-center space-y-1">
          <p className={`text-base font-semibold ${cfg.iconColor} transition-colors duration-300`}>
            {cfg.label}
          </p>
          <p className="text-xs text-slate-500">{cfg.sublabel}</p>
        </div>

        {/* Start / Stop button */}
        <button
          onClick={handleToggle}
          disabled={hasNoDocs && !isLive}
          className={`flex items-center gap-2 px-6 py-2.5 rounded-full text-sm font-semibold
            transition-all duration-200 disabled:opacity-40 disabled:cursor-not-allowed
            ${isLive
              ? "bg-red-600 hover:bg-red-500 text-white"
              : "bg-violet-600 hover:bg-violet-500 text-white"}`}
        >
          {isConnecting ? (
            <><Loader2 className="w-4 h-4 animate-spin" /> Connecting…</>
          ) : isActive ? (
            <><MicOff className="w-4 h-4" /> End Session</>
          ) : (
            <><Mic className="w-4 h-4" /> Start Voice Session</>
          )}
        </button>
      </div>

      {/* ── Transcript area ─────────────────────────────────────────────────── */}
      <div className="flex-1 flex flex-col min-h-0 border-t border-slate-800">
        {/* Transcript header */}
        <div className="shrink-0 flex items-center justify-between px-5 py-2.5 border-b border-slate-800/60">
          <span className="text-xs font-semibold text-slate-500 uppercase tracking-widest">
            Live Transcript
          </span>
          {transcripts.length > 0 && (
            <button
              onClick={clearTranscripts}
              className="flex items-center gap-1 text-xs text-slate-600 hover:text-slate-400 transition-colors"
            >
              <Trash2 className="w-3 h-3" />
              Clear
            </button>
          )}
        </div>

        {/* Transcript scroll area */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {transcripts.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full gap-3 text-center py-8">
              <div className="w-12 h-12 rounded-xl bg-slate-800/60 border border-slate-700/50 flex items-center justify-center">
                <Mic className="w-6 h-6 text-slate-600" />
              </div>
              <div>
                <p className="text-slate-400 text-sm font-medium">No transcript yet</p>
                <p className="text-slate-600 text-xs mt-1">
                  {isActive
                    ? "Start speaking — your questions and DocMind's answers appear here"
                    : "Start a voice session to see live transcripts"}
                </p>
              </div>
            </div>
          ) : (
            <>
              {transcripts.map((item, i) => (
                <Bubble key={i} item={item} />
              ))}
              <div ref={transcriptEndRef} />
            </>
          )}
        </div>
      </div>

      {/* ── Footer hint ─────────────────────────────────────────────────────── */}
      <div className="shrink-0 px-5 py-2 border-t border-slate-800">
        <p className="text-xs text-slate-700 text-center">
          Powered by WebRTC · Gemini Live API · fastrtc
        </p>
      </div>
    </div>
  );
}
