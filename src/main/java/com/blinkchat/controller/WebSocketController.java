package com.blinkchat.controller;

import com.blinkchat.model.ChatMessage;
import com.blinkchat.model.Participant;
import com.blinkchat.model.Room;
import com.blinkchat.service.RoomService;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.TextWebSocketHandler;

import java.net.URI;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Real-time WebSocket handler for chat delivery, WebRTC signaling, and session lifecycle.
 * Chat content and file data are NEVER stored to persistent disk or written to logs.
 */
@Component
public class WebSocketController extends TextWebSocketHandler {

    private static final Logger log = LoggerFactory.getLogger(WebSocketController.class);

    private record SessionBinding(String roomCode, String participantId) {}

    private final RoomService roomService;
    private final ObjectMapper objectMapper = new ObjectMapper();
    private final Map<String, SessionBinding> activeSessions = new ConcurrentHashMap<>();

    public WebSocketController(RoomService roomService) {
        this.roomService = roomService;
    }

    @Override
    public void afterConnectionEstablished(WebSocketSession session) throws Exception {
        URI uri = session.getUri();
        if (uri == null || uri.getQuery() == null) {
            session.close(CloseStatus.POLICY_VIOLATION);
            return;
        }

        Map<String, String> params = parseQueryParams(uri.getQuery());
        String roomCode = params.get("code");
        String participantId = params.get("participantId");

        if (roomCode == null || participantId == null || !roomService.validateParticipant(roomCode, participantId)) {
            log.warn("Rejected unauthorized WebSocket connection attempt");
            session.close(CloseStatus.POLICY_VIOLATION);
            return;
        }

        Room room = roomService.getRoom(roomCode);
        if (room == null || room.getStatus() == Room.Status.DESTROYED) {
            session.close(CloseStatus.POLICY_VIOLATION);
            return;
        }

        Participant participant = room.getParticipant(participantId);
        participant.setWebSocketSession(session);
        participant.touch();
        activeSessions.put(session.getId(), new SessionBinding(roomCode, participantId));

        log.info("WebSocket connected for participant in room [PROTECTED]");

        // If peer is already connected, notify both to synchronize presence
        room.getPeerOf(participantId).ifPresent(peer -> {
            WebSocketSession peerSession = peer.getWebSocketSession();
            if (peerSession != null && peerSession.isOpen()) {
                sendDirect(peerSession, new ChatMessage(
                        ChatMessage.Type.PEER_JOINED,
                        roomCode,
                        participant.getId(),
                        participant.getDisplayName(),
                        participant.getDisplayName() + " is online."
                ));

                sendDirect(session, new ChatMessage(
                        ChatMessage.Type.PEER_JOINED,
                        roomCode,
                        peer.getId(),
                        peer.getDisplayName(),
                        peer.getDisplayName() + " is online."
                ));
            }
        });
    }

    @Override
    protected void handleTextMessage(WebSocketSession session, TextMessage message) throws Exception {
        SessionBinding binding = activeSessions.get(session.getId());
        if (binding == null) {
            session.close(CloseStatus.POLICY_VIOLATION);
            return;
        }

        String payload = message.getPayload();
        ChatMessage chatMsg;
        try {
            chatMsg = objectMapper.readValue(payload, ChatMessage.class);
        } catch (Exception e) {
            log.warn("Malformed WebSocket message received");
            return;
        }

        // Validate that sender matches active session binding
        if (!binding.roomCode().equals(chatMsg.getRoomCode()) ||
            !binding.participantId().equals(chatMsg.getSenderId())) {
            log.warn("Rejected spoofed WebSocket message from session {}", session.getId());
            return;
        }

        Room room = roomService.getRoom(binding.roomCode());
        if (room == null || room.getStatus() == Room.Status.DESTROYED) {
            session.close(CloseStatus.NORMAL);
            return;
        }

        room.touch();

        switch (chatMsg.getType()) {
            case CHAT:
                // Forward chat message to the peer without logging contents or writing to disk
                forwardToPeer(room, binding.participantId(), chatMsg);
                break;

            case SIGNAL:
                // Forward WebRTC signaling (offer, answer, ICE candidates, file transfer handshake)
                forwardToPeer(room, binding.participantId(), chatMsg);
                break;

            case LEAVE:
                roomService.leaveRoom(binding.roomCode(), binding.participantId());
                break;

            case PING:
                sendDirect(session, new ChatMessage(
                        ChatMessage.Type.PONG,
                        binding.roomCode(),
                        "SYSTEM",
                        "BlinkChat",
                        "pong"
                ));
                break;

            default:
                break;
        }
    }

    @Override
    public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
        SessionBinding binding = activeSessions.remove(session.getId());
        if (binding != null) {
            log.info("WebSocket disconnected for session {}. Triggering automatic room deletion.", session.getId());
            // In accordance with Section 6: delete entire room as soon as either participant leaves or disconnects
            roomService.destroyRoom(binding.roomCode(), "Peer disconnected. Room destroyed.");
        }
    }

    @Override
    public void handleTransportError(WebSocketSession session, Throwable exception) {
        log.warn("WebSocket transport error for session {}", session.getId());
        SessionBinding binding = activeSessions.remove(session.getId());
        if (binding != null) {
            roomService.destroyRoom(binding.roomCode(), "Connection error. Room destroyed.");
        }
    }

    private void forwardToPeer(Room room, String senderId, ChatMessage message) {
        room.getPeerOf(senderId).ifPresent(peer -> {
            WebSocketSession peerSession = peer.getWebSocketSession();
            if (peerSession != null && peerSession.isOpen()) {
                sendDirect(peerSession, message);
            }
        });
    }

    private void sendDirect(WebSocketSession session, ChatMessage message) {
        try {
            if (session.isOpen()) {
                String json = objectMapper.writeValueAsString(message);
                session.sendMessage(new TextMessage(json));
            }
        } catch (Exception e) {
            log.error("Failed to deliver message to WebSocket session", e);
        }
    }

    private Map<String, String> parseQueryParams(String query) {
        Map<String, String> map = new ConcurrentHashMap<>();
        if (query == null) return map;
        String[] pairs = query.split("&");
        for (String pair : pairs) {
            int idx = pair.indexOf("=");
            if (idx > 0 && idx < pair.length() - 1) {
                map.put(pair.substring(0, idx), pair.substring(idx + 1));
            }
        }
        return map;
    }
}
