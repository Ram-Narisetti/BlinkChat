/**
 * BlinkChat - Peer-to-Peer In-Chat File Transfer Module (file-transfer.js)
 * Implements WhatsApp-style in-chat media and file bubbles (images, videos, audio, documents),
 * WebRTC DataChannel chunking with backpressure, inline progress, and temporary URL cleanup.
 */

class BlinkFileTransfer {
  constructor(webrtcManager, chatManager) {
    this.webrtc = webrtcManager;
    this.chat = chatManager;

    this.CHUNK_SIZE = 16384; // 16 KB chunks for WebRTC DataChannel
    this.MAX_FILE_SIZE = 50 * 1024 * 1024; // 50 MB limit

    this.pendingOutgoingTransfers = new Map();
    this.pendingIncomingTransfers = new Map();
    this.createdObjectUrls = [];

    this.initUI();
  }

  initUI() {
    this.messagesContainer = document.getElementById('messagesContainer');
    this.inputCameraCapture = document.getElementById('inputCameraCapture');
    this.inputPhotoPicker = document.getElementById('inputPhotoPicker');
    this.inputFilePicker = document.getElementById('inputFilePicker');

    // Attach File Pickers
    const handleFiles = (e) => {
      if (e.target.files && e.target.files.length > 0) {
        Array.from(e.target.files).forEach(f => this.queueOutgoingFile(f));
        e.target.value = '';
      }
    };

    this.inputCameraCapture?.addEventListener('change', handleFiles);
    this.inputPhotoPicker?.addEventListener('change', handleFiles);
    this.inputFilePicker?.addEventListener('change', handleFiles);

    // Direct Drag and drop anywhere onto chat stream
    if (this.messagesContainer) {
      ['dragenter', 'dragover'].forEach(name => {
        this.messagesContainer.addEventListener(name, (e) => {
          e.preventDefault();
          this.messagesContainer.style.background = '#111114';
        });
      });

      ['dragleave', 'drop'].forEach(name => {
        this.messagesContainer.addEventListener(name, (e) => {
          e.preventDefault();
          this.messagesContainer.style.background = '';
        });
      });

      this.messagesContainer.addEventListener('drop', (e) => {
        if (e.dataTransfer && e.dataTransfer.files) {
          Array.from(e.dataTransfer.files).forEach(f => this.queueOutgoingFile(f));
        }
      });
    }
  }

  queueOutgoingFile(file) {
    if (file.size > this.MAX_FILE_SIZE) {
      alert(`File "${file.name}" exceeds the maximum allowed transfer limit of 50 MB.`);
      return;
    }

    const fileId = 'file_' + Math.random().toString(36).substring(2, 10);
    const category = this.getFileCategory(file.type, file.name);
    const localUrl = URL.createObjectURL(file);
    this.createdObjectUrls.push(localUrl);

    const transferRecord = {
      fileId,
      file,
      category,
      localUrl,
      totalChunks: Math.ceil(file.size / this.CHUNK_SIZE),
      status: 'sending'
    };

    this.pendingOutgoingTransfers.set(fileId, transferRecord);

    // Render Sent File Bubble directly inside WhatsApp Chat Stream
    this.renderSentFileBubble(transferRecord);

    // Check routing: WebRTC DataChannel vs WebSocket Relay
    if (this.webrtc.isDataChannelReady()) {
      // Send FILE_OFFER metadata to peer over DataChannel
      this.sendControlMessage({
        action: 'FILE_OFFER',
        fileId,
        senderName: this.chat.displayName,
        name: file.name,
        size: file.size,
        mimeType: file.type || 'application/octet-stream',
        category: category,
        totalChunks: transferRecord.totalChunks
      });
    } else {
      // Send via WebSocket relay as transient ephemeral memory
      const reader = new FileReader();
      reader.onload = () => {
        this.chat.sendSignal({
          signalType: 'file_relay_payload',
          fileId: fileId,
          senderName: this.chat.displayName,
          name: file.name,
          size: file.size,
          mimeType: file.type || 'application/octet-stream',
          category: category,
          dataUrl: reader.result
        });

        // Hide progress bar for instant relay
        const progBox = document.getElementById(`bubble-prog-box-${fileId}`);
        if (progBox) progBox.classList.add('d-none');
      };
      reader.readAsDataURL(file);
    }
  }

