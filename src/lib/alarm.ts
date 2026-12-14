"use client";

let alarmAudio: AudioContext | undefined;

export async function prepareAlarmAudio() {
  if (typeof window === "undefined") return;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return;

  try {
    alarmAudio ??= new AudioCtx();
    if (alarmAudio.state !== "running") await alarmAudio.resume();
  } catch {
    // The browser may require a fresh user gesture before allowing audio.
  }
}

export function playAlarmChime() {
  const ctx = alarmAudio;
  if (ctx?.state !== "running") return false;
  try {
    const notes = [880, 1108.73, 1318.51];
    [...notes, ...notes, ...notes].forEach((freq, idx) => {
      const start = ctx.currentTime + Math.floor(idx / notes.length) * 1.1 + (idx % notes.length) * 0.14;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.22, start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.36);
      osc.onended = () => { osc.disconnect(); gain.disconnect(); };
    });
    return true;
  } catch {
    return false;
  }
}

export async function showBrowserNotification(title: string, body: string) {
  if (typeof window === "undefined" || !("Notification" in window)) return;
  if (Notification.permission === "default") {
    await Notification.requestPermission();
  }
  if (Notification.permission === "granted") {
    const registration = await navigator.serviceWorker?.getRegistration("/");
    const options = { body, tag: "oits-crm-alarm" };
    if (registration?.active) await registration.showNotification(title, options);
    else new Notification(title, options);
  }
}
