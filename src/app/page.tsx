"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Mic, MicOff, Volume2, VolumeX, RefreshCw } from "lucide-react";

type AssistantState =
  | "idle"
  | "listening"
  | "thinking"
  | "researching"
  | "speaking"
  | "unavailable";

interface HistoryTurn {
  role: "user" | "assistant";
  text: string;
}

const ORB_GRADIENTS: Record<AssistantState, string> = {
  idle: "radial-gradient(circle at 35% 30%, #a7f3d0 0%, #34d399 28%, #0d9488 68%, #042f2e 100%)",
  listening:
    "radial-gradient(circle at 35% 30%, #bae6fd 0%, #38bdf8 30%, #0284c7 68%, #082f49 100%)",
  thinking:
    "radial-gradient(circle at 35% 30%, #ddd6fe 0%, #a78bfa 32%, #6d28d9 70%, #2e1065 100%)",
  researching:
    "radial-gradient(circle at 35% 30%, #fef08a 0%, #f59e0b 30%, #0d9488 70%, #042f2e 100%)",
  speaking:
    "radial-gradient(circle at 35% 30%, #a5f3fc 0%, #22d3ee 28%, #10b981 68%, #022c22 100%)",
  unavailable:
    "radial-gradient(circle at 35% 30%, #fed7aa 0%, #fb923c 30%, #dc2626 70%, #450a0a 100%)",
};

const ORB_GLOWS: Record<AssistantState, string> = {
  idle: "0 0 60px rgba(52, 211, 153, 0.28), inset 0 0 28px rgba(255, 255, 255, 0.25)",
  listening:
    "0 0 85px rgba(56, 189, 248, 0.45), inset 0 0 32px rgba(255, 255, 255, 0.35)",
  thinking:
    "0 0 75px rgba(167, 139, 250, 0.42), inset 0 0 30px rgba(255, 255, 255, 0.3)",
  researching:
    "0 0 85px rgba(245, 158, 11, 0.45), inset 0 0 32px rgba(255, 255, 255, 0.32)",
  speaking:
    "0 0 95px rgba(34, 211, 238, 0.48), inset 0 0 34px rgba(255, 255, 255, 0.38)",
  unavailable:
    "0 0 65px rgba(251, 146, 60, 0.35), inset 0 0 26px rgba(255, 255, 255, 0.22)",
};

