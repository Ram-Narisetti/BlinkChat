/**
 * BlinkChat - 1-on-1 Audio/Video Calling Module (video-call.js)
 * Implements camera/microphone capture, WebRTC media tracks, call controls,
 * permission denial error handling, and clean media hardware shutdown.
 */

class BlinkVideoCall {
  constructor(webrtcManager, chatManager) {
    this.webrtc = webrtcManager;
    this.chat = chatManager;

    this.localStream = null;
    this.remoteStream = null;
    this.isCallActive = false;
    this.callTimerInterval = null;
    this.callSeconds = 0;

    this.isMicMuted = false;
    this.isCameraOff = false;

    this.initUI();
  }

  initUI() {
    this.btnStartVideoCall = document.getElementById('btnStartVideoCall');
    this.btnStartAudioCall = document.getElementById('btnStartAudioCall');
    this.videoCallOverlay = document.getElementById('videoCallOverlay');
    this.localVideo = document.getElementById('localVideo');
    this.remoteVideo = document.getElementById('remoteVideo');
    this.remotePlaceholder = document.getElementById('remoteVideoPlaceholder');
    this.callDuration = document.getElementById('callDuration');

    this.btnToggleMic = document.getElementById('btnToggleMic');
    this.micIcon = document.getElementById('micIcon');
    this.btnToggleCamera = document.getElementById('btnToggleCamera');
    this.cameraIcon = document.getElementById('cameraIcon');
    this.btnEndCall = document.getElementById('btnEndCall');

    this.incomingCallModalEl = document.getElementById('incomingCallModal');
    this.incomingCallModal = this.incomingCallModalEl ? new bootstrap.Modal(this.incomingCallModalEl) : null;
    this.btnAcceptCall = document.getElementById('btnAcceptCall');
    this.btnDeclineCall = document.getElementById('btnDeclineCall');

    // Start Video Call click
    this.btnStartVideoCall?.addEventListener('click', () => {
      this.initiateCall(false);
    });

    // Start Audio Call click
    this.btnStartAudioCall?.addEventListener('click', () => {
      this.initiateCall(true);
    });

    // Mic Toggle
    this.btnToggleMic?.addEventListener('click', () => {
      this.toggleMic();
    });

    // Camera Toggle
    this.btnToggleCamera?.addEventListener('click', () => {
      this.toggleCamera();
    });

    // End Call
    this.btnEndCall?.addEventListener('click', () => {
      this.endCall(true);
    });

    // Decline Call
    this.btnDeclineCall?.addEventListener('click', () => {
      this.chat.sendSignal({
        signalType: 'call_declined'
      });
      this.incomingCallModal?.hide();
    });

    // Remote Track Listener
    this.webrtc.onRemoteTrackCallback = (stream) => {
      this.remoteStream = stream;
      if (this.remoteVideo) {
        this.remoteVideo.srcObject = stream;
      }
      if (this.remotePlaceholder) {
        this.remotePlaceholder.classList.add('d-none');
      }
    };
  }