  getFileCategory(mime, name) {
    if (mime && mime.startsWith('image/')) return 'image';
    if (mime && mime.startsWith('video/')) return 'video';
    if (mime && mime.startsWith('audio/')) return 'audio';
    const ext = name.split('.').pop().toLowerCase();
    if (['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg'].includes(ext)) return 'image';
    if (['mp4', 'webm', 'mov', 'mkv', 'avi'].includes(ext)) return 'video';
    if (['mp3', 'wav', 'ogg', 'm4a', 'aac'].includes(ext)) return 'audio';
    return 'doc';
  }

  handleIncomingDataChannelMessage(data) {
    if (typeof data === 'string') {
      try {
        const msg = JSON.parse(data);
        this.handleControlMessage(msg);
      } catch (e) {
        console.error('Failed to parse DataChannel message:', e);
      }
      return;
    }

    if (data instanceof ArrayBuffer) {
      this.handleIncomingBinaryChunk(data);
    }
  }

  handleControlMessage(msg) {
    switch (msg.action) {
      case 'FILE_OFFER':
        this.promptIncomingFile(msg);
        break;

      case 'FILE_ACCEPT':
        this.startSendingFileChunks(msg.fileId);
        break;

      case 'FILE_REJECT':
        this.handleTransferRejected(msg.fileId);
        break;

      default:
        break;
    }
  }

  // Incoming File: Renders an inline WhatsApp bubble with Accept/Decline and peer profile
  promptIncomingFile(offer) {
    const timeStr = this.formatTime(Date.now());
    const row = document.createElement('div');
    row.id = `chat-bubble-${offer.fileId}`;
    row.className = 'message-row received';

    const senderName = offer.senderName || 'Peer';
    const avatarInitial = senderName.trim().charAt(0).toUpperCase();

    let previewIcon = '<i class="bi bi-file-earmark-text"></i>';
    if (offer.category === 'image') previewIcon = '<i class="bi bi-image"></i>';
    if (offer.category === 'video') previewIcon = '<i class="bi bi-camera-video"></i>';
    if (offer.category === 'audio') previewIcon = '<i class="bi bi-volume-up-fill"></i>';

    row.innerHTML = `
      <div class="peer-avatar-bubble">${avatarInitial}</div>
      <div class="message-col">
        <div class="sender-label">${this.sanitize(senderName)}</div>
        <div class="message-bubble" style="min-width: 250px;">
          <div class="d-flex align-items-center gap-2 mb-2">
            <div class="chat-doc-icon">${previewIcon}</div>
            <div class="chat-doc-details">
              <div class="chat-doc-name">${this.sanitize(offer.name)}</div>
              <div class="chat-doc-size">${this.formatBytes(offer.size)}</div>
            </div>
          </div>

          <div id="bubble-actions-${offer.fileId}" class="chat-prompt-actions">
            <button type="button" class="btn-bubble-action btn-bubble-accept" id="btnAccept-${offer.fileId}">
              <i class="bi bi-arrow-down-circle me-1"></i> Accept
            </button>
            <button type="button" class="btn-bubble-action btn-bubble-reject" id="btnReject-${offer.fileId}">
              <i class="bi bi-x-circle me-1"></i> Decline
            </button>
          </div>

          <div id="bubble-prog-box-${offer.fileId}" class="chat-transfer-progress d-none">
            <div class="d-flex justify-content-between small text-secondary" style="font-size:0.7rem;">
              <span id="bubble-status-${offer.fileId}">Receiving...</span>
              <span id="bubble-pct-${offer.fileId}">0%</span>
            </div>
            <div class="chat-progress-track">
              <div id="bubble-bar-${offer.fileId}" class="chat-progress-fill" style="width: 0%;"></div>
            </div>
          </div>

          <div class="message-meta-inline">
            <span>${timeStr}</span>
          </div>
        </div>
      </div>
    `;

    this.messagesContainer.appendChild(row);
    this.chat.scrollToBottom();

    // Bind Accept and Reject buttons
    const acceptBtn = document.getElementById(`btnAccept-${offer.fileId}`);
    const rejectBtn = document.getElementById(`btnReject-${offer.fileId}`);

    acceptBtn?.addEventListener('click', () => {
      this.acceptIncomingFile(offer);
    });

    rejectBtn?.addEventListener('click', () => {
      this.rejectIncomingFile(offer);
    });
  }

