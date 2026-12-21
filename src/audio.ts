import { settings, ui, notify } from "./store";
import { errorText, t } from "./i18n";
import { video } from "./player";
let context: AudioContext | undefined;
const active = new Set<HTMLVideoElement>();
const chains = new WeakMap<
  HTMLVideoElement,
  {
    connected: boolean;
    source: MediaElementAudioSourceNode;
    gain: GainNode;
    bass: BiquadFilterNode;
  }
>();
export async function updateBoost(enabled = ui.boost) {
  const v = video();
  if (!v) return;
  try {
    let chain = chains.get(v);
    if (!chain && enabled) {
      context ??= new AudioContext();
      const source = context.createMediaElementSource(v),
        bass = context.createBiquadFilter(),
        gain = context.createGain();
      bass.type = "lowshelf";
      bass.frequency.value = 200;
      source.connect(bass);
      bass.connect(gain);
      gain.connect(context.destination);
      chain = { source, bass, gain, connected: true };
      chains.set(v, chain);
    }
    if (chain) {
      if (!chain.connected) {
        chain.source.connect(chain.bass);
        chain.bass.connect(chain.gain);
        chain.gain.connect(context!.destination);
        chain.connected = true;
      }
      active.add(v);
      if (context?.state === "suspended") await context.resume();
      chain.gain.gain.setValueAtTime(
        enabled ? Number(settings.boost) : 1,
        context!.currentTime,
      );
      chain.bass.gain.setValueAtTime(
        enabled ? Number(settings.bass) : 0,
        context!.currentTime,
      );
    }
    ui.boost = enabled;
  } catch (e) {
    notify(t("音量增强失败：{error}", { error: errorText(e) }), "error", "toast");
    ui.boost = false;
  }
}
export function audioStatus() {
  return {
    state: context?.state ?? "unused",
    chains: active.size,
    values: [...active]
      .map((v) => chains.get(v)!)
      .map((c) => ({
        gain: c.gain.gain.value,
        bass: c.bass.gain.value,
      })),
  };
}
export function cleanupAudio() {
  for (const v of active) {
    const c = chains.get(v)!;
    c.source.disconnect();
    c.bass.disconnect();
    c.gain.disconnect();
    try {
      c.source.connect(context!.destination);
    } catch {}
  }
  active.clear();
}

export function releaseAudio(v: HTMLVideoElement) {
  const c = chains.get(v);
  if (c) {
    c.source.disconnect();
    c.bass.disconnect();
    c.gain.disconnect();
    c.connected = false;
    active.delete(v);
  }
}
