"use client";
import { createContext, useContext, useEffect, useRef, useState, useCallback, type ReactNode } from "react";
import { Phone, Video, PhoneOff, Mic, MicOff, Volume2, VolumeX, X } from "lucide-react";
import { useAuth } from "./AppShell";
import { useLiveRefresh } from "./RealtimeProvider";
import { callEnded, callLabel, RING_MS, type ChatCall } from "@/lib/chat-call";
import { ensureCallAudio, releaseCallAudio } from "@/lib/call-audio";
import { loadCallingSDK, type MediaRoom } from "@/lib/livekit-client";

type Active = { call: ChatCall; token: string; url: string };
const Context = createContext<{ calls: ChatCall[]; activeId: string | null; start: (channel: string, mode: "audio" | "video") => void; join: (call: ChatCall) => void; error: string;
  sound: boolean; volume: number; unlocked: boolean;
  setSoundEnabled: (enabled: boolean) => void; changeVolume: (volume: number) => void; enableSound: () => void;
}>({ calls: [], activeId: null, start: () => {}, join: () => {}, error: "",
  sound: true, volume: 0.35, unlocked: false, setSoundEnabled: () => {}, changeVolume: () => {}, enableSound: () => {},
});

export function ChatCallProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [calls, setCalls] = useState<ChatCall[]>([]);
  const [clock, setClock] = useState(0);
  const [active, setActive] = useState<Active | null>(null);
  const [error, setError] = useState("");
  const [sound, setSound] = useState(true);
  const [unlocked, setUnlocked] = useState(false);
  const [volume, setVolume] = useState(0.35);
  const audio = useRef<AudioContext | null>(null);
  const busy = useRef(false);
  const activeRef = useRef(active);
  useEffect(() => { activeRef.current = active; }, [active]);
  const load = useCallback(async () => {
    if (!user) return;
    const startedId = activeRef.current?.call.id;
    const res = await fetch("/api/chat/calls", { cache: "no-store" });
    if (!res.ok) return;
    const data = await res.json();
    setCalls(data.calls || []); setClock(Date.now());
    const current = activeRef.current;
    if (current && current.call.id === startedId && !data.calls?.some((call: ChatCall) => call.id === current.call.id)) setActive(null);
  }, [user]);
  useLiveRefresh(["chat", "team"], () => load());
  useEffect(() => {
    if (!user) return;
    let running = false;
    const refresh = async () => { if (running) return; running = true; try { await load(); } catch {} finally { running = false; } };
    void refresh();
    // Polling also recovers a missed socket event, including while the tab is hidden.
    const timer = setInterval(() => void refresh(), 3000);
    return () => clearInterval(timer);
  }, [user, load]);
  useEffect(() => {
    void Promise.resolve().then(() => {
      const soundPref = localStorage.getItem("crm-call-sound");
      const volumePref = Number(localStorage.getItem("crm-call-volume") ?? "0.35");
      if (soundPref === "off") setSound(false);
      if (Number.isFinite(volumePref)) setVolume(Math.min(1, Math.max(0, volumePref)));
    });
    return () => { releaseCallAudio(audio); };
  }, []);
  const unlockAudio = useCallback(async (reportError: boolean) => {
    let context: AudioContext | null = null;
    try {
      context = ensureCallAudio(audio);
      await context.resume();
      if (audio.current === context) setUnlocked(context.state === "running");
    } catch {
      // Cleanup can close the context while resume is awaiting a user gesture.
      if (context && audio.current !== context) return;
      setUnlocked(false);
      if (reportError) setError("This browser cannot play call sound.");
    }
  }, []);
  function unlock() { void unlockAudio(true); }
  useEffect(() => {
    const unlockOnGesture = () => { void unlockAudio(false); };
    window.addEventListener("pointerdown", unlockOnGesture);
    window.addEventListener("keydown", unlockOnGesture);
    return () => { window.removeEventListener("pointerdown", unlockOnGesture); window.removeEventListener("keydown", unlockOnGesture); };
  }, [unlockAudio]);
  useEffect(() => {
    if (!calls.length) return;
    const timer = setInterval(() => setClock(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [calls.length]);
  const incoming = calls.find(call => call.callerId !== user?.id && !call.declined.includes(user?.id || "") && !call.participants[user?.id || ""] && clock - call.createdAt < RING_MS);
  const outgoing = active && calls.find(call => call.id === active.call.id && !call.answeredAt && !callEnded(call, clock));
  const ringing = !active && incoming ? incoming.id : outgoing?.id;
  const ringback = !!outgoing;
  useEffect(() => {
    if (!ringing || !sound || !unlocked || !audio.current) return;
    const context = audio.current;
    const tones: OscillatorNode[] = [];
    const pulse = () => {
      if (context.state !== "running") return;
      for (const delay of [0, 0.35]) {
        const oscillator = context.createOscillator(), gain = context.createGain();
        oscillator.frequency.value = ringback ? 440 : 660;
        const time = context.currentTime + delay;
        gain.gain.setValueAtTime(0, time); gain.gain.linearRampToValueAtTime(volume * 0.2, time + 0.02); gain.gain.linearRampToValueAtTime(0, time + 0.25);
        oscillator.connect(gain); gain.connect(context.destination); oscillator.start(time); oscillator.stop(time + 0.3); tones.push(oscillator);
      }
    };
    pulse(); const timer = setInterval(pulse, 1800);
    return () => { clearInterval(timer); for (const tone of tones) { try { tone.stop(); tone.disconnect(); } catch {} } };
  }, [ringing, sound, unlocked, volume, ringback]);
  async function action(input: object) {
    const res = await fetch("/api/chat/calls", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input) });
    const data = await res.json(); if (!res.ok) throw new Error(data.error || "Call action failed."); return data;
  }
  async function connect(input: object) {
    if (busy.current || active) return;
    busy.current = true; setError(""); unlock();
    try {
      const data = await action(input);
      setActive({ call: data.call, token: data.token, url: data.url });
      void load().catch(() => {});
    }
    catch (error) { setError(error instanceof Error ? error.message : "Unable to start call."); }
    finally { busy.current = false; }
  }
  async function leave(end = false) {
    if (!active || busy.current) return;
    busy.current = true;
    try { await action({ action: end ? "end" : "leave", id: active.call.id }); setActive(null); await load(); }
    catch (error) { setError(error instanceof Error ? error.message : "Unable to leave call."); setActive(null); }
    finally { busy.current = false; }
  }
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => { void action({ action: "heartbeat", id: active.call.id }).catch(() => setActive(null)); }, 10000);
    const unload = () => { void fetch("/api/chat/calls", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "leave", id: active.call.id }) }).catch(() => {}); };
    window.addEventListener("pagehide", unload);
    return () => { clearInterval(timer); window.removeEventListener("pagehide", unload); };
  }, [active]);
  function setSoundEnabled(enabled: boolean) {
    if (enabled) unlock();
    setSound(enabled);
    localStorage.setItem("crm-call-sound", enabled ? "on" : "off");
  }
  function changeVolume(nextVolume: number) {
    const bounded = Math.min(1, Math.max(0, nextVolume));
    setVolume(bounded);
    localStorage.setItem("crm-call-volume", String(bounded));
  }
  return <Context.Provider value={{ sound, volume, unlocked, setSoundEnabled, changeVolume, enableSound: unlock, calls, activeId: active?.call.id || null, error, start: (channel, mode) => void connect({ action: "start", channel, mode }), join: call => void connect({ action: "join", id: call.id }) }}>
    {children}
    {error && <div role="alert" className="fixed bottom-24 right-4 z-[90] max-w-sm rounded-xl border border-rose-200 bg-white p-4 text-sm text-rose-700 shadow-xl">{error}<button aria-label="Dismiss call error" onClick={() => setError("")} className="ml-3"><X size={16} /></button></div>}
    {!active && incoming && <div role="dialog" aria-modal="false" aria-label="Incoming call" className="fixed right-4 top-20 z-[80] w-[min(92vw,22rem)] rounded-2xl border border-indigo-200 bg-white p-6 text-slate-900 shadow-xl">
      <p className="text-xs font-semibold uppercase text-indigo-600">Incoming {incoming.channel.startsWith("department:") ? "group " : ""}{incoming.mode} call</p>
      <p className="mt-2 text-lg font-bold">{incoming.callerName}</p>
      <div className="mt-4 flex gap-3"><button onClick={() => void connect({ action: "join", id: incoming.id })} className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white">{incoming.channel.startsWith("department:") ? "Join call" : "Accept"}</button><button onClick={() => { void action({ action: "decline", id: incoming.id }).then(load).catch(error => setError(error.message)); }} className="rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white">Decline</button></div>
      {!unlocked && <button onClick={unlock} className="mt-3 text-sm font-semibold text-indigo-600">Enable call sound</button>}
    </div>}
    {active && <CallRoom key={active.call.id} active={active} status={calls.find(call => call.id === active.call.id) || active.call} userId={user?.id || ""} onLeave={() => void leave()} onEnd={() => void leave(true)} onError={message => setError(message)} />}
  </Context.Provider>;
}

