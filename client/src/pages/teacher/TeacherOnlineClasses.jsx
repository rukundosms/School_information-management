// client/src/pages/teacher/TeacherManageOnlineClasses.jsx
import { useState, useEffect, useRef } from 'react';
import { apiFetch, API_BASE, SOCKET_URL } from '../../api/client';
import { io } from 'socket.io-client';

// ============================================================
// LIST VIEW
// ============================================================
export default function TeacherManageOnlineClasses() {
  const [classes, setClasses] = useState([]);
  const [filteredClasses, setFilteredClasses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [liveClass, setLiveClass] = useState(null);

  const loadClasses = () => {
    setLoading(true);
    apiFetch('/api/teacher/online-classes')
      .then((d) => setClasses(d.classes || []))
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => { loadClasses(); }, []);

  useEffect(() => {
    let list = [...classes];
    if (statusFilter !== 'all') list = list.filter((c) => c.status === statusFilter);
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      list = list.filter((c) =>
        (c.title || '').toLowerCase().includes(q) ||
        (c.class_name || '').toLowerCase().includes(q) ||
        (c.class_code || '').toLowerCase().includes(q)
      );
    }
    setFilteredClasses(list);
  }, [classes, statusFilter, searchQuery]);

  const handleStartClass = async (cls) => {
    setError(''); setSuccess('');
    try {
      await apiFetch(`/api/teacher/online-classes/${cls.class_id}/start`, { method: 'PUT' });
      setLiveClass({ ...cls, status: 'ongoing' });
    } catch (e) {
      setError(e.message);
    }
  };

  const handleCancelClass = async (cls) => {
    if (!confirm(`Cancel "${cls.title}"?`)) return;
    setError(''); setSuccess('');
    try {
      await apiFetch(`/api/teacher/online-classes/${cls.class_id}/cancel`, { method: 'POST' });
      setSuccess('Class cancelled');
      loadClasses();
    } catch (e) {
      setError(e.message);
    }
  };

  const getStatusBadge = (status) => {
    const map = {
      scheduled: 'bg-blue-100 text-blue-800',
      live: 'bg-red-100 text-red-800',
      ongoing: 'bg-orange-100 text-orange-800',
      completed: 'bg-gray-100 text-gray-700',
      cancelled: 'bg-red-50 text-red-600',
    };
    return (
      <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${map[status] || 'bg-gray-100 text-gray-700'}`}>
        {status}
      </span>
    );
  };

  const formatDate = (d) => (d ? new Date(d).toLocaleDateString() : '—');
  const formatTime = (t) => (t ? String(t).slice(0, 5) : '—');

  if (liveClass) {
    return (
      <LiveClassroom
        cls={liveClass}
        onExit={() => { setLiveClass(null); loadClasses(); }}
      />
    );
  }

  return (
    <div className="p-6 md:p-8 bg-gray-50 min-h-screen">
      <div className="max-w-6xl mx-auto">
        <div className="mb-6 flex flex-wrap justify-between items-start gap-4">
          <div>
            <h1 className="text-3xl font-bold text-green-900">Manage Online Classes</h1>
            <p className="text-gray-600 mt-1">
              {liveClass ? `Now live: ${liveClass.title}` : 'Start a class to enter the live room'}
            </p>
          </div>
        </div>

        {error && (
          <div className="rounded-lg bg-red-50 text-red-800 px-4 py-2 text-sm mb-4">{error}</div>
        )}
        {success && (
          <div className="rounded-lg bg-green-50 text-green-800 px-4 py-2 text-sm mb-4">{success}</div>
        )}

        <div className="flex flex-wrap gap-2 mb-4">
          {['all', 'scheduled', 'ongoing', 'completed', 'cancelled'].map((s) => (
            <button
              key={s}
              onClick={() => setStatusFilter(s)}
              className={`px-3 py-1.5 rounded-lg text-sm font-semibold ${statusFilter === s ? 'bg-green-600 text-white' : 'bg-white text-gray-700 border'}`}
            >
              {s.charAt(0).toUpperCase() + s.slice(1)}
            </button>
          ))}
          <input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search title or class..."
            className="ml-auto px-3 py-1.5 rounded-lg border text-sm w-64"
          />
        </div>

        {loading ? (
          <div className="text-center text-gray-500 py-8">Loading...</div>
        ) : filteredClasses.length === 0 ? (
          <div className="text-center text-gray-500 py-8">No classes found.</div>
        ) : (
          <div className="space-y-3">
            {filteredClasses.map((cls) => {
              const isLive = cls.status === 'live' || cls.status === 'ongoing';
              const isScheduled = cls.status === 'scheduled';
              return (
                <div key={cls.class_id} className={`bg-white rounded-xl shadow-md p-4 md:p-5 ${isLive ? 'ring-2 ring-orange-500' : ''}`}>
                  <div className="flex flex-col md:flex-row md:justify-between md:items-start gap-4">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-2 flex-wrap">
                        <h3 className="text-lg md:text-xl font-bold text-gray-800 truncate">{cls.title}</h3>
                        {getStatusBadge(cls.status)}
                      </div>
                      <p className="text-sm text-gray-600 mb-2 truncate">
                        <i className="fas fa-chalkboard text-green-700 mr-1"></i>
                        {cls.class_name} {cls.class_code && `(${cls.class_code})`}
                      </p>
                      <div className="flex flex-wrap gap-3 text-xs md:text-sm text-gray-600">
                        <span><i className="far fa-calendar text-green-700 mr-1"></i> {formatDate(cls.scheduled_date)}</span>
                        <span><i className="far fa-clock text-green-700 mr-1"></i> {formatTime(cls.start_time)} - {formatTime(cls.end_time)}</span>
                      </div>
                    </div>
                    <div className="flex flex-row md:flex-col gap-2 md:min-w-[160px]">
                      {isScheduled && (
                        <>
                          <button onClick={() => handleStartClass(cls)} className="flex-1 md:flex-none bg-green-600 hover:bg-green-700 text-white px-3 py-2 rounded-lg font-semibold flex items-center justify-center gap-1.5 text-sm">
                            <i className="fas fa-play"></i> Start
                          </button>
                          <button onClick={() => handleCancelClass(cls)} className="flex-1 md:flex-none border border-red-500 text-red-600 hover:bg-red-50 px-3 py-2 rounded-lg font-semibold text-sm">
                            <i className="fas fa-times"></i> Cancel
                          </button>
                        </>
                      )}
                      {isLive && (
                        <button onClick={() => setLiveClass(cls)} className="w-full bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg font-semibold flex items-center justify-center gap-2 text-sm">
                          <i className="fas fa-door-open"></i> Enter Live Room
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

// ============================================================
// LIVE CLASSROOM
// ============================================================
function LiveClassroom({ cls, onExit }) {
  const [activeTab, setActiveTab] = useState('waiting');
  const [roomError, setRoomError] = useState('');
  const [messages, setMessages] = useState([]);
  const [newMessage, setNewMessage] = useState('');
  const [students, setStudents] = useState([]);
  const [attendance, setAttendance] = useState([]);
  const [workItems, setWorkItems] = useState([]);
  const [personalItems, setPersonalItems] = useState([]);

  const [localStream, setLocalStream] = useState(null);
  const [micOn, setMicOn] = useState(true);
  const [cameraOn, setCameraOn] = useState(true);
  const [presenting, setPresenting] = useState('camera');
  const [screenStream, setScreenStream] = useState(null);

  const [peers, setPeers] = useState({});
  const [mySocketId, setMySocketId] = useState(null);
  const [raisedHands, setRaisedHands] = useState({});
  const [mobileTab, setMobileTab] = useState('stage'); // 'stage' or 'sidebar'

  const [me, setMe] = useState(null);

  // ── Refs ──
  const socketRef = useRef(null);
  const peerConnectionsRef = useRef({});
  const remoteStreamsRef = useRef({});
  const pendingIceCandidatesRef = useRef({});
  const localStreamRef = useRef(null);
  const screenStreamRef = useRef(null);
  const chatEndRef = useRef(null);
  const meRef = useRef(null);
  const micOnRef = useRef(micOn);
  const cameraOnRef = useRef(cameraOn);

  useEffect(() => { micOnRef.current = micOn; }, [micOn]);
  useEffect(() => { cameraOnRef.current = cameraOn; }, [cameraOn]);
  useEffect(() => { meRef.current = me; }, [me]);

  // ── Fetch teacher identity ──
  useEffect(() => {
    apiFetch('/api/teacher/me')
      .then((d) => setMe(d.teacher || d.profile || d))
      .catch(() => {});
  }, []);

  // ── Fetch supporting data ──
  const fetchWaiting = () => {
    apiFetch(`/api/teacher/online-classes/${cls.class_id}/waiting-room`)
      .then((d) => setStudents(d.students || []))
      .catch(() => {});
  };
  const fetchAttendance = () => {
    apiFetch(`/api/teacher/online-classes/${cls.class_id}/attendance`)
      .then((d) => setAttendance(d.attendance || []))
      .catch(() => {});
  };
  const fetchChat = () => {
    apiFetch(`/api/teacher/online-classes/${cls.class_id}/chat`)
      .then((d) => setMessages(d.messages || []))
      .catch(() => {});
  };
  const fetchBoard = () => {
    apiFetch(`/api/teacher/online-classes/${cls.class_id}/board`)
      .then((d) => {
        setWorkItems(d.workItems || []);
        setPersonalItems(d.personalItems || []);
      })
      .catch(() => {});
  };

  useEffect(() => {
    fetchWaiting(); fetchAttendance(); fetchChat(); fetchBoard();
    const iv = setInterval(() => { fetchWaiting(); fetchAttendance(); }, 10000);
    return () => clearInterval(iv);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cls.class_id]);

  // ── Socket setup (mount-only; NOT guarded on `me`) ──
  useEffect(() => {
    let cancelled = false;
    let heartbeatInterval;

    const init = async () => {
      // 1. Acquire media
      let stream = null;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      } catch {
        for (const constraints of [{ video: false, audio: true }, { video: true, audio: false }]) {
          try { stream = await navigator.mediaDevices.getUserMedia(constraints); break; } catch {}
        }
      }
      if (cancelled) { stream?.getTracks().forEach((t) => t.stop()); return; }

      if (stream) {
        localStreamRef.current = stream;
        setLocalStream(stream);
        const hasAudio = stream.getAudioTracks().length > 0;
        const hasVideo = stream.getVideoTracks().length > 0;
        stream.getAudioTracks().forEach((t) => { t.enabled = hasAudio; });
        stream.getVideoTracks().forEach((t) => { t.enabled = hasVideo; });
        micOnRef.current = hasAudio;
        cameraOnRef.current = hasVideo;
        setMicOn(hasAudio);
        setCameraOn(hasVideo);
      } else {
        setCameraOn(false);
        setMicOn(false);
        setRoomError('Camera and microphone are unavailable.');
      }

      // 2. Connect socket
      const socket = io(SOCKET_URL, {
        transports: ['polling', 'websocket'],
        withCredentials: true,
        reconnection: true,
        reconnectionAttempts: 50,
        reconnectionDelay: 1500,
        timeout: 20000,
      });
      socketRef.current = socket;

      socket.on('connect_error', (err) => {
        console.error('[Teacher Live] socket connect_error:', {
          url: SOCKET_URL, message: err.message, description: err.description,
        });
        setRoomError(`Could not connect to live-class server (${SOCKET_URL}): ${err.message}`);
      });

      socket.on('connect', () => {
        setMySocketId(socket.id);
        socket.emit('media-state', {
          classId: cls.class_id,
          micOn: micOnRef.current,
          cameraOn: cameraOnRef.current,
        });
        apiFetch(`/api/teacher/online-classes/${cls.class_id}/heartbeat`, {
          method: 'POST',
          body: JSON.stringify({ mic_on: micOnRef.current, camera_on: cameraOnRef.current }),
        }).catch(() => {});
      });

      // 3. Peer discovery
      socket.on('existing-peers', (existing) => {
        setPeers((prev) => {
          const updated = { ...prev };
          existing.forEach((p) => {
            updated[p.socketId] = {
              ...(updated[p.socketId] || {}),
              name: p.name,
              role: p.role,
              sid: p.sid,
              tid: p.tid,
              stream: updated[p.socketId]?.stream || null,
              micOn: updated[p.socketId]?.micOn ?? true,
              cameraOn: updated[p.socketId]?.cameraOn ?? true,
            };
          });
          return updated;
        });
        existing.forEach((peer) => {
          if (socket.id < peer.socketId) createOfferForPeer(peer.socketId, peer);
          else ensurePeerConnection(peer.socketId, peer);
        });
      });

      socket.on('peer-joined', (peer) => {
        ensurePeerConnection(peer.socketId, peer);
        if (socket.id < peer.socketId) createOfferForPeer(peer.socketId, peer);
      });

      socket.on('peer-updated', (peer) => {
        setPeers((prev) => ({ ...prev, [peer.socketId]: { ...(prev[peer.socketId] || {}), ...peer } }));
      });

      // 4. Signaling
      socket.on('offer', async ({ from, sdp }) => {
        try {
          const pc = ensurePeerConnection(from);
          if (pc.signalingState !== 'stable') {
            try { await pc.setLocalDescription({ type: 'rollback' }); } catch {}
          }
          await pc.setRemoteDescription(new RTCSessionDescription(sdp));
          await flushPendingIceCandidates(from, pc);
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          socket.emit('answer', { to: from, sdp: answer });
        } catch (err) { console.warn('offer handling failed:', err); }
      });

      socket.on('answer', async ({ from, sdp }) => {
        const pc = peerConnectionsRef.current[from];
        if (!pc) return;
        if (pc.signalingState === 'have-local-offer') {
          try {
            await pc.setRemoteDescription(new RTCSessionDescription(sdp));
            await flushPendingIceCandidates(from, pc);
          } catch (err) { console.warn('answer handling failed:', err); }
        }
      });

      socket.on('ice-candidate', async ({ from, candidate }) => {
        const pc = peerConnectionsRef.current[from];
        if (pc) {
          if (!pc.remoteDescription) {
            pendingIceCandidatesRef.current[from] = [
              ...(pendingIceCandidatesRef.current[from] || []),
              candidate,
            ];
          } else {
            try { await pc.addIceCandidate(new RTCIceCandidate(candidate)); } catch {}
          }
        }
      });

      socket.on('peer-left', ({ socketId }) => { removePeer(socketId); });

      socket.on('peer-media-state', ({ socketId, sid, micOn: m, cameraOn: c }) => {
        setPeers((prev) => {
          let matchedId = socketId;
          if (!prev[matchedId] && sid != null) {
            matchedId = Object.keys(prev).find((k) => prev[k].sid === sid);
          }
          if (!matchedId || !prev[matchedId]) return prev;
          return { ...prev, [matchedId]: { ...prev[matchedId], micOn: m, cameraOn: c } };
        });
      });

      socket.on('request-media-state', ({ from }) => {
        socket.emit('reply-media-state', {
          to: from,
          classId: cls.class_id,
          micOn: micOnRef.current,
          cameraOn: cameraOnRef.current,
        });
      });

      // 5. Class lifecycle
      socket.on('class-ended', () => onExit?.());
      socket.on('class-cancelled', () => onExit?.());

      // 6. Waiting room requests
      socket.on('join-request', (s) => {
        setStudents((prev) => {
          if (prev.some((x) => x.sid === s.sid)) return prev;
          return [...prev, { ...s, status: 'pending', minutes_waiting: 0 }];
        });
      });

      // 7. Chat
      socket.on('chat-message', (msg) => {
        setMessages((prev) => {
          if (prev.some((m) => m.chat_id && msg.chat_id && m.chat_id === msg.chat_id)) return prev;
          return [...prev, msg];
        });
      });

      // 8. Board
      socket.on('board-updated', ({ workItems: w, personalItems: p }) => {
        setWorkItems(w || []);
        setPersonalItems(p || []);
      });

      // 9. Raised hands
      socket.on('peer-raised-hand', ({ sid, raised }) => {
        setRaisedHands((prev) => ({ ...prev, [sid]: !!raised }));
      });

      // 10. Assessment sent notice (optional)
      socket.on('assessment-sent', ({ assessment_id }) => {
        setRoomError(`New assessment posted (ID: ${assessment_id}).`);
      });
    };

    init();

    heartbeatInterval = setInterval(() => {
      if (socketRef.current?.connected) {
        apiFetch(`/api/teacher/online-classes/${cls.class_id}/heartbeat`, {
          method: 'POST',
          body: JSON.stringify({ mic_on: micOnRef.current, camera_on: cameraOnRef.current }),
        }).catch(() => {});
      }
    }, 15000);

    return () => {
      cancelled = true;
      clearInterval(heartbeatInterval);
      localStreamRef.current?.getTracks().forEach((t) => t.stop());
      screenStreamRef.current?.getTracks().forEach((t) => t.stop());
      Object.values(peerConnectionsRef.current).forEach((pc) => pc.close());
      peerConnectionsRef.current = {};
      remoteStreamsRef.current = {};
      socketRef.current?.disconnect();
      socketRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cls.class_id]);

  // ── join-room announcement (re-runs when `me` loads and on every reconnect) ──
  useEffect(() => {
    const socket = socketRef.current;
    if (!socket || !me) return;
    const tid = me.tid;
    const name = `${me.fname || ''} ${me.lname || ''}`.trim() || 'Teacher';
    const announce = () => {
      if (!socket.connected) return;
      socket.emit('join-room', { classId: cls.class_id, tid, role: 'teacher', name });
      socket.emit('media-state', {
        classId: cls.class_id,
        micOn: micOnRef.current,
        cameraOn: cameraOnRef.current,
      });
      console.log('[Teacher Live] emitted join-room', { classId: cls.class_id, tid, role: 'teacher', name });
    };
    if (socket.connected) announce();
    socket.on('connect', announce);
    return () => socket.off('connect', announce);
  }, [me, cls.class_id]);

  useEffect(() => { chatEndRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages]);

  // ── Broadcast mic/cam state ──
  useEffect(() => {
    const socket = socketRef.current;
    if (!socket || !socket.connected) return;
    socket.emit('media-state', { classId: cls.class_id, micOn, cameraOn });
    if (localStreamRef.current) {
      localStreamRef.current.getAudioTracks().forEach((t) => { t.enabled = micOn; });
      localStreamRef.current.getVideoTracks().forEach((t) => { t.enabled = cameraOn; });
    }
  }, [micOn, cameraOn, cls.class_id]);

  // ── Peer connection helpers ──
  const ensurePeerConnection = (socketId, info = {}) => {
    if (peerConnectionsRef.current[socketId]) {
      if (info && (info.role || info.name)) {
        setPeers((prev) => ({ ...prev, [socketId]: { ...(prev[socketId] || {}), ...info } }));
      }
      return peerConnectionsRef.current[socketId];
    }
    const pc = new RTCPeerConnection({
      iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' },
      ],
    });

    // Send exactly one video track: the shared screen when sharing, otherwise camera.
    // Keep the microphone audio track active in both modes.
    const activeVideoStream = screenStreamRef.current || localStreamRef.current;
    const videoTrack = activeVideoStream?.getVideoTracks()[0];
    const microphoneTrack = localStreamRef.current?.getAudioTracks()[0];
    const screenAudioTrack = screenStreamRef.current?.getAudioTracks()[0];

    const outgoingTracks = [];
    if (videoTrack) outgoingTracks.push({ track: videoTrack, stream: activeVideoStream });
    if (microphoneTrack) outgoingTracks.push({ track: microphoneTrack, stream: localStreamRef.current });
    if (screenAudioTrack) outgoingTracks.push({ track: screenAudioTrack, stream: screenStreamRef.current });

    outgoingTracks.forEach(({ track, stream }) => pc.addTrack(track, stream));
    ['audio', 'video'].forEach((kind) => {
      if (!outgoingTracks.some(({ track }) => track.kind === kind)) {
        pc.addTransceiver(kind, { direction: 'recvonly' });
      }
    });

    pc.onicecandidate = (event) => {
      if (event.candidate && socketRef.current) {
        socketRef.current.emit('ice-candidate', { to: socketId, candidate: event.candidate });
      }
    };

    pc.ontrack = (event) => {
      let remoteStream = remoteStreamsRef.current[socketId];
      if (!remoteStream) {
        remoteStream = event.streams?.[0] || new MediaStream();
        remoteStreamsRef.current[socketId] = remoteStream;
      }
      if (event.streams?.[0] && remoteStream !== event.streams[0]) {
        event.streams[0].getTracks().forEach((track) => {
          if (!remoteStream.getTracks().some((e) => e.id === track.id)) remoteStream.addTrack(track);
        });
      } else if (!remoteStream.getTracks().some((t) => t.id === event.track.id)) {
        remoteStream.addTrack(event.track);
      }
      setPeers((prev) => ({
        ...prev,
        [socketId]: {
          ...(prev[socketId] || {}),
          ...info,
          stream: remoteStream,
          micOn: prev[socketId]?.micOn ?? true,
          cameraOn: prev[socketId]?.cameraOn ?? true,
          role: prev[socketId]?.role || info.role,
        },
      }));
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed') { try { pc.restartIce(); } catch {} }
      else if (pc.connectionState === 'closed') removePeer(socketId);
    };

    peerConnectionsRef.current[socketId] = pc;
    setPeers((prev) => ({
      ...prev,
      [socketId]: {
        ...(prev[socketId] || {}),
        ...info,
        stream: prev[socketId]?.stream || null,
        micOn: prev[socketId]?.micOn ?? true,
        cameraOn: prev[socketId]?.cameraOn ?? true,
      },
    }));
    return pc;
  };

  const createOfferForPeer = async (socketId, info = {}) => {
    const pc = ensurePeerConnection(socketId, info);
    if (pc.signalingState !== 'stable') return;
    try {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      socketRef.current?.emit('offer', { to: socketId, sdp: offer });
    } catch (err) {
      setRoomError(`Could not connect to peer: ${err.message}`);
    }
  };

  const removePeer = (socketId) => {
    const pc = peerConnectionsRef.current[socketId];
    if (pc) pc.close();
    delete peerConnectionsRef.current[socketId];
    delete remoteStreamsRef.current[socketId];
    delete pendingIceCandidatesRef.current[socketId];
    setPeers((prev) => { const c = { ...prev }; delete c[socketId]; return c; });
  };

  const flushPendingIceCandidates = async (socketId, pc) => {
    const candidates = pendingIceCandidatesRef.current[socketId] || [];
    delete pendingIceCandidatesRef.current[socketId];
    for (const candidate of candidates) {
      try { await pc.addIceCandidate(new RTCIceCandidate(candidate)); } catch {}
    }
  };

  // ── Chat ──
  const handleSendMessage = async (e) => {
    e.preventDefault();
    const text = newMessage.trim();
    if (!text) return;
    try {
      await apiFetch(`/api/teacher/online-classes/${cls.class_id}/chat`, {
        method: 'POST',
        body: JSON.stringify({ message: text }),
      });
      setNewMessage('');
    } catch (err) {
      setRoomError(`Could not send message: ${err.message}`);
    }
  };

  // ── Presenting mode ──
  const switchPresenting = async (mode) => {
    setPresenting(mode);
    socketRef.current?.emit('presentation-mode', { classId: cls.class_id, mode });
    // Renegotiation is needed for adding/removing captured system audio.
    Object.keys(peerConnectionsRef.current).forEach((socketId) => {
      createOfferForPeer(socketId).catch((err) => {
        console.warn('Could not renegotiate presentation mode:', err);
      });
    });
  };

  const startScreenShare = async () => {
    if (screenStreamRef.current) return;
    try {
      const screen = await navigator.mediaDevices.getDisplayMedia({
        video: {
          width: { ideal: 1920 },
          height: { ideal: 1080 },
          frameRate: { ideal: 30, max: 60 },
        },
        audio: true,
      });
      const screenVideoTrack = screen.getVideoTracks()[0];
      if (!screenVideoTrack) {
        screen.getTracks().forEach((track) => track.stop());
        throw new Error('Your browser did not provide a screen video track.');
      }

      // Detail hint helps browsers preserve text and fine screen details.
      screenVideoTrack.contentHint = 'detail';
      screenStreamRef.current = screen;
      setScreenStream(screen);

      // Replace the existing camera sender instead of sending two competing videos.
      for (const pc of Object.values(peerConnectionsRef.current)) {
        let videoSender = pc.getSenders().find(
          (sender) => sender.track?.kind === 'video' || sender.receiver?.track?.kind === 'video'
        );
        if (videoSender) {
          await videoSender.replaceTrack(screenVideoTrack);
        } else {
          pc.addTrack(screenVideoTrack, screen);
        }

        // Share captured tab/system audio when the browser supplies it.
        for (const audioTrack of screen.getAudioTracks()) {
          const alreadyAdded = pc.getSenders().some((sender) => sender.track?.id === audioTrack.id);
          if (!alreadyAdded) pc.addTrack(audioTrack, screen);
        }
      }

      await switchPresenting('screen');
      screenVideoTrack.onended = () => { stopScreenShare(); };
    } catch (err) {
      setRoomError(`Screen share failed: ${err.message}`);
    }
  };

  const stopScreenShare = async () => {
    const screen = screenStreamRef.current;
    if (!screen) return;
    const cameraTrack = localStreamRef.current?.getVideoTracks()[0];

    for (const pc of Object.values(peerConnectionsRef.current)) {
      const senders = pc.getSenders();
      const videoSender = senders.find(
        (sender) => sender.track?.kind === 'video' || sender.receiver?.track?.kind === 'video'
      );
      if (videoSender && cameraTrack) {
        try { await videoSender.replaceTrack(cameraTrack); }
        catch (err) { console.warn('Could not restore camera track:', err); }
      }

      // Remove only the captured screen audio; keep the teacher microphone.
      for (const audioTrack of screen.getAudioTracks()) {
        const audioSender = pc.getSenders().find((sender) => sender.track?.id === audioTrack.id);
        if (audioSender) {
          try { pc.removeTrack(audioSender); } catch {}
        }
      }
    }

    screenStreamRef.current = null;
    setScreenStream(null);
    screen.getTracks().forEach((track) => track.stop());
    await switchPresenting('camera');
  };

  // ── Waiting room actions ──
  const approveStudent = async (sid) => {
    try {
      await apiFetch(`/api/teacher/online-classes/${cls.class_id}/approve-student`, {
        method: 'POST',
        body: JSON.stringify({ sid }),
      });
      setStudents((prev) => prev.filter((s) => s.sid !== sid));
    } catch (e) {
      setRoomError(e.message);
    }
  };

  const rejectStudent = async (sid) => {
    try {
      await apiFetch(`/api/teacher/online-classes/${cls.class_id}/reject-student`, {
        method: 'POST',
        body: JSON.stringify({ sid }),
      });
      setStudents((prev) => prev.filter((s) => s.sid !== sid));
    } catch (e) {
      setRoomError(e.message);
    }
  };

  const kickStudent = async (sid) => {
    try {
      await apiFetch(`/api/teacher/online-classes/${cls.class_id}/kick-student`, {
        method: 'POST',
        body: JSON.stringify({ sid }),
      });
    } catch (e) {
      setRoomError(e.message);
    }
  };

  const muteStudent = async (sid) => {
    try {
      await apiFetch(`/api/teacher/online-classes/${cls.class_id}/mute-student`, {
        method: 'POST',
        body: JSON.stringify({ sid }),
      });
    } catch (e) {
      setRoomError(e.message);
    }
  };

  const cameraStudent = async (sid, camera_on) => {
    try {
      await apiFetch(`/api/teacher/online-classes/${cls.class_id}/camera-student`, {
        method: 'POST',
        body: JSON.stringify({ sid, camera_on }),
      });
    } catch (e) {
      setRoomError(e.message);
    }
  };

  const endClass = async () => {
    if (!confirm('End this class for all students?')) return;
    try {
      await apiFetch(`/api/teacher/online-classes/${cls.class_id}/end`, { method: 'PUT' });
      onExit?.();
    } catch (e) {
      setRoomError(e.message);
    }
  };

  const studentsInRoom = Object.values(peers).filter((p) => p.role === 'student');
  const isMicAvailable = !!localStream?.getAudioTracks().length;
  const isCamAvailable = !!localStream?.getVideoTracks().length;

  return (
    <div className="bg-gray-900 rounded-2xl overflow-hidden text-white flex flex-col shadow-2xl min-h-[calc(100dvh-120px)] lg:h-[calc(100dvh-180px)]">
      <div className="h-14 bg-gray-800 flex items-center justify-between px-5 border-b border-gray-700 shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-full bg-green-600 flex items-center justify-center font-bold text-sm">
            {cls.title?.charAt(0) || 'T'}
          </div>
          <div>
            <h2 className="font-bold text-sm">{cls.title}</h2>
            <p className="text-[10px] text-gray-400">{cls.class_name}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="bg-red-500 px-2 py-0.5 rounded-full text-[10px] font-bold animate-pulse">● LIVE</span>
          <button onClick={endClass} className="bg-red-700 hover:bg-red-800 px-3 py-1.5 rounded-lg text-xs font-semibold">
            End Class
          </button>
          <button onClick={onExit} className="bg-gray-700 hover:bg-gray-600 px-3 py-1.5 rounded-lg text-xs font-semibold">
            Leave
          </button>
        </div>
      </div>

      {roomError && (
        <div role="alert" className="bg-red-900 px-4 py-2 text-sm flex items-center justify-between">
          <span>{roomError}</span>
          <button onClick={() => setRoomError('')} className="font-bold">×</button>
        </div>
      )}

      <div className="flex lg:hidden bg-gray-800 border-b border-gray-700 shrink-0">
        <button
          type="button"
          onClick={() => setMobileTab('stage')}
          className={`flex-1 py-3 text-sm font-semibold ${mobileTab === 'stage' ? 'bg-green-700 text-white' : 'text-gray-400'}`}
        >
          <i className="fas fa-video mr-2"></i> Classroom
        </button>
        <button
          type="button"
          onClick={() => setMobileTab('sidebar')}
          className={`flex-1 py-3 text-sm font-semibold ${mobileTab === 'sidebar' ? 'bg-green-700 text-white' : 'text-gray-400'}`}
        >
          <i className="fas fa-users mr-2"></i> Participants / Chat
        </button>
      </div>

      <div className="flex-1 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden min-h-0">
        {/* STAGE */}
        <div className={`flex-1 flex flex-col bg-black min-w-0 min-h-[55vh] lg:min-h-0 ${mobileTab === 'sidebar' ? 'hidden lg:flex' : 'flex'}`}>
          <div className="relative flex-1 min-h-0 overflow-hidden">
            {presenting === 'board' && (
              <div className="absolute inset-0 flex flex-col bg-[#8b5cf6] p-4 pt-16 overflow-hidden">
                <div className="mb-3 text-center shrink-0">
                  <h3 className="font-bold text-base text-white drop-shadow-md">
                    Work-related vs Personal
                  </h3>
                </div>
                <div className="flex-1 flex gap-3 overflow-hidden min-h-0">
                  <div className="flex-1 flex flex-col border-2 border-dashed border-white/50 rounded-xl p-3 overflow-y-auto">
                    <div className="bg-[#2d1b4e] text-white px-3 py-1.5 rounded-lg text-xs font-bold mb-3 w-fit shrink-0">Work-related</div>
                    {workItems.map((item) => (
                      <div key={item.id} className="bg-white text-gray-800 p-2.5 rounded-lg mb-2 shadow text-sm shrink-0">{item.text}</div>
                    ))}
                  </div>
                  <div className="flex-1 flex flex-col border-2 border-dashed border-white/50 rounded-xl p-3 overflow-y-auto">
                    <div className="bg-[#2d1b4e] text-white px-3 py-1.5 rounded-lg text-xs font-bold mb-3 w-fit shrink-0">Personal</div>
                    {personalItems.map((item) => (
                      <div key={item.id} className="bg-white text-gray-800 p-2.5 rounded-lg mb-2 shadow text-sm shrink-0">{item.text}</div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {presenting !== 'board' && (
              <div className="absolute inset-0 flex items-center justify-center p-3">
                {presenting === 'screen' && screenStream ? (
                  <TeacherSelfVideo stream={screenStream} label="Your screen" muted />
                ) : localStream ? (
                  <TeacherSelfVideo stream={localStream} label="You (Teacher)" muted />
                ) : (
                  <div className="text-center text-gray-500">
                    <i className="fas fa-video-slash text-6xl mb-3 block opacity-40"></i>
                    <p className="text-sm">Camera unavailable</p>
                  </div>
                )}
              </div>
            )}

            <div className="absolute top-3 left-3 z-20 bg-black/70 backdrop-blur px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-2">
              <i className={`fas ${
                presenting === 'screen' ? 'fa-desktop' :
                presenting === 'board' ? 'fa-chalkboard' : 'fa-video'
              } text-green-400`}></i>
              Showing: <span className="capitalize text-green-300">{presenting}</span>
            </div>
          </div>

          {/* CONTROLS */}
          <div className="shrink-0 h-16 bg-gray-900 border-t border-gray-700 flex items-center justify-center gap-2 px-3 flex-wrap">
            <button
              onClick={() => setMicOn(!micOn)}
              disabled={!isMicAvailable}
              className={`w-11 h-11 rounded-full flex items-center justify-center ${micOn ? 'bg-green-600 hover:bg-green-700' : 'bg-red-600 hover:bg-red-700'} ${!isMicAvailable ? 'opacity-40 cursor-not-allowed' : ''}`}
              title={micOn ? 'Mute microphone' : 'Unmute microphone'}
            >
              <i className={`fas ${micOn ? 'fa-microphone' : 'fa-microphone-slash'} text-white`}></i>
            </button>
            <button
              onClick={() => setCameraOn(!cameraOn)}
              disabled={!isCamAvailable}
              className={`w-11 h-11 rounded-full flex items-center justify-center ${cameraOn ? 'bg-green-600 hover:bg-green-700' : 'bg-red-600 hover:bg-red-700'} ${!isCamAvailable ? 'opacity-40 cursor-not-allowed' : ''}`}
              title={cameraOn ? 'Turn camera off' : 'Turn camera on'}
            >
              <i className={`fas ${cameraOn ? 'fa-video' : 'fa-video-slash'} text-white`}></i>
            </button>
            <div className="w-px h-8 bg-gray-700 mx-1"></div>
            <button
              onClick={() => switchPresenting('camera')}
              className={`px-3 h-11 rounded-lg text-xs font-semibold ${presenting === 'camera' ? 'bg-green-600 text-white' : 'bg-gray-700 text-gray-300 hover:bg-gray-600'}`}
            >
              <i className="fas fa-video mr-1"></i> Camera
            </button>
            {screenStream ? (
              <button onClick={stopScreenShare} className="px-3 h-11 rounded-lg text-xs font-semibold bg-red-600 text-white">
                <i className="fas fa-stop mr-1"></i> Stop Share
              </button>
            ) : (
              <button onClick={startScreenShare} className={`px-3 h-11 rounded-lg text-xs font-semibold ${presenting === 'screen' ? 'bg-green-600 text-white' : 'bg-gray-700 text-gray-300 hover:bg-gray-600'}`}>
                <i className="fas fa-desktop mr-1"></i> Share Screen
              </button>
            )}
            <button
              onClick={() => switchPresenting('board')}
              className={`px-3 h-11 rounded-lg text-xs font-semibold ${presenting === 'board' ? 'bg-green-600 text-white' : 'bg-gray-700 text-gray-300 hover:bg-gray-600'}`}
            >
              <i className="fas fa-chalkboard mr-1"></i> Board
            </button>
          </div>
        </div>

        {/* SIDEBAR */}
        <div className={`w-full lg:w-[340px] bg-gray-800 flex flex-col border-t lg:border-t-0 lg:border-l border-gray-700 shrink-0 min-h-[350px] lg:min-h-0 ${mobileTab === 'stage' ? 'hidden lg:flex' : 'flex'}`}>
          <div className="flex border-b border-gray-700 shrink-0">
            <TabButton active={activeTab === 'waiting'} onClick={() => setActiveTab('waiting')} icon="fa-user-clock" label="Waiting" badge={students.length} highlight={students.length > 0} />
            <TabButton active={activeTab === 'grid'} onClick={() => setActiveTab('grid')} icon="fa-users" label="People" badge={studentsInRoom.length} />
            <TabButton active={activeTab === 'chat'} onClick={() => setActiveTab('chat')} icon="fa-comments" label="Chat" />
            <TabButton active={activeTab === 'attendance'} onClick={() => setActiveTab('attendance')} icon="fa-user-check" label="Attended" badge={attendance.length} />
          </div>

          {activeTab === 'waiting' && (
            <div className="flex-1 p-3 overflow-y-auto">
              {students.length === 0 ? (
                <div className="text-center text-gray-500 py-8">
                  <i className="fas fa-user-clock text-2xl mb-2 block"></i>
                  <p className="text-xs">No pending join requests.</p>
                </div>
              ) : students.map((s) => (
                <div key={s.sid} className="bg-gray-700 rounded-lg p-2.5 mb-2 flex items-center gap-2">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold truncate">{s.firstname} {s.lastname}</p>
                    <p className="text-[10px] text-gray-400">{s.reg} · waiting {s.minutes_waiting ?? 0}m</p>
                  </div>
                  <button onClick={() => approveStudent(s.sid)} className="bg-green-600 hover:bg-green-700 px-2 py-1 rounded text-xs font-semibold">
                    <i className="fas fa-check"></i>
                  </button>
                  <button onClick={() => rejectStudent(s.sid)} className="bg-red-600 hover:bg-red-700 px-2 py-1 rounded text-xs font-semibold">
                    <i className="fas fa-times"></i>
                  </button>
                </div>
              ))}
            </div>
          )}

          {activeTab === 'grid' && (
            <div className="flex-1 p-3 overflow-y-auto">
              <div className="mb-3">
                <p className="text-xs text-gray-400 mb-2">You (Teacher)</p>
                <div className="bg-green-900/40 rounded-lg p-2 flex items-center gap-2">
                  <div className="w-9 h-9 rounded-full bg-green-600 flex items-center justify-center text-sm font-bold">
                    <i className="fas fa-user-tie"></i>
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold truncate">{me ? `${me.fname} ${me.lname}` : 'Teacher'}</p>
                    <p className="text-[10px] text-gray-400">Teacher</p>
                  </div>
                  <div className="flex gap-1.5">
                    <i className={`fas ${micOn ? 'fa-microphone text-green-400' : 'fa-microphone-slash text-red-400'} text-xs`}></i>
                    <i className={`fas ${cameraOn ? 'fa-video text-green-400' : 'fa-video-slash text-red-400'} text-xs`}></i>
                  </div>
                </div>
              </div>
              <p className="text-xs text-gray-400 mb-2">Students in room ({studentsInRoom.length})</p>
              {studentsInRoom.length === 0 ? (
                <div className="text-center text-gray-500 py-4 text-xs">No students yet.</div>
              ) : studentsInRoom.map((p) => (
                <div key={p.socketId} className="bg-gray-700 rounded-lg p-2 mb-2 flex items-center gap-2">
                  <div className="w-9 h-9 rounded-full bg-blue-600 flex items-center justify-center text-sm font-bold">
                    {(p.name || 'S').charAt(0)}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold truncate">{p.name || 'Student'}</p>
                    <p className="text-[10px] text-gray-400">Student</p>
                  </div>
                  <div className="flex gap-1.5 items-center">
                    <i className={`fas ${p.micOn ? 'fa-microphone text-green-400' : 'fa-microphone-slash text-red-400'} text-xs`}></i>
                    <i className={`fas ${p.cameraOn ? 'fa-video text-green-400' : 'fa-video-slash text-red-400'} text-xs`}></i>
                    {raisedHands[p.sid] && <span className="text-sm">✋</span>}
                    <button onClick={() => muteStudent(p.sid)} className="text-[10px] bg-gray-600 hover:bg-gray-500 px-1.5 py-0.5 rounded" title="Force mute">
                      <i className="fas fa-microphone-slash"></i>
                    </button>
                    <button onClick={() => cameraStudent(p.sid, false)} className="text-[10px] bg-gray-600 hover:bg-gray-500 px-1.5 py-0.5 rounded" title="Force camera off">
                      <i className="fas fa-video-slash"></i>
                    </button>
                    <button onClick={() => kickStudent(p.sid)} className="text-[10px] bg-red-700 hover:bg-red-600 px-1.5 py-0.5 rounded" title="Kick">
                      <i className="fas fa-user-slash"></i>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {activeTab === 'chat' && (
            <div className="flex-1 flex flex-col p-3 min-h-0">
              <div className="flex-1 overflow-y-auto space-y-2 mb-3">
                {messages.length === 0 ? (
                  <div className="text-center py-8 text-gray-500">
                    <i className="fas fa-comments text-2xl mb-2 block"></i>
                    <p className="text-xs">No messages yet.</p>
                  </div>
                ) : messages.map((m, i) => (
                  <div key={m.chat_id || i} className={`p-2 rounded-lg text-xs ${m.is_teacher ? 'bg-green-900 mr-6' : 'bg-gray-700 ml-6'}`}>
                    <p className="text-[10px] font-bold text-gray-400 mb-0.5">{m.sender_name}</p>
                    <p>{m.message}</p>
                  </div>
                ))}
                <div ref={chatEndRef} />
              </div>
              <form onSubmit={handleSendMessage} className="flex gap-2 shrink-0">
                <input
                  value={newMessage}
                  onChange={(e) => setNewMessage(e.target.value)}
                  className="flex-1 bg-gray-700 rounded-lg px-3 py-2 text-sm text-white"
                  placeholder="Type message..."
                />
                <button type="submit" className="bg-green-600 hover:bg-green-700 px-3 rounded-lg">
                  <i className="fas fa-paper-plane"></i>
                </button>
              </form>
            </div>
          )}

          {activeTab === 'attendance' && (
            <div className="flex-1 p-3 overflow-y-auto">
              {attendance.length === 0 ? (
                <div className="text-center text-gray-500 py-8 text-xs">No attendance records yet.</div>
              ) : attendance.map((a) => (
                <div key={a.id || a.sid} className="bg-gray-700 rounded-lg p-2 mb-2 flex items-center gap-2">
                  <div className="w-8 h-8 rounded-full bg-gray-600 flex items-center justify-center text-xs font-bold">
                    {(a.firstname || 'S').charAt(0)}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold truncate">{a.firstname} {a.lastname}</p>
                    <p className="text-[10px] text-gray-400">{a.joined_at ? new Date(a.joined_at).toLocaleTimeString() : '—'}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ============================================================
// HELPERS
// ============================================================
function TeacherSelfVideo({ stream, label, muted }) {
  const ref = useRef(null);
  useEffect(() => { if (ref.current && stream) ref.current.srcObject = stream; }, [stream]);
  return (
    <div className="relative w-full h-full">
      <video ref={ref} autoPlay playsInline muted={muted} className="w-full h-full rounded-lg shadow-2xl bg-black object-contain" />
      <div className="absolute bottom-3 left-3 bg-black/70 backdrop-blur px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-2">
        <i className="fas fa-video text-green-400"></i>
        {label}
      </div>
    </div>
  );
}

function TabButton({ active, onClick, icon, label, badge, highlight }) {
  return (
    <button onClick={onClick}
      className={`flex-1 py-3 text-[11px] font-semibold flex items-center justify-center gap-1 relative ${
        active ? 'bg-gray-700 text-white border-b-2 border-green-500' : 'text-gray-400'
      } ${highlight && !active ? 'text-yellow-400' : ''}`}>
      <i className={`fas ${icon}`}></i> {label}
      {badge > 0 && <span className="bg-gray-600 text-white text-[10px] px-1.5 rounded-full">{badge}</span>}
    </button>
  );
}