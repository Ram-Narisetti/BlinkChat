/**
 * BlinkChat - Landing Page Script (app.js)
 * Manages room creation, 6-digit code generation, join validation, and redirects.
 */

document.addEventListener('DOMContentLoaded', () => {
  const btnGenerateRoom = document.getElementById('btnGenerateRoom');
  const creatorNameInput = document.getElementById('creatorName');
  const createRoomFormStep = document.getElementById('createRoomFormStep');
  const createRoomWaitingStep = document.getElementById('createRoomWaitingStep');
  const displayRoomCode = document.getElementById('displayRoomCode');
  const btnCopyCode = document.getElementById('btnCopyCode');
  const btnCopyLink = document.getElementById('btnCopyLink');
  const waitingTimerText = document.getElementById('waitingTimerText');
  const btnEnterRoomDirectly = document.getElementById('btnEnterRoomDirectly');

  const joinRoomForm = document.getElementById('joinRoomForm');
  const joinRoomCodeInput = document.getElementById('joinRoomCode');
  const guestNameInput = document.getElementById('guestName');
  const joinErrorMessage = document.getElementById('joinErrorMessage');
  const btnJoinRoomSubmit = document.getElementById('btnJoinRoomSubmit');

  let currentRoom = null;
  let timerInterval = null;

  // Auto-detect join query param if someone clicks a shared link
  const urlParams = new URLSearchParams(window.location.search);
  const joinCodeParam = urlParams.get('join');
  if (joinCodeParam && /^[0-9]{6}$/.test(joinCodeParam)) {
    joinRoomCodeInput.value = joinCodeParam;
    const joinModal = new bootstrap.Modal(document.getElementById('joinRoomModal'));
    joinModal.show();
  }

  // Create Room Click
  btnGenerateRoom?.addEventListener('click', async () => {
    btnGenerateRoom.disabled = true;
    btnGenerateRoom.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Creating Room...';

    const creatorName = creatorNameInput.value.trim() || 'Host';

    try {
      const response = await fetch(`/api/rooms?creatorName=${encodeURIComponent(creatorName)}`, {
        method: 'POST'
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Failed to create room');
      }

      currentRoom = await response.json();

      // Show waiting step
      displayRoomCode.textContent = currentRoom.roomCode;
      createRoomFormStep.classList.add('d-none');
      createRoomWaitingStep.classList.remove('d-none');

      // Start waiting timer countdown
      startCountdown(currentRoom.expiresInSeconds || 300);

      // Setup button to enter chat room
      btnEnterRoomDirectly.onclick = () => {
        navigateToChat(currentRoom.roomCode, currentRoom.participantId, currentRoom.displayName, true);
      };

      // Poll room status until 2nd participant joins
      pollForPeerJoin(currentRoom.roomCode, currentRoom.participantId, currentRoom.displayName);

    } catch (err) {
      alert('Error: ' + err.message);
      btnGenerateRoom.disabled = false;
      btnGenerateRoom.innerHTML = '<i class="bi bi-magic me-1"></i> Generate 6-Digit Code';
    }
  });

  // Copy 6-digit Code
  btnCopyCode?.addEventListener('click', () => {
    if (!currentRoom) return;
    navigator.clipboard.writeText(currentRoom.roomCode).then(() => {
      btnCopyCode.innerHTML = '<i class="bi bi-check-lg text-success me-1"></i> Copied!';
      setTimeout(() => {
        btnCopyCode.innerHTML = '<i class="bi bi-clipboard me-1"></i> Copy Code';
      }, 2000);
    });
  });

  // Copy Join Link
  btnCopyLink?.addEventListener('click', () => {
    if (!currentRoom) return;
    const shareUrl = `${window.location.origin}/index.html?join=${currentRoom.roomCode}`;
    navigator.clipboard.writeText(shareUrl).then(() => {
      btnCopyLink.innerHTML = '<i class="bi bi-check-lg text-success me-1"></i> Link Copied!';
      setTimeout(() => {
        btnCopyLink.innerHTML = '<i class="bi bi-link-45deg me-1"></i> Copy Join Link';
      }, 2000);
    });
  });

  // Join Room Form Submission
  joinRoomForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    joinErrorMessage.classList.add('d-none');
    btnJoinRoomSubmit.disabled = true;
    btnJoinRoomSubmit.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Connecting...';

    const code = joinRoomCodeInput.value.trim();
    const guestName = guestNameInput.value.trim() || 'Guest';

    if (!/^[0-9]{6}$/.test(code)) {
      showJoinError('Room code must be exactly 6 numeric digits.');
      btnJoinRoomSubmit.disabled = false;
      btnJoinRoomSubmit.innerHTML = '<i class="bi bi-box-arrow-in-right me-1"></i> Connect to Room';
      return;
    }

    try {
      const response = await fetch('/api/rooms/join', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          roomCode: code,
          displayName: guestName
        })
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Failed to join room.');
      }

      // Successful join -> Navigate directly to chat interface (as guest)
      navigateToChat(data.roomCode, data.participantId, data.displayName, false);

    } catch (err) {
      showJoinError(err.message);
      btnJoinRoomSubmit.disabled = false;
      btnJoinRoomSubmit.innerHTML = '<i class="bi bi-box-arrow-in-right me-1"></i> Connect to Room';
    }
  });

  function showJoinError(msg) {
    joinErrorMessage.textContent = msg;
    joinErrorMessage.classList.remove('d-none');
  }

  function startCountdown(seconds) {
    let remaining = seconds;
    updateTimerDisplay(remaining);

    if (timerInterval) clearInterval(timerInterval);
    timerInterval = setInterval(() => {
      remaining--;
      if (remaining <= 0) {
        clearInterval(timerInterval);
        waitingTimerText.textContent = 'Room expired due to waiting timeout.';
        waitingTimerText.classList.add('text-danger');
      } else {
        updateTimerDisplay(remaining);
      }
    }, 1000);
  }

  function updateTimerDisplay(sec) {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    waitingTimerText.textContent = `Expires in: ${m}:${s < 10 ? '0' : ''}${s}`;
  }

  function pollForPeerJoin(roomCode, participantId, displayName) {
    const checkInterval = setInterval(async () => {
      try {
        const res = await fetch(`/api/rooms/${roomCode}/status`);
        if (!res.ok) {
          clearInterval(checkInterval);
          return;
        }
        const status = await res.json();
        // If peer joined, automatically transition to chat!
        if (status.participantCount >= 2) {
          clearInterval(checkInterval);
          navigateToChat(roomCode, participantId, displayName, true);
        }
      } catch (e) {
        clearInterval(checkInterval);
      }
    }, 2000);
  }

  function navigateToChat(roomCode, participantId, displayName, isCreator = false) {
    // Navigate to chat.html with query parameters
    const params = new URLSearchParams({
      code: roomCode,
      participantId: participantId,
      name: displayName,
      creator: isCreator ? 'true' : 'false'
    });
    window.location.href = `chat.html?${params.toString()}`;
  }
});
