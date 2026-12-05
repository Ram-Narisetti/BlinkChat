/**
 * BlinkChat - Main Chat & Lifecycle Controller (chat.js)
 * WhatsApp-style UI with Monochrome Black & White theme, inline timestamps,
 * double checkmarks, floating scroll-to-bottom, and Direct P2P / WebSocket routing.
 */

document.addEventListener('DOMContentLoaded', () => {
  const urlParams = new URLSearchParams(window.location.search);
  const roomCode = urlParams.get('code');
  const participantId = urlParams.get('participantId');
  const displayName = urlParams.get('name') || 'Guest';
  const isCreator = urlParams.get('creator') === 'true';

  if (!roomCode || !participantId) {
    window.location.href = 'index.html';
    return;
  }

  // Header Elements (WhatsApp Style)
  const headerPeerName = document.getElementById('headerPeerName');
  const headerAvatar = document.getElementById('headerAvatar');
  const headerRoomCodeBadge = document.getElementById('headerRoomCodeBadge');
  const btnHeaderCopyCode = document.getElementById('btnHeaderCopyCode');
  const btnHeaderBack = document.getElementById('btnHeaderBack');
  const peerStatusDot = document.getElementById('peerStatusDot');
  const peerStatusText = document.getElementById('peerStatusText');

  // Chat Stream & Floating Elements
  const messagesContainer = document.getElementById('messagesContainer');
  const btnScrollBottom = document.getElementById('btnScrollBottom');
  const chatForm = document.getElementById('chatForm');
  const chatInputText = document.getElementById('chatInputText');
  const btnQuickAttach = document.getElementById('btnQuickAttach');
  const fileTransferPanel = document.getElementById('fileTransferPanel');
  const btnToggleFileDrawer = document.getElementById('btnToggleFileDrawer');
  const btnCloseFilePanel = document.getElementById('btnCloseFilePanel');

  // Route Options Elements
  const btnSelectRouteP2P = document.getElementById('btnSelectRouteP2P');
  const btnSelectRouteWs = document.getElementById('btnSelectRouteWs');
  const activeRouteBadge = document.getElementById('activeRouteBadge');
  const routeDescriptionText = document.getElementById('routeDescriptionText');
  const btnToggleRouteQuick = document.getElementById('btnToggleRouteQuick');

  // Leave & Destruction Elements
  const btnLeaveRoom = document.getElementById('btnLeaveRoom');
  const leaveConfirmModalEl = document.getElementById('leaveConfirmModal');
  const leaveConfirmModal = leaveConfirmModalEl ? new bootstrap.Modal(leaveConfirmModalEl) : null;
  const btnConfirmLeave = document.getElementById('btnConfirmLeave');
  const roomDestroyedOverlay = document.getElementById('roomDestroyedOverlay');
  const destroyedTitle = document.getElementById('destroyedTitle');
  const destroyedReason = document.getElementById('destroyedReason');

  // Set initial header info
  if (headerRoomCodeBadge) headerRoomCodeBadge.textContent = `#${roomCode}`;
  if (headerPeerName) headerPeerName.textContent = isCreator ? 'Waiting for Peer...' : 'Host';
  if (headerAvatar) headerAvatar.textContent = isCreator ? '?' : 'H';

  let selectedChatRoute = 'p2p';
  let peerDisplayName = isCreator ? 'Peer' : 'Host';

  // Format today's date badge (e.g. "Wed, Dec 21" style)
  const chatDatePill = document.getElementById('chatDatePill');
  if (chatDatePill) {
    try {
      chatDatePill.textContent = new Intl.DateTimeFormat('en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric'
      }).format(new Date());
    } catch (e) {
      chatDatePill.textContent = 'Today';
    }
  }

  // Back Button triggers Leave Confirmation
  btnHeaderBack?.addEventListener('click', () => {
    leaveConfirmModal?.show();
  });

  // 1-Click Copy Room Code in Menu
  btnHeaderCopyCode?.addEventListener('click', () => {
    navigator.clipboard.writeText(roomCode).then(() => {
      btnHeaderCopyCode.innerHTML = '<i class="bi bi-check-lg hero-accent"></i> <span>Copied!</span>';
      setTimeout(() => {
        btnHeaderCopyCode.innerHTML = '<i class="bi bi-clipboard hero-accent"></i> <span>Copy Room Code</span>';
      }, 1800);
    });
  });

  // WhatsApp Attachment Menu Popover Elements
  const waAttachMenu = document.getElementById('waAttachMenu');
  const attachCameraBtn = document.getElementById('attachCameraBtn');
  const attachPhotosBtn = document.getElementById('attachPhotosBtn');
  const attachFilesBtn = document.getElementById('attachFilesBtn');
  const inputCameraCapture = document.getElementById('inputCameraCapture');
  const inputPhotoPicker = document.getElementById('inputPhotoPicker');
  const inputFilePicker = document.getElementById('inputFilePicker');

  // Toggle Attachment Popover on [+] Button
  btnQuickAttach?.addEventListener('click', (e) => {
    e.stopPropagation();
    waAttachMenu?.classList.toggle('d-none');
  });

  // Close attachment menu if clicking anywhere outside
  document.addEventListener('click', (e) => {
    if (waAttachMenu && !waAttachMenu.contains(e.target) && e.target !== btnQuickAttach && !btnQuickAttach.contains(e.target)) {
      waAttachMenu.classList.add('d-none');
    }
  });

  attachCameraBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    waAttachMenu?.classList.add('d-none');
    inputCameraCapture?.click();
  });

  attachPhotosBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    waAttachMenu?.classList.add('d-none');
    inputPhotoPicker?.click();
  });

  attachFilesBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    waAttachMenu?.classList.add('d-none');
    inputFilePicker?.click();
  });

  // Toggle File Sharing Drawer from header menu
  const toggleFiles = () => fileTransferPanel?.classList.toggle('d-none');
  btnToggleFileDrawer?.addEventListener('click', toggleFiles);
  btnCloseFilePanel?.addEventListener('click', () => fileTransferPanel?.classList.add('d-none'));

  // Leave Room Modal
  btnLeaveRoom?.addEventListener('click', () => {
    leaveConfirmModal?.show();
  });

  btnConfirmLeave?.addEventListener('click', () => {
    leaveConfirmModal?.hide();
    leaveAndDestroy();
  });

  // Floating Scroll-to-Bottom Button Handler
  messagesContainer?.addEventListener('scroll', () => {
    const threshold = 120;
    const isScrolledUp = (messagesContainer.scrollHeight - messagesContainer.scrollTop - messagesContainer.clientHeight) > threshold;
    if (isScrolledUp) {
      btnScrollBottom?.classList.remove('d-none');
    } else {
      btnScrollBottom?.classList.add('d-none');
    }
  });

  btnScrollBottom?.addEventListener('click', () => {
    messagesContainer.scrollTo({
      top: messagesContainer.scrollHeight,
      behavior: 'smooth'
    });
  });

  // Setup Chat Manager Object
  const chatManager = {
    roomCode,
    participantId,
    displayName,
    isCreator,
    socket: null,
    webrtc: null,
    fileTransfer: null,
    videoCall: null,

    sendSignal(signalPayload) {
      this.sendSocketMessage({
        type: 'SIGNAL',
        roomCode: this.roomCode,
        senderId: this.participantId,
        senderName: this.displayName,
        signalPayload: signalPayload
      });
    },

    sendSocketMessage(msgObj) {
      if (this.socket && this.socket.readyState === WebSocket.OPEN) {
        this.socket.send(JSON.stringify(msgObj));
      }
    },

    appendSystemMessage(text) {
      const msgDiv = document.createElement('div');
      msgDiv.className = 'message-system';
      msgDiv.innerHTML = text;
      messagesContainer.appendChild(msgDiv);
      this.scrollToBottom();
    },

    scrollToBottom() {
      messagesContainer.scrollTop = messagesContainer.scrollHeight;
    }
  };

  // Instantiate WebRTC, File Transfer, and Video Call Modules
  const webrtc = new BlinkWebRTC(chatManager);
  const fileTransfer = new BlinkFileTransfer(webrtc, chatManager);
  const videoCall = new BlinkVideoCall(webrtc, chatManager);

  chatManager.webrtc = webrtc;
  chatManager.fileTransfer = fileTransfer;
  chatManager.videoCall = videoCall;

  // WebRTC DataChannel Message Router (Handles P2P Chat and Files)
  webrtc.onDataChannelMessageCallback = (data) => {
    if (typeof data === 'string') {
      try {
        const msg = JSON.parse(data);
        if (msg.type === 'P2P_CHAT') {
          // Direct P2P Chat message received
          updatePeerProfile(msg.senderName);
          renderChatMessage(msg.senderName, msg.content, msg.timestamp, false);
          return;
        }
        fileTransfer.handleControlMessage(msg);
      } catch (e) {
        console.warn('Could not parse DataChannel string message:', e);
      }
      return;
    }

    if (data instanceof ArrayBuffer) {
      fileTransfer.handleIncomingBinaryChunk(data);
    }
  };

  // WebRTC DataChannel Open Handler
  webrtc.onDataChannelOpenCallback = () => {
    updateRouteUI('p2p');
    chatManager.appendSystemMessage(
      '<i class="bi bi-shield-lock me-1"></i> ' +
      'Direct Peer-to-Peer encrypted channel established. Messages and files travel directly between devices.'
    );
  };

  // WebRTC DataChannel Close Handler
  webrtc.onDataChannelCloseCallback = () => {
    updateRouteUI('websocket');
    chatManager.appendSystemMessage(
      '<i class="bi bi-info-circle me-1"></i> ' +
      'P2P DataChannel closed. Switched to WebSocket relay.'
    );
  };

  // Route Option UI Selectors
  btnSelectRouteP2P?.addEventListener('click', () => updateRouteUI('p2p'));
  btnSelectRouteWs?.addEventListener('click', () => updateRouteUI('websocket'));
  btnToggleRouteQuick?.addEventListener('click', () => {
    const nextRoute = selectedChatRoute === 'p2p' ? 'websocket' : 'p2p';
    updateRouteUI(nextRoute);
  });

  function updateRouteUI(route) {
    selectedChatRoute = route;
    if (route === 'p2p') {
      btnSelectRouteP2P?.classList.add('active');
      btnSelectRouteWs?.classList.remove('active');
      if (activeRouteBadge) {
        activeRouteBadge.className = 'badge-p2p';
        activeRouteBadge.innerHTML = '<i class="bi bi-shield-lock-fill"></i> Direct P2P';
      }
      if (routeDescriptionText) {
        routeDescriptionText.textContent = 'End-to-End Encrypted via WebRTC DataChannel.';
      }
    } else {
      btnSelectRouteWs?.classList.add('active');
      btnSelectRouteP2P?.classList.remove('active');
      if (activeRouteBadge) {
        activeRouteBadge.className = 'badge-ws';
        activeRouteBadge.innerHTML = '<i class="bi bi-lightning"></i> WebSocket Relay';
      }
      if (routeDescriptionText) {
        routeDescriptionText.textContent = 'Temporary memory relay (zero disk/database storage).';
      }
    }
  }

  function updatePeerProfile(name) {
    if (!name) return;
    peerDisplayName = name;
    if (headerPeerName) headerPeerName.textContent = name;
    if (headerAvatar) {
      headerAvatar.textContent = name.trim().charAt(0).toUpperCase();
    }
  }

  // Establish WebSocket Connection
  const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const wsUrl = `${wsProtocol}//${window.location.host}/ws?code=${roomCode}&participantId=${participantId}`;
  const socket = new WebSocket(wsUrl);
  chatManager.socket = socket;

  let pingInterval = null;

  socket.onopen = () => {
    console.log('WebSocket connection established.');
    pingInterval = setInterval(() => {
      chatManager.sendSocketMessage({
        type: 'PING',
        roomCode,
        senderId: participantId,
        senderName: displayName
      });
    }, 25000);
  };

  socket.onmessage = (event) => {
    let msg;
    try {
      msg = JSON.parse(event.data);
    } catch (e) {
      return;
    }

    switch (msg.type) {
      case 'CHAT':
        updatePeerProfile(msg.senderName);
        renderChatMessage(msg.senderName, msg.content, msg.timestamp, false);
        break;

      case 'PEER_JOINED':
        if (peerStatusDot) peerStatusDot.className = 'pulse-indicator';
        if (peerStatusText) peerStatusText.textContent = 'online';
        updatePeerProfile(msg.senderName);
        chatManager.appendSystemMessage(`${msg.senderName || 'Peer'} joined this channel.`);

        // Establish Peer-to-Peer Connection: Creator initiates offer
        if (isCreator && !webrtc.dataChannel) {
          webrtc.createDataChannel('blink-channel');
          webrtc.createOffer().catch(console.error);
        }
        break;

      case 'SIGNAL':
        handleSignalMessage(msg.signalPayload);
        break;

      case 'ROOM_DESTROYED':
        handleRoomDestroyed(msg.content || 'Room destroyed.');
        break;

      case 'PONG':
        break;

      default:
        break;
    }
  };

  socket.onclose = () => {
    clearInterval(pingInterval);
    handleRoomDestroyed('Connection closed. The room and all temporary memory have been erased.');
  };

  socket.onerror = () => {
    handleRoomDestroyed('A network or connection error occurred. Room destroyed.');
  };

  // Handle incoming signaling messages
  async function handleSignalMessage(payload) {
    if (!payload) return;

    switch (payload.signalType) {
      case 'offer':
        await webrtc.handleOffer(payload.sdp);
        break;

      case 'answer':
        await webrtc.handleAnswer(payload.sdp);
        break;

      case 'candidate':
        await webrtc.handleCandidate(payload.candidate);
        break;

      case 'call_invite':
        videoCall.handleIncomingCallInvite(payload);
        break;

      case 'call_accepted':
        videoCall.handleCallAccepted();
        break;

      case 'call_declined':
        videoCall.handleCallDeclined();
        break;

      case 'call_hangup':
        videoCall.endCall(false);
        break;

      case 'file_relay_payload':
        fileTransfer.handleRelayFile(payload);
        break;

      case 'file_relay_control':
        fileTransfer.handleControlMessage(payload.controlMsg);
        break;

      default:
        break;
    }
  }

  // Sending Chat Messages
  chatForm.addEventListener('submit', (e) => {
    e.preventDefault();
    submitMessage();
  });

  // Enter to send, Shift+Enter for new line
  chatInputText.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submitMessage();
    }
  });

  function submitMessage() {
    const text = chatInputText.value.trim();
    if (!text) return;

    const timestamp = Date.now();
    let sentViaP2P = false;

    // Direct P2P transmission
    if (selectedChatRoute === 'p2p' && webrtc.isDataChannelReady()) {
      sentViaP2P = webrtc.sendData({
        type: 'P2P_CHAT',
        senderName: displayName,
        content: text,
        timestamp: timestamp
      });
    }

    if (!sentViaP2P) {
      // Fallback or selected WebSocket transmission
      chatManager.sendSocketMessage({
        type: 'CHAT',
        roomCode: roomCode,
        senderId: participantId,
        senderName: displayName,
        content: text,
        timestamp: timestamp
      });
    }

    // Render sent bubble (WhatsApp style with double checkmark)
    renderChatMessage('You', text, timestamp, true);

    chatInputText.value = '';
    chatInputText.style.height = 'auto';
  }

  // WhatsApp-style message rendering matching the uploaded screenshot
  function renderChatMessage(sender, text, timestamp, isSent) {
    const row = document.createElement('div');
    row.className = `message-row ${isSent ? 'sent' : 'received'}`;

    const dateStr = formatWhatsAppTime(timestamp);
    const checksHtml = isSent ? '<span class="msg-check-icon"><i class="bi bi-check-all"></i></span>' : '';

    if (isSent) {
      row.innerHTML = `
        <div class="message-bubble">
          <span class="message-text">${sanitizeText(text)}</span>
          <span class="message-meta-inline">
            <span>${dateStr}</span>
            ${checksHtml}
          </span>
        </div>
      `;
    } else {
      const avatarInitial = (sender || peerDisplayName || 'P').trim().charAt(0).toUpperCase();
      row.innerHTML = `
        <div class="peer-avatar-bubble">${avatarInitial}</div>
        <div class="message-col">
          <div class="sender-label">${sanitizeText(sender || peerDisplayName)}</div>
          <div class="message-bubble">
            <span class="message-text">${sanitizeText(text)}</span>
            <span class="message-meta-inline">
              <span>${dateStr}</span>
            </span>
          </div>
        </div>
      `;
    }

    messagesContainer.appendChild(row);
    chatManager.scrollToBottom();
  }

  function formatWhatsAppTime(ts) {
    const d = new Date(ts);
    let hours = d.getHours();
    const minutes = d.getMinutes();
    const ampm = hours >= 12 ? 'PM' : 'AM';
    hours = hours % 12;
    hours = hours ? hours : 12; // 12 instead of 0
    const strMinutes = minutes < 10 ? '0' + minutes : minutes;
    return `${hours}:${strMinutes} ${ampm}`;
  }

  function sanitizeText(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  // Room Destruction and Resource Release
  function handleRoomDestroyed(reason) {
    videoCall.stopAllTracks();
    fileTransfer.cleanup();
    webrtc.close();

    messagesContainer.innerHTML = '';

    destroyedReason.textContent = reason;
    roomDestroyedOverlay.classList.remove('d-none');
    roomDestroyedOverlay.classList.add('d-flex');
  }

  async function leaveAndDestroy() {
    try {
      chatManager.sendSocketMessage({
        type: 'LEAVE',
        roomCode,
        senderId: participantId
      });

      await fetch('/api/rooms/leave', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          roomCode,
          participantId
        })
      });
    } catch (e) {
      // Ignore network errors on teardown
    } finally {
      handleRoomDestroyed('You have left the room. The room and all temporary memory have been erased.');
    }
  }

  // Auto-resize chat textarea
  chatInputText.addEventListener('input', function() {
    this.style.height = 'auto';
    this.style.height = (this.scrollHeight) + 'px';
  });
});
