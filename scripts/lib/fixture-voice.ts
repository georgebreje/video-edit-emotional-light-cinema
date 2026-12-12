// FIXTURE VOICE ONLY: offline Windows speech synthesis (System.Speech, no network) for engine tests.
// It yields a WAV plus the synthesizer's own word-start positions. Never use it as episode narration.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { AsrWord } from "../../src/pipeline/align";
import { silences, speechBounds } from "../../src/pipeline/signal";
import { decodeMono } from "./audio";

export interface FixtureVoice {
  fixture: true;
  source: string;
  voice: string;
  words: AsrWord[];
}

const psString = (s: string) => `'${s.replace(/'/g, "''")}'`;

/**
 * Synthesize `text` to `outWav` (16 kHz mono) and return word timings. Windows only.
 * Measured 2026-12-12: SpeakProgress.AudioPosition assumes 16 kHz/16-bit output (at 22.05 kHz the positions are
 * 1.378× too large, at 44.1 kHz 2.756×), so the output format must stay 16 kHz for the positions to be true.
 */
export const synthesizeFixtureVoice = (text: string, outWav: string, voice = "Microsoft Zira Desktop", rate = -1): FixtureVoice => {
  if (process.platform !== "win32") throw new Error("fixture voice needs Windows System.Speech");
  const code = [
    "$ErrorActionPreference = 'Stop'",
    "Add-Type -AssemblyName System.Speech",
    "$s = New-Object System.Speech.Synthesis.SpeechSynthesizer",
    `$s.SelectVoice(${psString(voice)})`,
    `$s.Rate = ${rate}`,
    "$fmt = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(16000, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)",
    `$s.SetOutputToWaveFile(${psString(outWav)}, $fmt)`,
    "$w = New-Object System.Collections.ArrayList",
    "$s.add_SpeakProgress({ param($x, $e) [void]$w.Add(@{ text = $e.Text; startMs = [int]$e.AudioPosition.TotalMilliseconds }) })",
    // stdin is read line by line: a multi-line literal would break the script.
    `$s.Speak(${psString(text.replace(/\s+/g, " ").trim())})`,
    "$s.SetOutputToNull(); $s.Dispose()",
    "ConvertTo-Json -InputObject @($w) -Compress",
  ].join("\n");
  const json = execFileSync("powershell", ["-NoProfile", "-NonInteractive", "-Command", "-"], { input: code, encoding: "utf8" });
  const starts = JSON.parse(json.trim()) as { text: string; startMs: number }[];
  if (!fs.existsSync(outWav) || !starts.length) throw new Error("fixture voice synthesis produced no audio or words");
  // The synthesizer reports word starts only. A word ends where the next starts, or earlier where a measured
  // silence begins inside that span; the last word ends where the speech signal does.
  const pcm = decodeMono(outWav);
  const sil = silences(pcm, 16000);
  const end = speechBounds(pcm, 16000)?.endMs ?? starts[starts.length - 1]!.startMs + 400;
  const words: AsrWord[] = starts.map((w, k) => {
    let e = k + 1 < starts.length ? starts[k + 1]!.startMs - 20 : end;
    const gap = sil.find(([a]) => a > w.startMs + 40 && a < e);
    if (gap) e = gap[0];
    return { text: w.text, startMs: w.startMs, endMs: Math.max(w.startMs + 40, e), confidence: null };
  });
  return { fixture: true, source: "System.Speech SpeakProgress (synthesizer word starts; ends derived)", voice, words };
};
