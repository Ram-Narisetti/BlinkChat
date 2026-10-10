# BlinkChat — Temporary Private Communication Web Application

> **Tagline:** *"Connect privately. Share freely. Leave no chat history."*

BlinkChat is a lightweight, ephemeral full-stack communication web application built with **Java 17, Spring Boot, Spring WebSocket, and modern Vanilla HTML5/CSS3/JavaScript with Bootstrap 5**. It allows exactly two participants to connect via a randomly generated single-use 6-digit room code, exchange real-time text messages, transfer files peer-to-peer via encrypted **WebRTC DataChannels**, and make 1-on-1 video/audio calls.

---

## 🛡️ Core Architecture & Security Design

1. **Zero Persistent Storage:**
   - **No Database:** Does not use MySQL, PostgreSQL, MongoDB, Redis, or any file-based database.
   - **RAM Only:** Room metadata and active participant tokens are held exclusively in server RAM using `ConcurrentHashMap`.
   - **Never Written to Disk:** Chat messages, audio/video streams, and transferred file bytes are **never** written to server storage.
   - **No Browser Storage Persistence:** Chat messages and file buffers are never saved to `localStorage`, `sessionStorage`, `IndexedDB`, cookies, or service-worker caches.
2. **Direct Peer-to-Peer (P2P) Chat Option:**
   - **Zero Server Transit:** Once the WebRTC connection is negotiated, text chat travels directly between participants via an encrypted **WebRTC DataChannel**. The server never sees, handles, or buffers the message content.
   - **Selectable Routing:** Users can switch between **Direct P2P (E2EE)** and **WebSocket Relay** at any time using the header dropdown or quick-switch button.
   - **Visual Verification:** Each message bubble features a badge showing how it was delivered (`🔒 P2P` vs `⚡ Relay`).
3. **P2P Encrypted File Sharing:**
   - Files (PDF, images, videos, audio, text, docs up to 50MB) are transferred directly between browser peers via the encrypted **WebRTC DataChannel**.
   - Chunked transfer (16 KB slices) with backpressure monitoring (`bufferedAmountLowThreshold`) prevents memory overflow.
   - Receiver must explicitly click **Accept** before bytes begin transmitting.
4. **1-on-1 Video & Audio Calling:**
   - Peer-to-peer WebRTC video and audio streams using Google's public STUN servers. Media is never routed through server storage.
5. **Instant Room Destruction:**
   - As soon as either participant leaves the room, closes their tab, refreshes their browser, or experiences a network disconnect, the room is **permanently destroyed** from server memory.
   - Media tracks (camera/mic) are immediately stopped and hardware is released.
   - Any temporary object URLs (`blob:`) are revoked, and client UI displays are wiped.
   - Any subsequent attempts to join with that 6-digit code are rejected.
5. **Security & Privacy Defense-in-Depth:**
   - **Secure Random Codes:** 6-digit codes generated using `java.security.SecureRandom`.
   - **Two-Participant Hard Limit:** 3rd participants are rejected with `409 Conflict`.
   - **Rate Limiting:** Built-in token bucket rate limiting on IP addresses prevents brute-forcing codes or spamming room creation.
   - **Strict Session Authentication:** Every WebSocket message validates the participant ID and active session against the room code to prevent cross-room message leakage or session spoofing.
   - **Clean Logging:** Application loggers suppress message bodies, file contents, and tokens.
   - **Security Headers:** Enforces `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Cache-Control: no-store`, and strict `Referrer-Policy`.

---

## 📂 Project Structure

```
blinkchat/
├── pom.xml
├── README.md
├── mvnw / mvnw.cmd
└── src/
    ├── main/
    │   ├── java/com/blinkchat/
    │   │   ├── BlinkChatApplication.java
    │   │   ├── config/
    │   │   │   ├── WebSocketConfig.java
    │   │   │   └── WebSecurityConfig.java
    │   │   ├── controller/
    │   │   │   ├── RoomController.java
    │   │   │   └── WebSocketController.java
    │   │   ├── exception/
    │   │   │   └── RoomException.java
    │   │   ├── model/
    │   │   │   ├── ChatMessage.java
    │   │   │   ├── Participant.java
    │   │   │   ├── Room.java
    │   │   │   └── dto/
    │   │   │       ├── CreateRoomResponse.java
    │   │   │       ├── JoinRoomRequest.java
    │   │   │       ├── JoinRoomResponse.java
    │   │   │       ├── LeaveRoomRequest.java
    │   │   │       └── RoomStatusResponse.java
    │   │   └── service/
    │   │       ├── CleanupService.java
    │   │       ├── RateLimiterService.java
    │   │       └── RoomService.java
    │   └── resources/
    │       ├── application.properties
    │       └── static/
    │           ├── index.html
    │           ├── chat.html
    │           ├── css/
    │           │   └── styles.css
    │           └── js/
    │               ├── app.js
    │               ├── chat.js
    │               ├── file-transfer.js
    │               ├── video-call.js
    │               └── webrtc.js
    └── test/
        └── java/com/blinkchat/
            ├── controller/
            │   └── RoomControllerTest.java
            └── service/
                └── RoomServiceTest.java
```

---

## 🚀 Prerequisites & Requirements

- **Java JDK:** Java 17 or higher (tested on Java 17, 21, and 24)
- **Maven:** Maven 3.8+ (or use the included `./mvnw` / `mvnw.cmd` wrapper)
- **Modern Browser:** Chrome, Edge, Firefox, or Safari supporting WebRTC and WebSockets.

---

## 🛠️ Build and Run Instructions

### 1. Run Automated Unit & Integration Tests