export function CallSoundSettings() {
  const { sound, volume, unlocked, setSoundEnabled, changeVolume, enableSound } = useContext(Context);
  const percent = Math.round(volume * 100);
  return <section className="space-y-5 rounded-3xl border border-border bg-card p-5 sm:p-8" aria-labelledby="call-sound-heading">
    <div><h2 id="call-sound-heading" className="flex items-center gap-2 text-lg font-semibold text-card-foreground"><Phone className="h-5 w-5" />Call sound</h2><p className="mt-2 text-sm text-muted-foreground">Adjust the ringtone for incoming chat calls. Your preferences are saved on this browser.</p></div>
    <div className="flex items-center justify-between gap-4"><div><p className="font-medium text-card-foreground">Ringtone</p><p className="text-sm text-muted-foreground">{sound ? "On" : "Muted"}</p></div>
      <button type="button" role="switch" aria-label="Call ringtone" aria-checked={sound} onClick={() => setSoundEnabled(!sound)} className={`flex items-center gap-2 rounded-xl border px-4 py-2 text-sm font-medium ${sound ? "border-primary bg-primary text-primary-foreground" : "border-border bg-muted text-muted-foreground"}`}>{sound ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}{sound ? "On" : "Off"}</button>
    </div>
    <div className="space-y-3"><label htmlFor="call-ringtone-volume" className="flex justify-between gap-3 text-sm font-medium text-card-foreground"><span>Ringtone volume</span><span>{percent}%</span></label><input id="call-ringtone-volume" aria-label="Ringtone volume" aria-valuetext={`${percent}%`} type="range" min="0" max="1" step="0.05" value={volume} disabled={!sound} onChange={event => changeVolume(Number(event.target.value))} className="w-full accent-primary disabled:opacity-40" /></div>
    {sound && !unlocked && <button type="button" onClick={enableSound} className="rounded-lg border border-border px-4 py-2 text-sm font-medium text-card-foreground">Enable call sound</button>}
  </section>;
}

