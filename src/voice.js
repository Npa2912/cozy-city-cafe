import { VOICE_RANGE } from './simulation.js';

export function createVoice(send, report) {
  const peers = new Map();
  const allowed = new Map();
  let stream;
  let generation = 0;
  let iceServers = [{ urls: 'stun:stun.l.google.com:19302' }];
  let self;

  function close(id) {
    const peer = peers.get(id);
    if (!peer) return;
    peers.delete(id);
    peer.audio.srcObject = null;
    peer.audio.remove();
    peer.pc.close();
  }

  function open(id) {
    if (peers.has(id)) return peers.get(id);
    if (!stream || !allowed.has(id) || peers.size >= 6) return;
    const pc = new RTCPeerConnection({ iceServers });
    const audio = document.createElement('audio');
    audio.autoplay = true;
    document.body.append(audio);
    const peer = { pc, audio, candidates: [], handling: Promise.resolve() };
    peers.set(id, peer);
    for (const track of stream.getAudioTracks()) pc.addTrack(track, stream);
    pc.onicecandidate = ({ candidate }) => {
      if (candidate) send({ type: 'signal', to: id, data: { candidate } });
    };
    pc.ontrack = ({ streams }) => {
      audio.srcObject = streams[0];
      audio.play().catch(() => report('Chạm Mic tắt rồi bật lại để phát âm thanh.'));
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed') close(id);
    };
    return peer;
  }

  async function signal(id, data) {
    const peer = open(id);
    if (!peer) return;
    peer.handling = peer.handling.then(async () => {
      if (peer.pc.signalingState === 'closed') return;
      if (data.description) {
        const type = self < id ? 'answer' : 'offer';
        if (data.description.type !== type) return;
        await peer.pc.setRemoteDescription(data.description);
        for (const candidate of peer.candidates.splice(0)) await peer.pc.addIceCandidate(candidate);
        if (type === 'offer') {
          await peer.pc.setLocalDescription(await peer.pc.createAnswer());
          send({ type: 'signal', to: id, data: { description: peer.pc.localDescription } });
        }
      }
      if (data.candidate) {
        if (peer.pc.remoteDescription) await peer.pc.addIceCandidate(data.candidate);
        else if (peer.candidates.length < 40) peer.candidates.push(data.candidate);
      }
    }).catch(() => close(id));
    await peer.handling;
  }

  return {
    get enabled() { return Boolean(stream); },
    configure(id, config) {
      self = id;
      if (Array.isArray(config)) iceServers = config;
    },
    async start() {
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection) {
        throw new Error('Mic cần kết nối HTTPS và thiết bị hỗ trợ WebRTC.');
      }
      const request = ++generation;
      const granted = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      if (request !== generation) {
        for (const track of granted.getTracks()) track.stop();
        return false;
      }
      stream = granted;
      send({ type: 'voice', enabled: true });
      return true;
    },
    stop() {
      generation++;
      if (stream) {
        for (const track of stream.getTracks()) track.stop();
        stream = null;
        send({ type: 'voice', enabled: false });
      }
      for (const id of peers.keys()) close(id);
      allowed.clear();
    },
    sync(player, list) {
      if (!stream) return;
      allowed.clear();
      const nearby = list.filter((entry) => entry.voice)
        .map((entry) => ({ id: entry.id, distance: Math.hypot(entry.x - player.x, entry.z - player.z) }))
        .filter((entry) => entry.distance < VOICE_RANGE)
        .sort((a, b) => a.distance - b.distance).slice(0, 6);
      for (const entry of nearby) allowed.set(entry.id, entry.distance);
      for (const id of peers.keys()) if (!allowed.has(id)) close(id);
      for (const [id, distance] of allowed) {
        let peer = peers.get(id);
        if (!peer && self < id) {
          peer = open(id);
          const pc = peer?.pc;
          if (pc) void pc.createOffer().then((offer) => pc.setLocalDescription(offer)).then(() => {
            send({ type: 'signal', to: id, data: { description: pc.localDescription } });
          }).catch(() => close(id));
        }
        if (peer) peer.audio.volume = Math.max(0, 1 - (distance / VOICE_RANGE) ** 1.7);
      }
    },
    signal
  };
}