  acceptIncomingFile(offer) {
    const actionsBox = document.getElementById(`bubble-actions-${offer.fileId}`);
    const progBox = document.getElementById(`bubble-prog-box-${offer.fileId}`);
    if (actionsBox) actionsBox.classList.add('d-none');
    if (progBox) progBox.classList.remove('d-none');

    const transferRecord = {
      fileId: offer.fileId,
      senderName: offer.senderName || 'Peer',
      name: offer.name,
      size: offer.size,
      mimeType: offer.mimeType,
      category: offer.category || this.getFileCategory(offer.mimeType, offer.name),
      totalChunks: offer.totalChunks,
      receivedChunks: [],
      receivedBytes: 0
    };

    this.pendingIncomingTransfers.set(offer.fileId, transferRecord);

    this.sendControlMessage({
      action: 'FILE_ACCEPT',
      fileId: offer.fileId
    });
  }

  rejectIncomingFile(offer) {
    const actionsBox = document.getElementById(`bubble-actions-${offer.fileId}`);
    if (actionsBox) {
      actionsBox.innerHTML = '<span class="small text-secondary fst-italic">Transfer declined</span>';
    }
    this.sendControlMessage({
      action: 'FILE_REJECT',
      fileId: offer.fileId
    });
  }

  handleTransferRejected(fileId) {
    const status = document.getElementById(`bubble-status-${fileId}`);
    if (status) {
      status.textContent = 'Peer declined transfer';
      status.className = 'text-danger';
    }
    this.pendingOutgoingTransfers.delete(fileId);
  }

  // Renders Sent File directly in the chat stream (WhatsApp Style)
  renderSentFileBubble(record) {
    const timeStr = this.formatTime(Date.now());
    const row = document.createElement('div');
    row.id = `chat-bubble-${record.fileId}`;
    row.className = 'message-row sent';

    const isGif = record.file.type === 'image/gif' || record.file.name.toLowerCase().endsWith('.gif');
    let bubbleContent = '';

    if (record.category === 'image') {
      bubbleContent = `
        <div class="chat-media-preview-container" onclick="window.open('${record.localUrl}', '_blank')">
          <img src="${record.localUrl}" class="chat-media-img" alt="${this.sanitize(record.file.name)}">
          ${isGif ? '<div class="media-gif-badge">GIF</div>' : ''}
          <div class="media-meta-overlay">
            <span>${timeStr}</span>
            <span class="msg-check-icon"><i class="bi bi-check-all"></i></span>
          </div>
        </div>
      `;
    } else if (record.category === 'video') {
      bubbleContent = `
        <div class="chat-media-preview-container" id="video-container-${record.fileId}">
          <video src="${record.localUrl}" class="chat-media-video" playsinline preload="metadata"></video>
          <div class="chat-video-play-overlay" id="play-btn-${record.fileId}"><i class="bi bi-play-fill"></i></div>
          <div class="media-meta-overlay">
            <span>${timeStr}</span>
            <span class="msg-check-icon"><i class="bi bi-check-all"></i></span>
          </div>
        </div>
      `;
    } else if (record.category === 'audio') {
      bubbleContent = `
        <div class="chat-audio-card">
          <div class="chat-audio-icon"><i class="bi bi-volume-up-fill"></i></div>
          <div class="chat-audio-details">
            <div class="chat-audio-title">${this.sanitize(record.file.name)}</div>
            <div class="small text-secondary" style="font-size:0.72rem;">${this.formatBytes(record.file.size)}</div>
            <audio src="${record.localUrl}" class="chat-audio-controls" controls></audio>
          </div>
        </div>
        <div class="message-meta-inline">
          <span>${timeStr}</span>
          <span class="msg-check-icon"><i class="bi bi-check-all"></i></span>
        </div>
      `;
    } else {
      // Document / PDF Pill (matching Dog_101.pdf in screenshot)
      bubbleContent = `
        <a href="${record.localUrl}" download="${record.file.name}" class="chat-doc-card">
          <div class="chat-doc-icon"><i class="bi bi-file-earmark-text-fill"></i></div>
          <div class="chat-doc-details">
            <div class="chat-doc-name">${this.sanitize(record.file.name)}</div>
            <div class="chat-doc-size">${this.formatBytes(record.file.size)} &bull; Tap to download</div>
          </div>
        </a>
        <div class="message-meta-inline">
          <span>${timeStr}</span>
          <span class="msg-check-icon"><i class="bi bi-check-all"></i></span>
        </div>
      `;
    }

    row.innerHTML = `
      <div class="message-bubble ${['image', 'video'].includes(record.category) ? 'media-bubble' : ''}">
        ${bubbleContent}
        <div id="bubble-prog-box-${record.fileId}" class="chat-transfer-progress ${this.webrtc.isDataChannelReady() ? '' : 'd-none'}">
          <div class="d-flex justify-content-between small" style="font-size:0.7rem; color:inherit;">
            <span id="bubble-status-${record.fileId}">Sending...</span>
            <span id="bubble-pct-${record.fileId}">0%</span>
          </div>
          <div class="chat-progress-track">
            <div id="bubble-bar-${record.fileId}" class="chat-progress-fill" style="width: 0%;"></div>
          </div>
        </div>
      </div>
    `;

    this.messagesContainer.appendChild(row);
    this.chat.scrollToBottom();

    // Setup video play/pause toggle
    if (record.category === 'video') {
      const vidEl = row.querySelector('video');
      const playBtn = row.querySelector(`#play-btn-${record.fileId}`);
      if (vidEl && playBtn) {
        const togglePlay = (e) => {
          e.stopPropagation();
          if (vidEl.paused) {
            vidEl.play();
            playBtn.style.display = 'none';
          } else {
            vidEl.pause();
            playBtn.style.display = 'flex';
          }
        };
        playBtn.addEventListener('click', togglePlay);
        vidEl.addEventListener('click', togglePlay);
        vidEl.addEventListener('ended', () => {
          playBtn.style.display = 'flex';
        });
      }
    }
  }

