/**
 * BlinkChat - WebRTC Connection Engine (webrtc.js)
 * Manages RTCPeerConnection, STUN server configuration, ICE candidate exchange,
 * candidate queuing, and unified DataChannel / MediaStream handling for P2P Chat and Files.
 */

class BlinkWebRTC {
  constructor(signalingClient) {
    this.signalingClient = signalingClient;
    this.peerConnection = null;
    this.dataChannel = null;
    this.pendingCandidates = [];

    // Public STUN configuration
    this.rtcConfig = {
      iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' }
      ]
    };

    this.onDataChannelOpenCallback = null;
    this.onDataChannelCloseCallback = null;
    this.onDataChannelMessageCallback = null;
    this.onRemoteTrackCallback = null;
    this.onConnectionStateChangeCallback = null;
  }

  initPeerConnection() {
    if (this.peerConnection) {
      return this.peerConnection;
    }

    this.peerConnection = new RTCPeerConnection(this.rtcConfig);

    // ICE candidate handler
    this.peerConnection.onicecandidate = (event) => {
      if (event.candidate) {
        this.signalingClient.sendSignal({
          signalType: 'candidate',
          candidate: event.candidate
        });
      }
    };

    // Connection state logging & callback
    this.peerConnection.onconnectionstatechange = () => {
      const state = this.peerConnection ? this.peerConnection.connectionState : 'closed';
      if (this.onConnectionStateChangeCallback) {
        this.onConnectionStateChangeCallback(state);
      }
    };

    // Incoming remote media tracks (audio/video)
    this.peerConnection.ontrack = (event) => {
      if (this.onRemoteTrackCallback && event.streams && event.streams[0]) {
        this.onRemoteTrackCallback(event.streams[0]);
      }
    };

    // Incoming DataChannel handler (guest/receiver side)
    this.peerConnection.ondatachannel = (event) => {
      this.setupDataChannel(event.channel);
    };

    return this.peerConnection;
  }

  createDataChannel(channelName = 'blink-channel') {
    this.initPeerConnection();
    const dc = this.peerConnection.createDataChannel(channelName, {
      ordered: true
    });
    this.setupDataChannel(dc);
    return dc;
  }

  setupDataChannel(channel) {
    this.dataChannel = channel;
    this.dataChannel.binaryType = 'arraybuffer';

    this.dataChannel.onopen = () => {
      if (this.onDataChannelOpenCallback) {
        this.onDataChannelOpenCallback();
      }
    };

    this.dataChannel.onmessage = (event) => {
      if (this.onDataChannelMessageCallback) {
        this.onDataChannelMessageCallback(event.data);
      }
    };

    this.dataChannel.onerror = (err) => {
      console.warn('DataChannel error:', err);
    };

    this.dataChannel.onclose = () => {
      if (this.onDataChannelCloseCallback) {
        this.onDataChannelCloseCallback();
      }
    };
  }

  isDataChannelReady() {
    return this.dataChannel && this.dataChannel.readyState === 'open';
  }

  sendData(data) {
    if (!this.isDataChannelReady()) {
      return false;
    }
    if (typeof data === 'object' && !(data instanceof ArrayBuffer)) {
      this.dataChannel.send(JSON.stringify(data));
    } else {
      this.dataChannel.send(data);
    }
    return true;
  }

  async createOffer() {
    this.initPeerConnection();
    const offer = await this.peerConnection.createOffer();
    await this.peerConnection.setLocalDescription(offer);
    this.signalingClient.sendSignal({
      signalType: 'offer',
      sdp: offer
    });
  }

  async handleOffer(offerSdp) {
    this.initPeerConnection();
    await this.peerConnection.setRemoteDescription(new RTCSessionDescription(offerSdp));
    await this.flushPendingCandidates();
    const answer = await this.peerConnection.createAnswer();
    await this.peerConnection.setLocalDescription(answer);
    this.signalingClient.sendSignal({
      signalType: 'answer',
      sdp: answer
    });
  }

  async handleAnswer(answerSdp) {
    if (!this.peerConnection) return;
    await this.peerConnection.setRemoteDescription(new RTCSessionDescription(answerSdp));
    await this.flushPendingCandidates();
  }

  async handleCandidate(candidate) {
    if (!this.peerConnection) return;
    try {
      if (this.peerConnection.remoteDescription) {
        await this.peerConnection.addIceCandidate(new RTCIceCandidate(candidate));
      } else {
        this.pendingCandidates.push(candidate);
      }
    } catch (e) {
      console.warn('Could not add ICE candidate:', e);
    }
  }

  async flushPendingCandidates() {
    while (this.pendingCandidates.length > 0) {
      const cand = this.pendingCandidates.shift();
      try {
        await this.peerConnection.addIceCandidate(new RTCIceCandidate(cand));
      } catch (e) {
        console.warn('Could not add queued ICE candidate:', e);
      }
    }
  }

  close() {
    if (this.dataChannel) {
      try { this.dataChannel.close(); } catch (e) {}
      this.dataChannel = null;
    }
    if (this.peerConnection) {
      try { this.peerConnection.close(); } catch (e) {}
      this.peerConnection = null;
    }
    this.pendingCandidates = [];
  }
}

window.BlinkWebRTC = BlinkWebRTC;