export default function VoiceAssistantPage() {
  const [state, setState] = useState<AssistantState>("idle");
  const [caption, setCaption] = useState<string>("Tap the orb to speak");
  const [muted, setMuted] = useState<boolean>(false);
  const [handsFree, setHandsFree] = useState<boolean>(false);
  const [unavailableReason, setUnavailableReason] = useState<string | null>(null);

  const historyRef = useRef<HistoryTurn[]>([]);
  const userMemoryRef = useRef<string[]>([]);
  const stateRef = useRef<AssistantState>("idle");
  const mutedRef = useRef<boolean>(false);
  const handsFreeRef = useRef<boolean>(false);
  const cooldownTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number>(0);
  const chunksRef = useRef<Blob[]>([]);
  const cancelledRef = useRef<boolean>(false);
  const playerRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  useEffect(() => {
    handsFreeRef.current = handsFree;
  }, [handsFree]);

  const cleanupAudioGraph = useCallback(() => {
    if (cooldownTimerRef.current) {
      clearTimeout(cooldownTimerRef.current);
      cooldownTimerRef.current = null;
    }
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }, []);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("nova_vox_user_memory_v1");
      if (saved) {
        const parsed = JSON.parse(saved) as unknown;
        if (Array.isArray(parsed)) {
          userMemoryRef.current = parsed
            .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
            .slice(0, 15);
        }
      }
    } catch {
      // ignore storage access errors
    }

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setState("unavailable");
      setUnavailableReason("Voice unavailable in this browser");
      setCaption("Voice unavailable");
    }

    return () => {
      cancelledRef.current = true;
      window.speechSynthesis?.cancel();
      if (playerRef.current) {
        playerRef.current.pause();
        playerRef.current = null;
      }
      if (audioUrlRef.current) {
        URL.revokeObjectURL(audioUrlRef.current);
        audioUrlRef.current = null;
      }
      try {
        mediaRecorderRef.current?.stop();
      } catch {
        // ignore
      }
      cleanupAudioGraph();
    };
  }, [cleanupAudioGraph]);

  const stopAll = useCallback(() => {
    cancelledRef.current = true;
    window.speechSynthesis?.cancel();
    if (playerRef.current) {
      playerRef.current.pause();
      playerRef.current.currentTime = 0;
    }
    try {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        mediaRecorderRef.current.stop();
      }
    } catch {
      // ignore
    }
    cleanupAudioGraph();
    setState("idle");
    setCaption("Tap the orb to speak");
  }, [cleanupAudioGraph]);

  const startListening = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setState("unavailable");
      setUnavailableReason("Voice unavailable in this browser");
      setCaption("Voice unavailable");
      return;
    }

    window.speechSynthesis?.cancel();
    cancelledRef.current = false;
    setUnavailableReason(null);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        },
      });
      streamRef.current = stream;

      const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/webm")
        ? "audio/webm"
        : "audio/mp4";

      let recorder: MediaRecorder;
      try {
        recorder = new MediaRecorder(stream, {
          mimeType,
          audioBitsPerSecond: 64000,
        });
      } catch {
        recorder = new MediaRecorder(stream, { mimeType });
      }
      mediaRecorderRef.current = recorder;
      chunksRef.current = [];

      setState("listening");
      setCaption(handsFreeRef.current ? "Listening..." : "Listening... Tap orb to send");

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        cleanupAudioGraph();

        if (cancelledRef.current) {
          return;
        }

        const blob = new Blob(chunksRef.current, { type: mimeType });
        if (blob.size < 800) {
          setState("idle");
          setCaption("No speech heard. Tap the orb to try again");
          return;
        }

        setState("thinking");
        setCaption("Thinking...");

        try {
          const ext = mimeType.includes("mp4") ? "mp4" : "webm";
          const form = new FormData();
          form.append("audio", blob, `speech.${ext}`);
          form.append("history", JSON.stringify(historyRef.current));
          if (userMemoryRef.current.length > 0) {
            form.append("userMemory", JSON.stringify(userMemoryRef.current));
          }

          const response = await fetch("/api/voice", {
            method: "POST",
            headers: { "x-stream-status": "1" },
            body: form,
          });

          let data: {
            empty?: boolean;
            transcript?: string;
            lang?: string;
            reply?: string;
            error?: string;
            newUserMemory?: string;
          } = {};

          if (response.body && response.headers.get("content-type")?.includes("ndjson")) {
            const reader = response.body.getReader();
            const decoder = new TextDecoder();
            let buffer = "";

            while (true) {
              const { value, done } = await reader.read();
              if (done) break;
              buffer += decoder.decode(value, { stream: true });
              const lines = buffer.split("\n");
              buffer = lines.pop() ?? "";

              for (const line of lines) {
                const trimmed = line.trim();
                if (!trimmed) continue;
                try {
                  const evt = JSON.parse(trimmed) as {
                    type?: string;
                    status?: string;
                    label?: string;
                    empty?: boolean;
                    transcript?: string;
                    lang?: string;
                    reply?: string;
                    error?: string;
                    newUserMemory?: string;
                  };
                  if (evt.type === "status") {
                    if (evt.status === "researching") {
                      setState("researching");
                      setCaption(evt.label || "Researching...");
                    } else if (evt.status === "thinking") {
                      setState("thinking");
                      setCaption(evt.label || "Thinking...");
                    }
                  } else if (evt.type === "result" || evt.type === "error") {
                    data = evt;
                  }
                } catch {
                  // ignore malformed stream line
                }
              }
            }
          } else {
            data = (await response.json()) as typeof data;
          }

          if (data.empty || !data.reply) {
            setState("idle");
            setCaption("No speech heard. Tap the orb to try again");
            return;
          }

          if (data.newUserMemory) {
            const fact = data.newUserMemory.trim();
            if (fact && !userMemoryRef.current.some((m) => m.toLowerCase() === fact.toLowerCase())) {
              userMemoryRef.current = [fact, ...userMemoryRef.current].slice(0, 15);
              try {
                window.localStorage.setItem(
                  "nova_vox_user_memory_v1",
                  JSON.stringify(userMemoryRef.current)
                );
              } catch {
                // ignore storage write errors
              }
            }
          }

          if (data.transcript) {
            historyRef.current = [
              ...historyRef.current.slice(-6),
              { role: "user", text: data.transcript },
              { role: "assistant", text: data.reply },
            ];
          }

          const replyText = data.reply;

          if (mutedRef.current) {
            setState("idle");
            setCaption(replyText);
            return;
          }

          const speakFallbackBrowser = () => {
            if (!("speechSynthesis" in window)) {
              setState("idle");
              setCaption(replyText);
              return;
            }
            const utterance = new SpeechSynthesisUtterance(replyText);
            utterance.rate = 1.0;
            const voices = window.speechSynthesis.getVoices();
            const femaleVoice = voices.find((v) =>
              /female|samantha|victoria|karen|zira|uzma|google uk english female/i.test(
                v.name
              )
            );
            if (femaleVoice) utterance.voice = femaleVoice;
            utterance.onstart = () => {
              setState("speaking");
              setCaption(replyText);
            };
            utterance.onend = () => {
              if (handsFreeRef.current && !cancelledRef.current) {
                cooldownTimerRef.current = setTimeout(() => {
                  if (!cancelledRef.current && handsFreeRef.current) {
                    void startListening();
                  }
                }, 450);
              } else {
                setState("idle");
                setCaption("Tap the orb to speak");
              }
            };
            utterance.onerror = () => {
              setState("idle");
              setCaption("Tap the orb to speak");
            };
            window.speechSynthesis.speak(utterance);
          };

          try {
            const ttsRes = await fetch("/api/tts", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ text: replyText, lang: data.lang }),
            });

            if (!ttsRes.ok) {
              speakFallbackBrowser();
              return;
            }

            const audioBlob = await ttsRes.blob();
            if (audioUrlRef.current) {
              URL.revokeObjectURL(audioUrlRef.current);
            }
            const url = URL.createObjectURL(audioBlob);
            audioUrlRef.current = url;

            const audio = playerRef.current || new Audio();
            playerRef.current = audio;
            audio.src = url;

            audio.onplay = () => {
              setState("speaking");
              setCaption(replyText);
            };
            audio.onended = () => {
              if (handsFreeRef.current && !cancelledRef.current) {
                cooldownTimerRef.current = setTimeout(() => {
                  if (!cancelledRef.current && handsFreeRef.current) {
                    void startListening();
                  }
                }, 450);
              } else {
                setState("idle");
                setCaption("Tap the orb to speak");
              }
            };
            audio.onerror = () => {
              speakFallbackBrowser();
            };

            await audio.play();
          } catch {
            speakFallbackBrowser();
          }
        } catch {
          setState("idle");
          setCaption("Connection error. Tap the orb to retry");
        }
      };

      recorder.start(250);

      // Auto-silence detection so user doesn't need to tap stop
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const audioCtx = new AudioCtx();
      audioCtxRef.current = audioCtx;
      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 1024;
      source.connect(analyser);

      const dataArray = new Uint8Array(analyser.fftSize);
      const startedAt = Date.now();
      let lastSpeechAt = Date.now();
      let speechStreakStart = 0;
      let heardSpeech = false;

      const monitorSilence = () => {
        if (
          cancelledRef.current ||
          !mediaRecorderRef.current ||
          mediaRecorderRef.current.state !== "recording"
        ) {
          return;
        }

        analyser.getByteTimeDomainData(dataArray);
        let sumSq = 0;
        for (let i = 0; i < dataArray.length; i++) {
          const v = (dataArray[i] - 128) / 128;
          sumSq += v * v;
        }
        const rms = Math.sqrt(sumSq / dataArray.length);
        const now = Date.now();

        if (rms > 0.022) {
          if (!speechStreakStart) {
            speechStreakStart = now;
          }
          if (now - speechStreakStart >= 300) {
            heardSpeech = true;
          }
          lastSpeechAt = now;
        } else {
          speechStreakStart = 0;
        }

        const elapsed = now - startedAt;
        const silentFor = now - lastSpeechAt;

        const shouldAutoStop = handsFreeRef.current
          ? (heardSpeech && silentFor > 1500) || (!heardSpeech && elapsed > 6000) || elapsed > 15000
          : elapsed > 45000;

        if (shouldAutoStop) {
          try {
            mediaRecorderRef.current.stop();
          } catch {
            // ignore
          }
          return;
        }

        rafRef.current = requestAnimationFrame(monitorSilence);
      };

      rafRef.current = requestAnimationFrame(monitorSilence);
    } catch (err) {
      cleanupAudioGraph();
      const name = err instanceof Error ? err.name : "";
      if (name === "NotFoundError" || name === "DevicesNotFoundError") {
        setState("unavailable");
        setUnavailableReason("No microphone or headphones detected");
        setCaption("Voice unavailable");
      } else if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        setState("unavailable");
        setUnavailableReason("Microphone permission blocked in browser");
        setCaption("Voice unavailable");
      } else {
        setState("unavailable");
        setUnavailableReason("Microphone unavailable");
        setCaption("Voice unavailable");
      }
    }
  }, [cleanupAudioGraph]);

  const handleOrbClick = () => {
    if (state === "idle" || state === "unavailable") {
      // Unlock mobile audio & speech synthesis on initial user tap
      if (!playerRef.current) {
        playerRef.current = new Audio();
      }
      if ("speechSynthesis" in window) {
        const warmup = new SpeechSynthesisUtterance("");
        warmup.volume = 0;
        window.speechSynthesis.speak(warmup);
      }
      void startListening();
    } else if (state === "listening") {
      // Tap while listening sends immediately
      try {
        mediaRecorderRef.current?.stop();
      } catch {
        stopAll();
      }
    } else {
      stopAll();
    }
  };

  return (
    <main className="relative flex min-h-[100dvh] flex-col items-center justify-between overflow-hidden bg-[#060911] px-6 py-6 sm:py-8">
      {/* Subtle radial background glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0"
        style={{
          background:
            "radial-gradient(620px circle at 50% 45%, rgba(34, 211, 238, 0.08), rgba(16, 185, 129, 0.03) 45%, transparent 75%)",
        }}
      />

      {/* Minimal Header */}
      <header className="relative z-10 flex w-full max-w-3xl items-center justify-between">
        <div className="flex items-center gap-2.5">
          <span
            className={`h-2 w-2 rounded-full ${
              state === "idle"
                ? "bg-emerald-400"
                : state === "listening"
                ? "animate-ping bg-sky-400"
                : state === "thinking"
                ? "animate-pulse bg-violet-400"
                : state === "researching"
                ? "animate-ping bg-amber-400"
                : state === "unavailable"
                ? "bg-rose-500"
                : "animate-pulse bg-cyan-400"
            }`}
          />
          <span className="text-xs font-medium uppercase tracking-[0.2em] text-gray-400">
            Voice-Only Assistant
          </span>
        </div>

        <button
          type="button"
          onClick={() => setMuted((m) => !m)}
          className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-gray-300 transition hover:border-cyan-400/40 hover:text-white"
        >
          {muted ? (
            <VolumeX className="h-3.5 w-3.5 text-rose-400" />
          ) : (
            <Volume2 className="h-3.5 w-3.5 text-cyan-400" />
          )}
          <span>{muted ? "Muted" : "Voice On"}</span>
        </button>
      </header>

      {/* Center Voice-Only Animated Orb */}
      <section className="relative z-10 flex flex-col items-center justify-center">
        <div className="relative flex h-72 w-72 items-center justify-center sm:h-80 sm:w-80">
          <div
            className={`pointer-events-none absolute inset-0 rounded-full border border-cyan-400/15 ${
              state === "thinking"
                ? "ring-spin-fast border-violet-400/35"
                : state === "researching"
                ? "ring-spin-fast border-amber-400/45"
                : "ring-spin"
            }`}
          />
          <div className="ring-spin-reverse pointer-events-none absolute inset-4 rounded-full border border-dashed border-emerald-400/15" />

          {(state === "listening" || state === "speaking") && (
            <>
              <span className="ripple-wave pointer-events-none absolute h-44 w-44 rounded-full border border-cyan-400/40" />
              <span
                className="ripple-wave pointer-events-none absolute h-44 w-44 rounded-full border border-emerald-400/30"
                style={{ animationDelay: "0.7s" }}
              />
            </>
          )}

          <button
            type="button"
            onClick={handleOrbClick}
            aria-label={state === "idle" ? "Start voice conversation" : "Stop voice assistant"}
            style={{
              background: ORB_GRADIENTS[state],
              boxShadow: ORB_GLOWS[state],
            }}
            className={`relative flex h-40 w-40 cursor-pointer items-center justify-center rounded-full transition-all duration-300 hover:scale-105 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 sm:h-44 sm:w-44 ${
              state === "idle"
                ? "orb-idle"
                : state === "listening"
                ? "orb-listening"
                : state === "thinking" || state === "researching"
                ? "orb-thinking"
                : state === "unavailable"
                ? "orb-idle"
                : "orb-speaking"
            }`}
          >
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-black/20 backdrop-blur-sm">
              {state === "listening" ? (
                <Mic className="h-6 w-6 text-white" />
              ) : state === "idle" ? (
                <Mic className="h-5 w-5 text-white/90" />
              ) : (
                <MicOff className="h-5 w-5 text-white/80" />
              )}
            </span>
          </button>
        </div>

        <h1 className="mt-4 text-center text-2xl font-semibold tracking-tight text-white sm:text-3xl">
          Hashim&apos;s AI Assistant
        </h1>

        <p
          dir="auto"
          className="mt-3 max-w-md text-center text-sm leading-relaxed text-gray-400"
        >
          {unavailableReason || caption}
        </p>

        {state === "unavailable" && (
          <div className="mt-4 inline-flex items-center gap-2.5 rounded-full border border-white/10 bg-white/5 px-4 py-2">
            <span className="h-2 w-2 rounded-full bg-rose-500" />
            <span className="rounded-full border border-rose-500/40 bg-rose-500/10 px-3 py-0.5 text-xs font-medium text-rose-300">
              Voice unavailable
            </span>
          </div>
        )}

        <div className="mt-7 flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={() => setHandsFree((h) => !h)}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs transition ${
              handsFree
                ? "border-emerald-400/40 bg-emerald-400/10 text-emerald-300"
                : "border-white/10 bg-white/5 text-gray-400 hover:text-white"
            }`}
          >
            <RefreshCw className="h-3 w-3" />
            <span>Hands-Free: {handsFree ? "On" : "Off"}</span>
          </button>
        </div>
      </section>

      <div className="h-4" aria-hidden="true" />
    </main>
  );
}