  // Renders Incoming Relay File directly in the chat stream
  handleRelayFile(payload) {
    const timeStr = this.formatTime(Date.now());
    const row = document.createElement('div');
    row.id = `chat-bubble-${payload.fileId}`;
    row.className = 'message-row received';

    const senderName = payload.senderName || 'Peer';
    const avatarInitial = senderName.trim().charAt(0).toUpperCase();
    const isGif = (payload.mimeType && payload.mimeType.includes('gif')) || (payload.name && payload.name.toLowerCase().endsWith('.gif'));

    let bubbleContent = '';

    if (payload.category === 'image') {
      bubbleContent = `
        <div class="chat-media-preview-container" onclick="window.open('${payload.dataUrl}', '_blank')">
          <img src="${payload.dataUrl}" class="chat-media-img" alt="${this.sanitize(payload.name)}">
          ${isGif ? '<div class="media-gif-badge">GIF</div>' : ''}
          <div class="media-meta-overlay">
            <span>${timeStr}</span>
          </div>
        </div>
      `;
    } else if (payload.category === 'video') {
      bubbleContent = `
        <div class="chat-media-preview-container">
          <video src="${payload.dataUrl}" class="chat-media-video" playsinline preload="metadata" controls></video>
          <div class="media-meta-overlay">
            <span>${timeStr}</span>
          </div>
        </div>
      `;
    } else if (payload.category === 'audio') {
      bubbleContent = `
        <div class="chat-audio-card">
          <div class="chat-audio-icon"><i class="bi bi-volume-up-fill"></i></div>
          <div class="chat-audio-details">
            <div class="chat-audio-title">${this.sanitize(payload.name)}</div>
            <div class="small text-secondary" style="font-size:0.72rem;">${this.formatBytes(payload.size)}</div>
            <audio src="${payload.dataUrl}" class="chat-audio-controls" controls></audio>
          </div>
        </div>
        <div class="message-meta-inline">
          <span>${timeStr}</span>
        </div>
      `;
    } else {
      bubbleContent = `
        <a href="${payload.dataUrl}" download="${payload.name}" class="chat-doc-card">
          <div class="chat-doc-icon"><i class="bi bi-file-earmark-text-fill"></i></div>
          <div class="chat-doc-details">
            <div class="chat-doc-name">${this.sanitize(payload.name)}</div>
            <div class="chat-doc-size">${this.formatBytes(payload.size)} &bull; Tap to download</div>
          </div>
        </a>
        <div class="message-meta-inline">
          <span>${timeStr}</span>
        </div>
      `;
    }

    row.innerHTML = `
      <div class="peer-avatar-bubble">${avatarInitial}</div>
      <div class="message-col">
        <div class="sender-label">${this.sanitize(senderName)}</div>
        <div class="message-bubble ${['image', 'video'].includes(payload.category) ? 'media-bubble' : ''}">
          ${bubbleContent}
        </div>
      </div>
    `;

    this.messagesContainer.appendChild(row);
    this.chat.scrollToBottom();
  }

