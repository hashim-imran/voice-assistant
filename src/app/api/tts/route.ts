import { NextRequest, NextResponse } from "next/server";
import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";

export const maxDuration = 30;

const AUTO_VOICE_BY_LANG: Record<string, string> = {
  ur: "ur-PK-UzmaNeural",
  hi: "hi-IN-SwaraNeural",
  en: "en-US-AriaNeural",
};

function hasUrduScript(text: string): boolean {
  return /[\u0600-\u06FF]/.test(text);
}

function hasHindiScript(text: string): boolean {
  return /[\u0900-\u097F]/.test(text);
}

function resolveBestAutomaticVoice(text: string, langHint?: string): string {
  // Script in the actual reply always wins so pronunciation matches 100%
  if (hasUrduScript(text)) return "ur-PK-UzmaNeural";
  if (hasHindiScript(text)) return "hi-IN-SwaraNeural";
  if (langHint && AUTO_VOICE_BY_LANG[langHint]) {
    return AUTO_VOICE_BY_LANG[langHint];
  }
  return "en-US-AriaNeural";
}

export async function POST(req: NextRequest) {
  let tts: MsEdgeTTS | null = null;
  try {
    const body = (await req.json()) as { text?: string; lang?: string };
    const text = (body.text || "").trim().slice(0, 800);
    if (!text) {
      return NextResponse.json({ error: "Missing text." }, { status: 400 });
    }

    const resolvedVoice = resolveBestAutomaticVoice(text, body.lang);

    tts = new MsEdgeTTS();
    await tts.setMetadata(
      resolvedVoice,
      OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3
    );

    const { audioStream } = tts.toStream(text);
    const chunks: Buffer[] = [];
    for await (const chunk of audioStream) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }

    const audioBuffer = Buffer.concat(chunks);
    tts.close();
    tts = null;

    return new NextResponse(audioBuffer, {
      status: 200,
      headers: {
        "Content-Type": "audio/mpeg",
        "Cache-Control": "no-store",
      },
    });
  } catch {
    try {
      tts?.close();
    } catch {
      // ignore
    }
    return NextResponse.json({ error: "Edge TTS failed." }, { status: 500 });
  }
}
