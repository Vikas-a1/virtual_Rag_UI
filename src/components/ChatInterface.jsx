import { useState, useRef, useEffect, useCallback } from "react";
import {
  Send, Loader2, Bot, User, ChevronDown, ChevronUp,
  AlertCircle, Sparkles, Mic, Volume2, VolumeX, Square,
} from "lucide-react";
import { askQuestionStream } from "../api";

function SourceChunks({ chunks }) {
  const [open, setOpen] = useState(false);
  if (!chunks || chunks.length === 0) return null;

  return (
    <div className="mt-2">
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-1 text-xs text-slate-400 hover:text-violet-400 transition-colors"
      >
        {open ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
        {open ? "Hide" : "Show"} {chunks.length} source chunk{chunks.length > 1 ? "s" : ""}
      </button>
      {open && (
        <div className="mt-2 space-y-2">
          {chunks.map((chunk, i) => (
            <div
              key={i}
              className="rounded-lg border border-slate-700 bg-slate-800/60 px-3 py-2 text-xs text-slate-400 leading-relaxed max-h-32 overflow-y-auto"
            >
              <span className="text-violet-400 font-semibold mr-1">Chunk {i + 1}:</span>
              {chunk.length > 400 ? chunk.slice(0, 400) + "…" : chunk}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function ThoughtsPanel({ thoughts, open, onToggle, streaming }) {
  if (!thoughts || thoughts.length === 0) return null;
  return (
    <div className="mt-2 w-full">
      <button
        onClick={onToggle}
        className="flex items-center gap-1.5 text-xs text-slate-500 hover:text-violet-400 transition-colors"
      >
        {open ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
        {streaming ? "Thinking…" : "Thoughts"}
        <span className="text-slate-600">({thoughts.length})</span>
      </button>
      {open && (
        <div className="mt-1.5 rounded-lg border border-slate-700/80 bg-slate-900/60 px-3 py-2 space-y-1.5 max-h-40 overflow-y-auto">
          {thoughts.map((t, i) => (
            <div key={i} className="text-[11px] text-slate-400 leading-snug flex gap-2">
              <span className="text-violet-500/80 shrink-0 font-mono">{t.node}</span>
              <span>{t.content}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function Message({ msg, msgIdx, onSpeak, onStopSpeak, isSpeaking, ttsSupported }) {
  const isUser = msg.role === "user";
  const [thoughtsOpen, setThoughtsOpen] = useState(!!msg.streaming);
  return (
    <div className={`flex gap-3 ${isUser ? "flex-row-reverse" : "flex-row"}`}>
      <div className={`shrink-0 w-8 h-8 rounded-full flex items-center justify-center
        ${isUser ? "bg-violet-600" : "bg-slate-700"}`}>
        {isUser ? <User className="w-4 h-4 text-white" /> : <Bot className="w-4 h-4 text-violet-300" />}
      </div>
      <div className={`max-w-[80%] ${isUser ? "items-end" : "items-start"} flex flex-col`}>
        {!isUser && (
          <ThoughtsPanel
            thoughts={msg.thoughts}
            open={thoughtsOpen || !!msg.streaming}
            onToggle={() => setThoughtsOpen((v) => !v)}
            streaming={!!msg.streaming}
          />
        )}

        <div className={`rounded-2xl px-4 py-3 text-sm leading-relaxed mt-1
          ${isUser
            ? "bg-violet-600 text-white rounded-tr-sm"
            : "bg-slate-800 text-slate-100 rounded-tl-sm border border-slate-700"}`}
        >
          {msg.content || (msg.streaming ? (
            <span className="text-slate-500 inline-flex items-center gap-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin" /> Generating…
            </span>
          ) : null)}
          {msg.streaming && msg.content ? (
            <span className="inline-block w-1.5 h-3.5 ml-0.5 bg-violet-400 animate-pulse align-middle" />
          ) : null}
        </div>

        {/* TTS button — only on assistant messages */}
        {!isUser && ttsSupported && !msg.error && !msg.streaming && msg.content && (
          <button
            onClick={isSpeaking ? onStopSpeak : () => onSpeak(msg.content, msgIdx)}
            className="mt-1.5 flex items-center gap-1 text-xs text-slate-500 hover:text-violet-400 transition-colors"
          >
            {isSpeaking ? (
              <><Square className="w-3 h-3 fill-current" /> Stop</>
            ) : (
              <><Volume2 className="w-3 h-3" /> Read aloud</>
            )}
          </button>
        )}

        {!isUser && msg.sourceChunks && <SourceChunks chunks={msg.sourceChunks} />}

        {!isUser && !msg.error && !msg.streaming && (msg.confidence != null || msg.rewrittenQuery || msg.route) && (
          <div className="mt-1.5 flex flex-wrap gap-2 text-[11px] text-slate-500">
            {msg.route && (
              <span className="px-1.5 py-0.5 rounded border border-slate-700 text-slate-400">
                {msg.route === "general" ? "general" : "documents"}
              </span>
            )}
            {msg.confidence != null && (
              <span title="Answer grounding confidence">
                Confidence {(Number(msg.confidence) * 100).toFixed(0)}%
              </span>
            )}
            {msg.rewrittenQuery && (
              <span className="truncate max-w-[220px]" title={msg.rewrittenQuery}>
                Query: {msg.rewrittenQuery}
              </span>
            )}
          </div>
        )}

        {msg.error && (
          <div className="mt-1 flex items-center gap-1 text-xs text-red-400">
            <AlertCircle className="w-3 h-3" />
            {msg.error}
          </div>
        )}
      </div>
    </div>
  );
}

export default function ChatInterface({ selectedDocId, documents }) {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [interimText, setInterimText] = useState("");
  const [autoSpeak, setAutoSpeak] = useState(false);
  const [speakingMsgIdx, setSpeakingMsgIdx] = useState(null);
  const [threadId, setThreadId] = useState(() => crypto.randomUUID());

  const bottomRef = useRef(null);
  const textareaRef = useRef(null);
  const recognitionRef = useRef(null);
  const sendQuestionRef = useRef(null);
  const finalTranscriptRef = useRef("");
  const cancelledRef = useRef(false);
  const prevMsgCountRef = useRef(0);

  // Feature detection (stable — checked once on mount)
  const voiceInputSupported = !!(window.SpeechRecognition || window.webkitSpeechRecognition);
  const ttsSupported = !!window.speechSynthesis;

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // Cleanup recognition and TTS when component unmounts
  useEffect(() => {
    return () => {
      recognitionRef.current?.abort();
      window.speechSynthesis?.cancel();
    };
  }, []);

  // ─── TTS helpers ────────────────────────────────────────────────────────────

  const stopSpeaking = useCallback(() => {
    window.speechSynthesis?.cancel();
    setSpeakingMsgIdx(null);
  }, []);

  const startNewThread = useCallback(() => {
    stopSpeaking();
    setThreadId(crypto.randomUUID());
    setMessages([]);
    prevMsgCountRef.current = 0;
  }, [stopSpeaking]);

  // New document context → new conversation thread
  useEffect(() => {
    startNewThread();
  }, [selectedDocId]); // eslint-disable-line react-hooks/exhaustive-deps

  const speakText = useCallback((text, idx) => {
    if (!ttsSupported) return;
    stopSpeaking();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.onend = () => setSpeakingMsgIdx(null);
    utterance.onerror = () => setSpeakingMsgIdx(null);
    setSpeakingMsgIdx(idx);
    window.speechSynthesis.speak(utterance);
  }, [ttsSupported, stopSpeaking]);

  // Auto-speak new assistant messages when autoSpeak is on
  useEffect(() => {
    const newCount = messages.length;
    if (!autoSpeak || !ttsSupported || newCount <= prevMsgCountRef.current) return;
    prevMsgCountRef.current = newCount;
    const lastMsg = messages[newCount - 1];
    if (lastMsg.role === "assistant" && !lastMsg.error) {
      speakText(lastMsg.content, newCount - 1);
    }
  }, [messages, autoSpeak, ttsSupported, speakText]);

  // ─── Question sending ────────────────────────────────────────────────────────

  const selectedDoc = documents.find((d) => d.doc_id === selectedDocId);
  const contextLabel = selectedDoc ? `"${selectedDoc.filename}"` : "all documents";

  const sendQuestion = useCallback(async (question) => {
    const text = question.trim();
    if (!text || loading) return;

    setMessages((prev) => [
      ...prev,
      { role: "user", content: text },
      { role: "assistant", content: "", thoughts: [], streaming: true },
    ]);
    setLoading(true);

    try {
      const result = await askQuestionStream(text, selectedDocId, threadId, (event) => {
        if (event.type === "start" && event.thread_id) {
          setThreadId(event.thread_id);
        }
        if (event.type === "thought") {
          setMessages((prev) => {
            const next = [...prev];
            const last = { ...next[next.length - 1] };
            if (last.role !== "assistant") return prev;
            const thoughts = [...(last.thoughts || [])];
            // Prefer latest status=end line per node; keep start lines as progress.
            thoughts.push({ node: event.node, content: event.content });
            last.thoughts = thoughts;
            next[next.length - 1] = last;
            return next;
          });
        }
        if (event.type === "token") {
          setMessages((prev) => {
            const next = [...prev];
            const last = { ...next[next.length - 1] };
            if (last.role !== "assistant") return prev;
            last.content = (last.content || "") + (event.content || "");
            next[next.length - 1] = last;
            return next;
          });
        }
      });

      if (result.thread_id) setThreadId(result.thread_id);
      setMessages((prev) => {
        const next = [...prev];
        const last = { ...next[next.length - 1] };
        next[next.length - 1] = {
          ...last,
          role: "assistant",
          content: result.answer || last.content || "",
          sourceChunks: result.source_chunks,
          confidence: result.confidence,
          rewrittenQuery: result.rewritten_query,
          citations: result.citations,
          route: result.route,
          streaming: false,
        };
        return next;
      });
    } catch (err) {
      const msg = err.message || err.response?.data?.detail || "Something went wrong. Please try again.";
      setMessages((prev) => {
        const next = [...prev];
        const last = next[next.length - 1];
        if (last?.role === "assistant" && last.streaming) {
          next[next.length - 1] = {
            ...last,
            content: last.content || "Sorry, I encountered an error.",
            error: msg,
            streaming: false,
          };
          return next;
        }
        return [
          ...prev,
          { role: "assistant", content: "Sorry, I encountered an error.", error: msg },
        ];
      });
    } finally {
      setLoading(false);
    }
  }, [loading, selectedDocId, threadId]);

  // Keep a ref so recognition callbacks always call the latest version
  useEffect(() => {
    sendQuestionRef.current = sendQuestion;
  }, [sendQuestion]);

  const handleSend = () => {
    const q = input.trim();
    if (!q || loading) return;
    setInput("");
    sendQuestionRef.current(q);
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  // ─── Voice input helpers ─────────────────────────────────────────────────────

  const stopListening = useCallback((cancel = false) => {
    if (cancel) cancelledRef.current = true;
    recognitionRef.current?.stop();
    recognitionRef.current = null;
    setIsListening(false);
    setInterimText("");
  }, []);

  const startListening = useCallback(() => {
    if (!voiceInputSupported || loading) return;
    cancelledRef.current = false;
    finalTranscriptRef.current = "";
    setInput("");
    setInterimText("");

    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    const recognition = new SR();
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.lang = "en-US";

    recognition.onstart = () => setIsListening(true);

    recognition.onresult = (event) => {
      let interim = "";
      let final = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const t = event.results[i][0].transcript;
        if (event.results[i].isFinal) final += t;
        else interim += t;
      }
      setInterimText(interim);
      if (final) {
        finalTranscriptRef.current = final;
        setInput(final);
        setInterimText("");
      }
    };

    recognition.onend = () => {
      const wasCancelled = cancelledRef.current;
      const text = finalTranscriptRef.current;
      cancelledRef.current = false;
      finalTranscriptRef.current = "";
      setIsListening(false);
      setInterimText("");
      // Auto-send unless the user explicitly cancelled
      if (!wasCancelled && text.trim()) {
        setInput("");
        sendQuestionRef.current(text.trim());
      }
    };

    recognition.onerror = (e) => {
      console.error("Voice input error:", e.error);
      cancelledRef.current = true; // don't auto-send on error
      setIsListening(false);
      setInterimText("");
    };

    recognitionRef.current = recognition;
    recognition.start();
  }, [voiceInputSupported, loading]);

  // ─── Render ──────────────────────────────────────────────────────────────────

  const hasDocuments = documents.length > 0;
  const displayValue = isListening ? interimText : input;

  return (
    <div className="flex flex-col h-full">

      {/* Header */}
      <div className="shrink-0 px-4 py-3 border-b border-slate-800 flex items-center gap-2">
        <Sparkles className="w-4 h-4 text-violet-400" />
        <span className="text-sm text-slate-400 flex-1">
          Asking against <span className="text-violet-300 font-medium">{contextLabel}</span>
        </span>

        {messages.length > 0 && (
          <button
            onClick={startNewThread}
            title="Start a new conversation thread"
            className="text-xs px-2.5 py-1 rounded-full border border-slate-700 text-slate-500 hover:border-violet-600 hover:text-violet-300 transition-colors"
          >
            New chat
          </button>
        )}

        {/* Auto-speak toggle */}
        {ttsSupported && (
          <button
            onClick={() => {
              const next = !autoSpeak;
              setAutoSpeak(next);
              if (!next) stopSpeaking();
            }}
            title={autoSpeak ? "Auto-speak on — click to turn off" : "Auto-speak off — click to turn on"}
            className={`flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full border transition-colors ${
              autoSpeak
                ? "border-violet-600 bg-violet-900/40 text-violet-300"
                : "border-slate-700 text-slate-500 hover:border-slate-600 hover:text-slate-400"
            }`}
          >
            {autoSpeak ? <Volume2 className="w-3 h-3" /> : <VolumeX className="w-3 h-3" />}
            Auto-speak
          </button>
        )}
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
        {messages.length === 0 && (
          <div className="flex flex-col items-center justify-center h-full gap-3 text-center">
            <div className="w-16 h-16 rounded-2xl bg-violet-900/40 border border-violet-700/50 flex items-center justify-center">
              <Bot className="w-8 h-8 text-violet-400" />
            </div>
            <div>
              <p className="text-slate-200 font-semibold">Ask anything about your documents</p>
              <p className="text-slate-500 text-sm mt-1">
                {hasDocuments
                  ? `Currently searching ${contextLabel}`
                  : "Upload a document in the sidebar to get started"}
              </p>
              {voiceInputSupported && hasDocuments && (
                <p className="text-slate-600 text-xs mt-1.5">
                  Tap the mic button to ask by voice
                </p>
              )}
            </div>
            {hasDocuments && (
              <div className="flex flex-wrap gap-2 justify-center mt-2">
                {["Summarize this document", "What are the key points?", "List all topics covered"].map((q) => (
                  <button
                    key={q}
                    onClick={() => { setInput(q); textareaRef.current?.focus(); }}
                    className="text-xs px-3 py-1.5 rounded-full border border-slate-700 text-slate-400 hover:border-violet-600 hover:text-violet-300 transition-colors"
                  >
                    {q}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {messages.map((msg, i) => (
          <Message
            key={i}
            msg={msg}
            msgIdx={i}
            onSpeak={speakText}
            onStopSpeak={stopSpeaking}
            isSpeaking={speakingMsgIdx === i}
            ttsSupported={ttsSupported}
          />
        ))}

        {loading && !(messages.length && messages[messages.length - 1]?.streaming) && (
          <div className="flex gap-3">
            <div className="shrink-0 w-8 h-8 rounded-full bg-slate-700 flex items-center justify-center">
              <Bot className="w-4 h-4 text-violet-300" />
            </div>
            <div className="bg-slate-800 border border-slate-700 rounded-2xl rounded-tl-sm px-4 py-3 flex items-center gap-2">
              <Loader2 className="w-4 h-4 text-violet-400 animate-spin" />
              <span className="text-sm text-slate-400">Thinking...</span>
            </div>
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* Listening indicator bar */}
      {isListening && (
        <div className="shrink-0 mx-4 mb-2 px-4 py-2.5 rounded-xl bg-red-950/60 border border-red-800/60 flex items-center gap-3">
          <span className="relative flex h-2.5 w-2.5 shrink-0">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75" />
            <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-red-500" />
          </span>
          <span className="text-sm text-red-300 flex-1 truncate">
            {interimText ? `"${interimText}"` : "Listening… speak your question"}
          </span>
          <button
            onClick={() => stopListening(true)}
            className="shrink-0 text-xs text-red-400 hover:text-red-200 transition-colors"
          >
            Cancel
          </button>
        </div>
      )}

      {/* Input area */}
      <div className="shrink-0 px-4 pb-4 pt-2 border-t border-slate-800">
        <div className={`flex gap-2 items-end rounded-xl border px-3 py-2 transition-colors ${
          !hasDocuments
            ? "opacity-50 border-slate-700 bg-slate-800/50"
            : isListening
              ? "border-red-700/50 bg-slate-800/50"
              : "border-slate-700 focus-within:border-violet-600 bg-slate-800/50"
        }`}>
          <textarea
            ref={textareaRef}
            value={displayValue}
            onChange={(e) => !isListening && setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={!hasDocuments || loading || isListening}
            placeholder={
              hasDocuments
                ? voiceInputSupported
                  ? "Ask a question… or tap the mic"
                  : "Ask a question… (Enter to send)"
                : "Upload a document first"
            }
            rows={1}
            className={`flex-1 bg-transparent text-sm placeholder-slate-500 resize-none outline-none max-h-32 leading-relaxed py-0.5 ${
              isListening ? "text-red-300/70" : "text-slate-100"
            }`}
          />

          {/* Mic button */}
          {voiceInputSupported && hasDocuments && (
            <button
              onClick={() => isListening ? stopListening(true) : startListening()}
              disabled={loading}
              title={isListening ? "Stop listening" : "Ask by voice"}
              className={`shrink-0 p-1.5 rounded-lg transition-all disabled:opacity-40 disabled:cursor-not-allowed ${
                isListening
                  ? "bg-red-600 hover:bg-red-500 text-white"
                  : "bg-slate-700 hover:bg-slate-600 text-slate-300 hover:text-white"
              }`}
            >
              <Mic className={`w-4 h-4 ${isListening ? "animate-pulse" : ""}`} />
            </button>
          )}

          {/* Send button */}
          <button
            onClick={handleSend}
            disabled={!input.trim() || !hasDocuments || loading || isListening}
            className="shrink-0 p-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            <Send className="w-4 h-4 text-white" />
          </button>
        </div>

        <p className="text-xs text-slate-600 mt-1.5 text-center">
          Shift+Enter for new line · Enter to send
          {voiceInputSupported && " · Mic for voice"}
        </p>
      </div>
    </div>
  );
}