  async initiateCall(audioOnly = false) {
    try {
      const callTypeLabel = document.getElementById('callTypeLabel');
      if (callTypeLabel) {
        callTypeLabel.textContent = audioOnly ? '1-on-1 Voice Call' : '1-on-1 Video Call';
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        video: !audioOnly,
        audio: true
      });
      this.localStream = stream;
      if (this.localVideo) this.localVideo.srcObject = stream;

      this.openOverlay();

      // Add tracks to RTCPeerConnection
      const pc = this.webrtc.initPeerConnection();
      stream.getTracks().forEach(track => pc.addTrack(track, stream));

      // Send initial invite signal to peer
      this.chat.sendSignal({
        signalType: 'call_invite',
        callerName: this.chat.displayName,
        audioOnly: audioOnly
      });

      this.chat.appendSystemMessage(audioOnly ? 'Starting voice call...' : 'Starting video call...');
    } catch (err) {
      this.handleMediaError(err);
    }
  }

  async handleIncomingCallInvite(signal) {
    if (this.isCallActive) {
      // Busy
      this.chat.sendSignal({ signalType: 'call_busy' });
      return;
    }

    const callerLabel = document.getElementById('incomingCallerName');
    if (callerLabel) {
      callerLabel.textContent = `${signal.callerName || 'Peer'} is inviting you to a video call...`;
    }

    if (this.btnAcceptCall) {
      this.btnAcceptCall.onclick = async () => {
        this.incomingCallModal?.hide();
        await this.acceptCall();
      };
    }

    this.incomingCallModal?.show();
  }

  async acceptCall() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: true,
        audio: true
      });
      this.localStream = stream;
      if (this.localVideo) this.localVideo.srcObject = stream;

      this.openOverlay();

      const pc = this.webrtc.initPeerConnection();
      stream.getTracks().forEach(track => pc.addTrack(track, stream));

      // Signal caller that call is accepted; caller creates offer
      this.chat.sendSignal({ signalType: 'call_accepted' });
      this.chat.appendSystemMessage('Call connected.');
      this.startTimer();
    } catch (err) {
      this.handleMediaError(err);
    }
  }

  async handleCallAccepted() {
    this.chat.appendSystemMessage('Peer accepted call. Establishing video connection...');
    this.startTimer();
    // Caller creates SDP offer
    await this.webrtc.createOffer();
  }

  handleCallDeclined() {
    this.chat.appendSystemMessage('Peer declined the call.');
    this.endCall(false);
  }

  toggleMic() {
    if (!this.localStream) return;
    const audioTrack = this.localStream.getAudioTracks()[0];
    if (audioTrack) {
      this.isMicMuted = !this.isMicMuted;
      audioTrack.enabled = !this.isMicMuted;

      if (this.isMicMuted) {
        this.btnToggleMic.classList.replace('active', 'muted');
        this.micIcon.className = 'bi bi-mic-mute-fill';
      } else {
        this.btnToggleMic.classList.replace('muted', 'active');
        this.micIcon.className = 'bi bi-mic-fill';
      }
    }
  }

  toggleCamera() {
    if (!this.localStream) return;
    const videoTrack = this.localStream.getVideoTracks()[0];
    if (videoTrack) {
      this.isCameraOff = !this.isCameraOff;
      videoTrack.enabled = !this.isCameraOff;

      if (this.isCameraOff) {
        this.btnToggleCamera.classList.replace('active', 'muted');
        this.cameraIcon.className = 'bi bi-camera-video-off-fill';
      } else {
        this.btnToggleCamera.classList.replace('muted', 'active');
        this.cameraIcon.className = 'bi bi-camera-video-fill';
      }
    }
  }

  endCall(notifyPeer = true) {
    if (notifyPeer) {
      this.chat.sendSignal({ signalType: 'call_hangup' });
    }

    this.stopAllTracks();
    this.stopTimer();

    if (this.videoCallOverlay) {
      this.videoCallOverlay.classList.add('d-none');
    }

    this.isCallActive = false;
    this.isMicMuted = false;
    this.isCameraOff = false;

    // Reset controls UI
    if (this.btnToggleMic) {
      this.btnToggleMic.className = 'btn-round active';
      this.micIcon.className = 'bi bi-mic-fill';
    }
    if (this.btnToggleCamera) {
      this.btnToggleCamera.className = 'btn-round active';
      this.cameraIcon.className = 'bi bi-camera-video-fill';
    }

    this.chat.appendSystemMessage('Video call ended.');
  }

  openOverlay() {
    this.isCallActive = true;
    if (this.videoCallOverlay) {
      this.videoCallOverlay.classList.remove('d-none');
    }
    if (this.remotePlaceholder) {
      this.remotePlaceholder.classList.remove('d-none');
    }
  }

  startTimer() {
    this.callSeconds = 0;
    if (this.callTimerInterval) clearInterval(this.callTimerInterval);
    this.callTimerInterval = setInterval(() => {
      this.callSeconds++;
      const m = Math.floor(this.callSeconds / 60);
      const s = this.callSeconds % 60;
      if (this.callDuration) {
        this.callDuration.textContent = `${m < 10 ? '0' : ''}${m}:${s < 10 ? '0' : ''}${s}`;
      }
    }, 1000);
  }

  stopTimer() {
    if (this.callTimerInterval) {
      clearInterval(this.callTimerInterval);
      this.callTimerInterval = null;
    }
    if (this.callDuration) {
      this.callDuration.textContent = '00:00';
    }
  }

  stopAllTracks() {
    if (this.localStream) {
      this.localStream.getTracks().forEach(track => {
        track.stop(); // Turn off camera/mic hardware
      });
      this.localStream = null;
    }
    if (this.localVideo) {
      this.localVideo.srcObject = null;
    }
    if (this.remoteVideo) {
      this.remoteVideo.srcObject = null;
    }
  }

  handleMediaError(err) {
    console.warn('Media capture error:', err);
    let msg = 'Could not access camera or microphone.';
    if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
      msg = 'Camera/Microphone permission was denied. Please allow camera and mic permissions in your browser address bar.';
    } else if (err.name === 'NotFoundError') {
      msg = 'No camera or microphone device found on this system.';
    }
    alert(msg);
  }
}

window.BlinkVideoCall = BlinkVideoCall;
