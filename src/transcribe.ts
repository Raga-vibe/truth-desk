import { assemblyaiTranscribe } from "./connectors.js";
import type { NoteFixture } from "./library.js";

/**
 * Transcription. Mock returns the fixture transcript verbatim, with no
 * network call and no invented words. Live uses the AssemblyAI Sprites
 * connector through the gateway. A voice note carries an audio URL instead
 * of a transcript: in live mode it is transcribed with AssemblyAI, in mock
 * mode it is refused rather than guessed, because mock has no transcriber.
 */
export async function transcribeNote(
  fixture: NoteFixture,
  opts: { liveConnectors: boolean; assemblyaiConnectionId: string },
): Promise<{ transcript: string; source: "mock-fixture" | "assemblyai-gateway" | "provided-transcript" }> {
  if (fixture.audioUrl) {
    if (!opts.liveConnectors) {
      throw new Error("audio transcription needs live mode; paste the transcript instead");
    }
    if (!opts.assemblyaiConnectionId) {
      throw new Error("live mode needs ASSEMBLYAI_CONNECTION_ID");
    }
    const transcript = await transcribeAudioUrl(fixture.audioUrl, opts.assemblyaiConnectionId);
    return { transcript, source: "assemblyai-gateway" };
  }
  if (!opts.liveConnectors) {
    return { transcript: fixture.transcript, source: "mock-fixture" };
  }
  // Web form notes: the user typed/pasted the transcript, so there is no
  // audio to transcribe. Use it as-is and let live Tavily do the checking.
  // AssemblyAI is still required for audio-only notes, tested separately.
  if (fixture.transcriptProvided && fixture.transcript.trim()) {
    return { transcript: fixture.transcript, source: "provided-transcript" };
  }
  if (!opts.assemblyaiConnectionId) {
    throw new Error("live mode needs ASSEMBLYAI_CONNECTION_ID");
  }
  // Stage 1 fixtures carry transcripts, not audio files. A live audio URL
  // is supplied by the caller in Stage 2; until then live mode refuses
  // rather than inventing a transcript.
  throw new Error("live transcription needs an audio URL; fixtures have transcripts only");
}

export async function transcribeAudioUrl(
  audioUrl: string,
  connectionId: string,
): Promise<string> {
  return assemblyaiTranscribe(connectionId, audioUrl);
}
