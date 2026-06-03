/**
 * useDocMindLive — WebRTC + SSE voice Q&A hook
 *
 * Audio transport  : WebRTC (RTCPeerConnection)
 *   Browser mic  →  WebRTC track  →  fastrtc server  →  Gemini Live
 *   Gemini audio →  fastrtc server →  WebRTC track   →  browser speaker
 *
 * Transcripts / control : SSE  /transcripts/{webrtc_id}
 *
 * Session phases:
 *   idle → connecting → ready → listening → thinking → speaking → ready → …
 *
 * Adapted from the LingoFlow useGeminiLive hook for document Q&A.
 */

import { useCallback, useEffect, useRef, useState } from "react";

// Backend base URL — resolved at runtime via /api/health ping
const ENV_BACKEND = (import.meta.env.VITE_BACKEND_URL || "http://localhost:8000").replace(/\/$/, "");

const withTimeout = (promise, ms) =>
  Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), ms)),
  ]);

const normalizeBase = (s) => (s ? s.replace(/\/$/, "") : "");

// ─────────────────────────────────────────────────────────────────────────────
export function useDocMindLive() {
  const [isActive, setIsActive]         = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [error, setError]               = useState(null);
  const [phase, setPhase]               = useState("idle");
  const [transcripts, setTranscripts]   = useState([]);

  // Ref mirrors of state — so event callbacks always see current values
  const isActiveRef     = useRef(false);
  const isConnectingRef = useRef(false);
  const phaseRef        = useRef("idle");

  // WebRTC
  const pcRef     = useRef(null);
  const streamRef = useRef(null);
  const dcRef     = useRef(null);   // fastrtc signalling data channel

  // SSE
  const esRef = useRef(null);

  // Incoming model audio element (attached when server sends a track)
  const audioElRef = useRef(null);

  // Client-side VAD — only used for UI phase indication, not to gate audio.
  // All audio continuously flows via WebRTC; Gemini handles server-side VAD.
  const audioCtxRef       = useRef(null);
  const vadProcessorRef   = useRef(null);
  const vadLastVoiceAtRef = useRef(0);
  const vadNoiseFloorRef  = useRef(0.005);
  const vadCalibrateRef   = useRef(0);

  // Connection housekeeping
  const connectTimeoutRef = useRef(null);
  const webrtcIdRef       = useRef("");
  const backendBaseRef    = useRef("");

  // ── Phase helper ──────────────────────────────────────────────────────────
  const setPhaseSafe = useCallback((next) => {
    if (phaseRef.current === next) return;
    phaseRef.current = next;
    setPhase(next);
  }, []);

  // ── Full teardown ─────────────────────────────────────────────────────────
  const stop = useCallback(() => {
    if (connectTimeoutRef.current) {
      clearTimeout(connectTimeoutRef.current);
      connectTimeoutRef.current = null;
    }

    isConnectingRef.current = false;
    isActiveRef.current     = false;
    setIsActive(false);
    setIsConnecting(false);
    setPhaseSafe("idle");

    // SSE
    esRef.current?.close();
    esRef.current = null;

    // Data channel
    try { dcRef.current?.close(); } catch { /* ignore */ }
    dcRef.current = null;

    // WebRTC
    pcRef.current?.close();
    pcRef.current = null;

    // Mic tracks
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;

    // VAD graph
    try { vadProcessorRef.current?.disconnect(); } catch { /* ignore */ }
    vadProcessorRef.current = null;
    if (audioCtxRef.current?.state !== "closed") {
      audioCtxRef.current?.close().catch(() => {});
    }
    audioCtxRef.current = null;

    // Model audio element — remove from DOM to fully release
    if (audioElRef.current) {
      audioElRef.current.pause();
      audioElRef.current.srcObject = null;
      audioElRef.current.parentNode?.removeChild(audioElRef.current);
      audioElRef.current = null;
    }

    webrtcIdRef.current = "";
  }, [setPhaseSafe]);

  // ── Start session ─────────────────────────────────────────────────────────
  const start = useCallback(
    async (docId) => {
      if (isConnectingRef.current || isActiveRef.current) return;

      isConnectingRef.current = true;
      setIsConnecting(true);
      setPhaseSafe("connecting");
      setError(null);
      setTranscripts([]);

      // ── 0. Resolve a reachable backend URL ──────────────────────────────
      try {
        const { protocol, hostname } = window.location;
        const candidates = [
          normalizeBase(ENV_BACKEND),
          "",
          `${protocol}//${hostname}:8000`,
        ].filter((v, i, a) => a.indexOf(v) === i);

        let resolved = "";
        for (const base of candidates) {
          try {
            const r = await withTimeout(fetch(`${base}/api/health`), 2500);
            if (r.ok) { resolved = base; break; }
          } catch { /* try next */ }
        }
        backendBaseRef.current = resolved || normalizeBase(ENV_BACKEND);
      } catch {
        backendBaseRef.current = normalizeBase(ENV_BACKEND);
      }

      // ── 0. Pre-create audio element while user gesture is active ────────
      // Chrome/Linux requires a user gesture to unlock autoplay.  Creating
      // the element and calling play() *before* the first await keeps us
      // inside the gesture's call stack, permanently unlocking the audio
      // context for this page — so the later ontrack handler can call
      // play() freely even though it fires asynchronously.
      {
        const el = document.createElement("audio");
        el.style.display = "none";
        document.body.appendChild(el);
        audioElRef.current = el;
        el.play().catch(() => {});  // silent no-op; just unlocks autoplay
      }

      // ── 1. Microphone permission ─────────────────────────────────────────
      let micStream;
      try {
        micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        streamRef.current = micStream;
      } catch (err) {
        const msg =
          err?.name === "NotAllowedError"  ? "Microphone permission denied. Allow mic access and try again." :
          err?.name === "NotFoundError"    ? "No microphone found. Plug in a mic and try again." :
          err?.name === "NotReadableError" ? "Microphone is in use by another app." :
          "Could not access microphone. Check your browser permissions.";
        setError(msg);
        isConnectingRef.current = false;
        setIsConnecting(false);
        setPhaseSafe("idle");
        return;
      }

      // ── 2. Client-side VAD (UI phase feedback only) ──────────────────────
      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx({ sampleRate: 16000 });
          audioCtxRef.current = ctx;
          if (ctx.state === "suspended") await ctx.resume();

          const source    = ctx.createMediaStreamSource(micStream);
          const processor = ctx.createScriptProcessor(1024, 1, 1);
          vadProcessorRef.current = processor;

          // Route through a muted gain node — VAD reads the mic but never plays it
          const silenceGain = ctx.createGain();
          silenceGain.gain.value = 0;
          source.connect(processor);
          processor.connect(silenceGain);
          silenceGain.connect(ctx.destination);

          vadNoiseFloorRef.current = 0.005;
          vadCalibrateRef.current  = performance.now() + 700;

          processor.onaudioprocess = (e) => {
            // Only drive listening ↔ ready transitions; other phases are SSE-driven
            if (!isActiveRef.current) return;
            const cur = phaseRef.current;
            if (cur !== "ready" && cur !== "listening") return;

            const data = e.inputBuffer.getChannelData(0);
            let sum = 0;
            for (let i = 0; i < data.length; i++) sum += (data[i] ?? 0) ** 2;
            const rms   = Math.sqrt(sum / Math.max(1, data.length));
            const now   = performance.now();
            const noise = Math.max(0.0005, vadNoiseFloorRef.current);
            const thr   = Math.max(0.02, noise * 3.5);

            // Calibrate noise floor for the first 700 ms
            if (now < vadCalibrateRef.current) {
              vadNoiseFloorRef.current = noise * 0.9 + rms * 0.1;
            } else if (rms < thr * 0.5) {
              vadNoiseFloorRef.current = noise * 0.995 + rms * 0.005;
            }

            if (rms >= thr) vadLastVoiceAtRef.current = now;

            const speaking = now - vadLastVoiceAtRef.current < 450;
            if (speaking && cur === "ready")     setPhaseSafe("listening");
            if (!speaking && cur === "listening") setPhaseSafe("ready");
          };
        }
      } catch { /* VAD is optional */ }

      try {
        // ── 3. RTCPeerConnection ───────────────────────────────────────────
        const pc = new RTCPeerConnection({
          iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
        });
        pcRef.current = pc;

        // Add mic tracks so the server receives our voice
        micStream.getAudioTracks().forEach((t) => pc.addTrack(t, micStream));

        // ── 4. Incoming model audio → HTML Audio element ─────────────────
        // Append to <body> so the browser's autoplay policy allows it.
        // An element created with `new Audio()` but never in the DOM can
        // be silently blocked on Linux/Chrome.
        pc.ontrack = (event) => {
          let el = audioElRef.current;
          if (!el) {
            el = document.createElement("audio");
            el.style.display = "none";
            document.body.appendChild(el);
            audioElRef.current = el;
          }
          el.srcObject = event.streams[0];
          el.play().catch((err) => console.warn("[audio]", err.message));
          el.onplay  = () => { if (isActiveRef.current) setPhaseSafe("speaking"); };
          el.onended = () => { if (isActiveRef.current && phaseRef.current === "speaking") setPhaseSafe("ready"); };
          el.onerror = () => { if (isActiveRef.current) setPhaseSafe("ready"); };
        };

        // ── 5. Session ID ─────────────────────────────────────────────────
        const webrtcId = crypto.randomUUID();
        webrtcIdRef.current = webrtcId;

        // ── 6. Data channel — MUST wait for "send_input" before /input_hook
        // fastrtc sends {"type":"send_input"} when the handler is ready.
        // Calling set_input() before that is silently dropped.
        const dc = pc.createDataChannel("text");
        dcRef.current = dc;

        dc.onmessage = async (ev) => {
          try {
            const msg = JSON.parse(ev.data);
            if (msg.type === "send_input") {
              await fetch(`${backendBaseRef.current}/input_hook`, {
                method : "POST",
                headers: { "Content-Type": "application/json" },
                body   : JSON.stringify({
                  webrtc_id: webrtcId,
                  doc_id   : docId ?? null,
                }),
              });
            }
          } catch { /* ignore */ }
        };

        // ── 7. SDP offer ──────────────────────────────────────────────────
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);

        // Wait for ICE gathering to finish (up to 3 s)
        await new Promise((resolve) => {
          if (pc.iceGatheringState === "complete") { resolve(); return; }
          const check = () => {
            if (pc.iceGatheringState === "complete") {
              pc.removeEventListener("icegatheringstatechange", check);
              resolve();
            }
          };
          pc.addEventListener("icegatheringstatechange", check);
          setTimeout(resolve, 3000);
        });

        // ── 8. Send offer → receive answer ────────────────────────────────
        const offerResp = await fetch(`${backendBaseRef.current}/webrtc/offer`, {
          method : "POST",
          headers: { "Content-Type": "application/json" },
          body   : JSON.stringify({
            sdp      : pc.localDescription?.sdp,
            type     : pc.localDescription?.type,
            webrtc_id: webrtcId,
          }),
        });

        if (!offerResp.ok) {
          throw new Error(`WebRTC offer failed (HTTP ${offerResp.status}).`);
        }
        const { sdp, type } = await offerResp.json();
        await pc.setRemoteDescription({ type, sdp });

        // ── 9. Subscribe to SSE for transcripts ───────────────────────────
        // Give Gemini 30 s to open its session (cold-start can be slow)
        connectTimeoutRef.current = setTimeout(() => {
          connectTimeoutRef.current = null;
          if (isConnectingRef.current) {
            setError("Connection timed out. Is the backend running on port 8000?");
            stop();
          }
        }, 30_000);

        const es = new EventSource(`${backendBaseRef.current}/transcripts/${webrtcId}`);
        esRef.current = es;

        es.onmessage = (ev) => {
          let msg;
          try { msg = JSON.parse(ev.data); } catch { return; }
          if (msg.type === "keepalive") return;

          // ── connected: Gemini session open ─────────────────────────────
          if (msg.type === "connected") {
            if (connectTimeoutRef.current) {
              clearTimeout(connectTimeoutRef.current);
              connectTimeoutRef.current = null;
            }
            isConnectingRef.current = false;
            isActiveRef.current     = true;
            setIsConnecting(false);
            setIsActive(true);
            setPhaseSafe("ready");
            vadNoiseFloorRef.current = 0.005;
            vadCalibrateRef.current  = performance.now() + 700;
            // User speech transcripts now come from the server via
            // input_audio_transcription — no browser STT fallback needed.
            return;
          }

          if (!isActiveRef.current) return;

          // ── transcript: speech text ────────────────────────────────────
          if (msg.type === "transcript") {
            setTranscripts((prev) => {
              const last = prev[prev.length - 1];
              // Stream into the current open bubble if same speaker and unsealed
              if (last && last.isModel === msg.isModel && !last.sealed) {
                return [...prev.slice(0, -1), { ...last, text: last.text + msg.text }];
              }
              return [...prev, { text: msg.text, isModel: msg.isModel }];
            });
            // Phase transitions driven by transcripts
            if (!msg.isModel && phaseRef.current === "listening") {
              setPhaseSafe("thinking");
            } else if (msg.isModel) {
              setPhaseSafe("speaking");
            }
            return;
          }

          // ── turnComplete: seal the last bubble ─────────────────────────
          if (msg.type === "turnComplete") {
            setTranscripts((prev) => {
              if (!prev.length) return prev;
              const last = prev[prev.length - 1];
              return [...prev.slice(0, -1), { ...last, sealed: true }];
            });
            setPhaseSafe("ready");
            return;
          }

          // ── error / closed ─────────────────────────────────────────────
          if (msg.type === "error") {
            setError(msg.error || "An unknown backend error occurred.");
            stop();
            return;
          }
          if (msg.type === "closed" || msg.type === "stopped") {
            stop();
          }
        };

        es.onerror = () => {
          // Transient reconnect attempts are normal — only fail on permanent close
          if (es.readyState === EventSource.CONNECTING) return;
          if (!isActiveRef.current && !isConnectingRef.current) return;
          setError("Connection lost. Check that the backend is running.");
          stop();
        };
      } catch (err) {
        if (connectTimeoutRef.current) {
          clearTimeout(connectTimeoutRef.current);
          connectTimeoutRef.current = null;
        }
        setError(err.message || "Failed to connect to the backend.");
        setIsConnecting(false);
        isConnectingRef.current = false;
        stop();
      }
    },
    [stop, setPhaseSafe],
  );

  const clearTranscripts = useCallback(() => setTranscripts([]), []);

  // Cleanup on unmount
  useEffect(() => () => stop(), [stop]);

  return {
    isActive,
    isConnecting,
    error,
    phase,       // idle | connecting | ready | listening | thinking | speaking
    transcripts, // [{ text, isModel, sealed }]
    start,       // start(docId?: string | null)
    stop,
    clearTranscripts,
  };
}