export function ChatCallButtons({ channel }: { channel: string }) {
  const { calls, activeId, start, join } = useContext(Context);
  const current = calls.find(call => call.channel === channel && !callEnded(call));
  return <div className="flex items-center gap-2">{current ? <button disabled={!!activeId} onClick={() => join(current)} className="rounded-lg bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700">{activeId === current.id ? "In call" : "Join call"}</button> : <><button disabled={!!activeId} aria-label="Start audio call" title="Audio call" onClick={() => start(channel, "audio")} className="rounded-lg border border-slate-200 p-2 text-indigo-600"><Phone size={18} /></button><button disabled={!!activeId} aria-label="Start video call" title="Video call" onClick={() => start(channel, "video")} className="rounded-lg border border-slate-200 p-2 text-indigo-600"><Video size={18} /></button></>}</div>;
}

function CallRoom({ active, status, userId, onLeave, onEnd, onError }: { active: Active; status: ChatCall; userId: string; onLeave: () => void; onEnd: () => void; onError: (message: string) => void }) {
  const room = useRef<MediaRoom | null>(null);
  const media = useRef<HTMLDivElement>(null);
  const [mic, setMic] = useState(false), [camera, setCamera] = useState(false);
  const [connected, setConnected] = useState(false), [names, setNames] = useState<string[]>([]);
  const [busy, setBusy] = useState(true);
  const latest = useRef({ onError, onLeave });
  useEffect(() => { latest.current = { onError, onLeave }; });
  useEffect(() => {
    let cancelled = false;
    let joined = false;
    let closing = false;
    function fail(error: unknown) {
      if (cancelled || closing) return;
      closing = true;
      latest.current.onError(error instanceof Error ? error.message : "Unable to connect to the media room.");
      latest.current.onLeave();
    }
    async function connect() {
      const { Room, RoomEvent, Track } = await loadCallingSDK();
      if (cancelled) return;
      const instance = new Room({ adaptiveStream: true, dynacast: true }); room.current = instance;
      const attached = new Set<{ detach: () => (HTMLAudioElement | HTMLVideoElement)[] }>();
      const render = () => {
        if (cancelled || !media.current) return;
        for (const track of attached) track.detach();
        attached.clear(); media.current.replaceChildren();
        const people = [instance.localParticipant, ...instance.remoteParticipants.values()];
        setNames(people.map(person => person.name || person.identity));
        for (const person of people) {
          for (const publication of person.trackPublications.values()) {
            const track = publication.track;
            if (!track || track.isMuted || (person.isLocal && track.kind === Track.Kind.Audio)) continue;
            const element = track.attach(); attached.add(track);
            if (element instanceof HTMLVideoElement) { element.muted = person.isLocal; element.playsInline = true; element.className = "max-h-[45vh] w-full rounded-xl bg-black object-contain"; }
            media.current.appendChild(element);
          }
        }
      };
      [RoomEvent.TrackSubscribed, RoomEvent.TrackUnsubscribed, RoomEvent.LocalTrackPublished, RoomEvent.LocalTrackUnpublished, RoomEvent.ParticipantConnected, RoomEvent.ParticipantDisconnected, RoomEvent.TrackMuted, RoomEvent.TrackUnmuted].forEach(event => instance.on(event, render));
      instance.on(RoomEvent.Disconnected, () => {
        if (joined) fail(new Error("Connection to the media room was lost."));
      });
      try {
        await instance.connect(active.url, active.token);
        if (cancelled) return;
      } catch (error) {
        fail(error);
        await instance.disconnect();
        return;
      }
      joined = true;
      setConnected(true);
      render();
      // A blocked speaker or unavailable capture device can be retried in the room.
      void instance.startAudio().catch(() => {
        if (!cancelled && !closing) latest.current.onError("Select Enable speaker audio to hear the call.");
      });
      const deviceErrors: string[] = [];
      try {
        await instance.localParticipant.setMicrophoneEnabled(true);
        if (!cancelled && !closing) setMic(true);
      } catch (error) {
        deviceErrors.push(`Microphone: ${error instanceof Error ? error.message : "Device unavailable."}`);
      }
      if (!cancelled && !closing && active.call.mode === "video") {
        try {
          await instance.localParticipant.setCameraEnabled(true);
          if (!cancelled && !closing) setCamera(true);
        } catch (error) {
          deviceErrors.push(`Camera: ${error instanceof Error ? error.message : "Device unavailable."}`);
        }
      }
      if (cancelled || closing) return;
      if (deviceErrors.length) latest.current.onError(deviceErrors.join(" "));
      setBusy(false);
    }
    void connect().catch(fail);
    return () => { cancelled = true; void room.current?.disconnect(); };
  }, [active]);
  async function toggle(kind: "mic" | "camera") {
    if (!room.current || busy) return;
    setBusy(true);
    try { if (kind === "mic") { await room.current.localParticipant.setMicrophoneEnabled(!mic); setMic(!mic); } else { await room.current.localParticipant.setCameraEnabled(!camera); setCamera(!camera); } }
    catch (error) { onError(error instanceof Error ? error.message : "Device unavailable."); }
    finally { setBusy(false); }
  }
  return <section role="dialog" aria-modal="false" aria-label="Active call" className="fixed inset-x-3 bottom-24 z-[70] max-h-[80dvh] overflow-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl sm:left-auto sm:right-5 sm:w-[38rem] lg:bottom-16">
    <h2 className="font-bold text-slate-900">{callLabel(status)}</h2><p role="status" className="mt-1 text-sm text-slate-500">{connected ? `${names.length} participants · ${names.join(", ")}` : "Connecting…"}</p>
    <div ref={media} className="my-4 grid grid-cols-2 gap-2" />
    <div className="flex flex-wrap items-center gap-2"><button disabled={!connected || busy} aria-label={mic ? "Mute microphone" : "Unmute microphone"} onClick={() => void toggle("mic")} className="rounded-xl border p-3 text-slate-700 disabled:opacity-40">{mic ? <Mic size={18} /> : <MicOff size={18} />}</button><button disabled={!connected || busy} aria-label={camera ? "Turn camera off" : "Turn camera on"} onClick={() => void toggle("camera")} className="rounded-xl border p-3 text-slate-700 disabled:opacity-40"><Video size={18} />{camera ? " On" : " Off"}</button><button onClick={onLeave} className="flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-3 text-sm text-white"><PhoneOff size={18} />Leave</button>{status.callerId === userId && <button onClick={onEnd} className="rounded-xl border border-rose-200 px-3 py-3 text-sm text-rose-700">End for everyone</button>}<button onClick={() => void room.current?.startAudio().catch(() => onError("Tap again to allow speaker audio."))} className="rounded-xl border px-3 py-3 text-sm text-slate-700">Enable speaker audio</button></div>
  </section>;
}