  async startSendingFileChunks(fileId) {
    const record = this.pendingOutgoingTransfers.get(fileId);
    if (!record) return;

    record.status = 'sending';
    const statusEl = document.getElementById(`bubble-status-${fileId}`);
    if (statusEl) statusEl.textContent = 'Streaming...';

    const file = record.file;
    const channel = this.webrtc.dataChannel;
    if (!channel || channel.readyState !== 'open') return;

    let offset = 0;
    let chunkIndex = 0;

    channel.bufferedAmountLowThreshold = 65536; // 64 KB threshold for backpressure

    const readAndSendChunk = () => {
      if (offset >= file.size || record.status !== 'sending') {
        const progBox = document.getElementById(`bubble-prog-box-${fileId}`);
        if (progBox) progBox.classList.add('d-none');
        this.pendingOutgoingTransfers.delete(fileId);
        return;
      }

      if (channel.bufferedAmount > channel.bufferedAmountLowThreshold) {
        channel.onbufferedamountlow = () => {
          channel.onbufferedamountlow = null;
          readAndSendChunk();
        };
        return;
      }

      const slice = file.slice(offset, offset + this.CHUNK_SIZE);
      const reader = new FileReader();

      reader.onload = (e) => {
        const chunkData = e.target.result;
        const packed = this.packChunk(fileId, chunkIndex, record.totalChunks, chunkData);
        try {
          channel.send(packed);
          offset += this.CHUNK_SIZE;
          chunkIndex++;

          const pct = Math.min(100, Math.round((offset / file.size) * 100));
          this.updateBubbleProgress(fileId, pct);

          setTimeout(readAndSendChunk, 0);
        } catch (err) {
          console.error('Error sending chunk:', err);
        }
      };

      reader.readAsArrayBuffer(slice);
    };

    readAndSendChunk();
  }

  packChunk(fileId, chunkIndex, totalChunks, arrayBuffer) {
    const enc = new TextEncoder();
    const fileIdBytes = enc.encode(fileId);
    const headerSize = 1 + fileIdBytes.length + 8;
    const totalSize = headerSize + arrayBuffer.byteLength;

    const out = new Uint8Array(totalSize);
    out[0] = fileIdBytes.length;
    out.set(fileIdBytes, 1);

    const view = new DataView(out.buffer);
    const idxOffset = 1 + fileIdBytes.length;
    view.setUint32(idxOffset, chunkIndex);
    view.setUint32(idxOffset + 4, totalChunks);

    out.set(new Uint8Array(arrayBuffer), headerSize);
    return out.buffer;
  }

  unpackChunk(arrayBuffer) {
    const bytes = new Uint8Array(arrayBuffer);
    const idLen = bytes[0];
    const dec = new TextDecoder();
    const fileId = dec.decode(bytes.subarray(1, 1 + idLen));

    const view = new DataView(arrayBuffer);
    const idxOffset = 1 + idLen;
    const chunkIndex = view.getUint32(idxOffset);
    const totalChunks = view.getUint32(idxOffset + 4);

    const headerSize = 1 + idLen + 8;
    const chunkData = arrayBuffer.slice(headerSize);

    return { fileId, chunkIndex, totalChunks, chunkData };
  }

  handleIncomingBinaryChunk(arrayBuffer) {
    const { fileId, chunkIndex, totalChunks, chunkData } = this.unpackChunk(arrayBuffer);
    const record = this.pendingIncomingTransfers.get(fileId);
    if (!record) return;

    record.receivedChunks[chunkIndex] = chunkData;
    record.receivedBytes += chunkData.byteLength;

    const pct = Math.min(100, Math.round((record.receivedBytes / record.size) * 100));
    this.updateBubbleProgress(fileId, pct);

    if (record.receivedChunks.length === totalChunks && !record.receivedChunks.includes(undefined)) {
      this.finalizeIncomingFile(record);
    }
  }

  updateBubbleProgress(fileId, pct) {
    const bar = document.getElementById(`bubble-bar-${fileId}`);
    const pctLabel = document.getElementById(`bubble-pct-${fileId}`);
    if (bar) bar.style.width = `${pct}%`;
    if (pctLabel) pctLabel.textContent = `${pct}%`;
  }