```powershell
# Windows
.\mvnw.cmd clean test

# Linux / macOS
./mvnw clean test
```

### 2. Start the Application Locally

```powershell
# Windows
.\mvnw.cmd spring-boot:run

# Linux / macOS
./mvnw spring-boot:run
```

Once started, open your browser and navigate to:
```
http://localhost:8085
```

*(Note: Default port is set to `8085` in `application.properties` to avoid common port 8080 conflicts. You can override it anytime by passing `PORT=8080` or `-Dserver.port=8080`)*.

---

## 🧪 Manual Testing Instructions

### Scenario A: Testing in Two Browser Windows (Localhost)

1. **Step 1 — Create Room (Participant A):**
   - Open Chrome (or your primary browser) and navigate to `http://localhost:8085`.
   - Click **Create Room**. Enter name `"Alice"`. Click **Generate 6-Digit Code**.
   - Notice the large 6-digit code displayed (e.g., `482910`) and the active countdown timer.
   - Click **Copy Code** (or **Copy Join Link**).
   - Click **Enter Chat Room Now**. You will see: *"Waiting for peer..."*.

2. **Step 2 — Join Room (Participant B):**
   - Open a second browser window (e.g. Incognito window, Edge, or Firefox) and navigate to `http://localhost:8085`.
   - Click **Join Room**.
   - Enter the 6-digit code generated in Step 1 (e.g. `482910`), enter name `"Bob"`, and click **Connect to Room**.

3. **Step 3 — Real-Time Text Messaging:**
   - Both users will immediately see the connection status switch to green: *"Bob is online"*.
   - Type a message from Alice and hit <kbd>Enter</kbd>. It appears instantly in Bob's window.
   - Test multiline support using <kbd>Shift</kbd> + <kbd>Enter</kbd>.

4. **Step 4 — Peer-to-Peer File Transfer (PDF / Images / Docs):**
   - In Alice's window, click **Files** (or the paperclip icon) to reveal the P2P transfer drawer.
   - Drag & drop a PDF document or image into the dropzone (or click Browse Files).
   - In Bob's window, an **Incoming File Transfer** prompt appears displaying the file name and size.
   - Click **Accept & Download**.
   - Watch the animated progress bar update in real time as chunks stream across the WebRTC DataChannel.
   - When complete, click the **Save File** button on Bob's window to save the received file.
   - Test rejecting a file: Have Alice send a file and click **Reject** on Bob's modal. Verify transfer aborts cleanly.

5. **Step 5 — 1-on-1 Video & Audio Calling:**
   - In Alice's window, click **Video Call**.
   - Grant browser camera/microphone permissions when prompted.
   - Bob will receive an **Incoming Video Call** modal ringing with Alice's name.
   - Click **Accept Call**.
   - The video overlay appears with local self-preview and remote peer stream.
   - Test clicking **Mute Mic** and **Camera Off** controls.
   - Click **End Call** (red button). Notice that camera/mic indicator lights turn off immediately.

6. **Step 6 — Automatic Room Deletion on Exit or Disconnect:**
   - Click **Leave Room** in Alice's window and confirm.
   - Alice is returned to the clean state.
   - Bob's window immediately displays the fullscreen **"Room Destroyed"** overlay informing them that the other participant disconnected and all memory buffers have been permanently erased.
   - Try to join again using the previous 6-digit code — the server rejects it with *"Room does not exist or has already expired"*.

---

### Scenario B: Testing on Two Physical Devices (LAN / Wi-Fi)

1. Find your machine's local IP address (`ipconfig` on Windows, e.g. `192.168.1.45`).
2. Run `.\mvnw.cmd spring-boot:run`.
3. On Device 1 (e.g. Laptop), open `http://192.168.1.45:8085` and click **Create Room**.
4. On Device 2 (e.g. Smartphone or tablet on the same Wi-Fi), open `http://192.168.1.45:8085` and click **Join Room**.
5. Enter the 6-digit code and communicate seamlessly across physical hardware.
6. *Note on Camera/Microphone on Mobile Devices:* Browsers restrict `getUserMedia` (camera/mic) on external IP addresses unless accessed via `localhost` or `HTTPS`. For cross-device video calling in production, enable HTTPS (see below).

---

## 🔒 Production Deployment, HTTPS, and STUN/TURN

### HTTPS Configuration
To enable SSL/TLS in Spring Boot, add a PKCS12 keystore to `src/main/resources/` and configure in `application.properties`:
```properties
server.port=8443
server.ssl.key-store=classpath:keystore.p12
server.ssl.key-store-password=yourPassword
server.ssl.key-store-type=PKCS12
```

### STUN and TURN Configuration
WebRTC uses STUN for NAT discovery and direct peer connection. In corporate or symmetric NAT environments, a **TURN relay** server is recommended:
In `src/main/resources/static/js/webrtc.js`:
```javascript
this.rtcConfig = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    {
      urls: 'turn:your-turn-server.com:3478',
      username: 'user',
      credential: 'password'
    }
  ]
};
```

---

## ⚠️ Privacy & Limitations Transparency Notice

While BlinkChat avoids intentional persistent storage (no database, no disk writes, no logging of payloads):
- **Client Endpoints:** BlinkChat cannot protect against local device compromise, keyloggers, screen recording, or physical surveillance.
- **Downloaded Files:** Files explicitly downloaded by the receiver reside on their device and cannot be remotely revoked by the sender.
- **Network Metadata:** Network operators or ISPs can observe IP addresses and packet metadata unless a VPN or Tor is utilized.
- **Temporary RAM:** JVM memory is ephemeral and reclaimed upon room destruction, but memory erasure guarantees depend on operating system and hardware characteristics.