  // Completes received file transfer and renders final WhatsApp media/doc bubble
  finalizeIncomingFile(record) {
    const blob = new Blob(record.receivedChunks, { type: record.mimeType });
    const objectUrl = URL.createObjectURL(blob);
    this.createdObjectUrls.push(objectUrl);

    const row = document.getElementById(`chat-bubble-${record.fileId}`);
    if (!row) return;

    const timeStr = this.formatTime(Date.now());
    const senderName = record.senderName || 'Peer';
    const avatarInitial = senderName.trim().charAt(0).toUpperCase();
    const isGif = (record.mimeType && record.mimeType.includes('gif')) || (record.name && record.name.toLowerCase().endsWith('.gif'));

    let bubbleContent = '';

    if (record.category === 'image') {
      bubbleContent = `
        <div class="chat-media-preview-container" onclick="window.open('${objectUrl}', '_blank')">
          <img src="${objectUrl}" class="chat-media-img" alt="${this.sanitize(record.name)}">
          ${isGif ? '<div class="media-gif-badge">GIF</div>' : ''}
          <div class="media-meta-overlay">
            <span>${timeStr}</span>
          </div>
        </div>
      `;
    } else if (record.category === 'video') {
      bubbleContent = `
        <div class="chat-media-preview-container">
          <video src="${objectUrl}" class="chat-media-video" controls playsinline></video>
          <div class="media-meta-overlay">
            <span>${timeStr}</span>
          </div>
        </div>
      `;
    } else if (record.category === 'audio') {
      bubbleContent = `
        <div class="chat-audio-card">
          <div class="chat-audio-icon"><i class="bi bi-volume-up-fill"></i></div>
          <div class="chat-audio-details">
            <div class="chat-audio-title">${this.sanitize(record.name)}</div>
            <div class="small text-secondary" style="font-size:0.72rem;">${this.formatBytes(record.size)}</div>
            <audio src="${objectUrl}" class="chat-audio-controls" controls></audio>
          </div>
        </div>
        <div class="message-meta-inline">
          <span>${timeStr}</span>
        </div>
      `;
    } else {
      bubbleContent = `
        <a href="${objectUrl}" download="${record.name}" class="chat-doc-card">
          <div class="chat-doc-icon"><i class="bi bi-file-earmark-text-fill"></i></div>
          <div class="chat-doc-details">
            <div class="chat-doc-name">${this.sanitize(record.name)}</div>
            <div class="chat-doc-size">${this.formatBytes(record.size)} &bull; Tap to download</div>
          </div>
        </a>
        <div class="message-meta-inline">
          <span>${timeStr}</span>
        </div>
      `;
    }

    row.innerHTML = `
      <div class="peer-avatar-bubble">${avatarInitial}</div>
      <div class="message-col">
        <div class="sender-label">${this.sanitize(senderName)}</div>
        <div class="message-bubble ${['image', 'video'].includes(record.category) ? 'media-bubble' : ''}">
          ${bubbleContent}
        </div>
      </div>
    `;

    this.chat.scrollToBottom();

    record.receivedChunks = [];
    this.pendingIncomingTransfers.delete(record.fileId);
  }

  sendControlMessage(obj) {
    if (this.webrtc.isDataChannelReady()) {
      this.webrtc.dataChannel.send(JSON.stringify(obj));
    } else {
      this.chat.sendSignal({
        signalType: 'file_relay_control',
        controlMsg: obj
      });
    }
  }

  formatBytes(bytes) {
    if (!bytes || bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
  }

  formatTime(ts) {
    const d = new Date(ts);
    let hours = d.getHours();
    const minutes = d.getMinutes();
    const ampm = hours >= 12 ? 'PM' : 'AM';
    hours = hours % 12;
    hours = hours ? hours : 12;
    const strMinutes = minutes < 10 ? '0' + minutes : minutes;
    return `${hours}:${strMinutes} ${ampm}`;
  }

  sanitize(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  cleanup() {
    this.createdObjectUrls.forEach(url => URL.revokeObjectURL(url));
    this.createdObjectUrls = [];
    this.pendingOutgoingTransfers.clear();
    this.pendingIncomingTransfers.clear();
  }
}

window.BlinkFileTransfer = BlinkFileTransfer;
