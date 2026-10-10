package com.blinkchat.service;

import com.blinkchat.exception.RoomException;
import com.blinkchat.model.ChatMessage;
import com.blinkchat.model.Participant;
import com.blinkchat.model.Room;
import com.blinkchat.model.dto.CreateRoomResponse;
import com.blinkchat.model.dto.JoinRoomResponse;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;

import java.security.SecureRandom;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Manages temporary in-memory rooms.
 * No databases, no disk writes, no persistence.
 */
@Service
public class RoomService {

    private static final Logger log = LoggerFactory.getLogger(RoomService.class);

    // Configurable lifetime policies
    public static final Duration MAX_ROOM_LIFETIME = Duration.ofMinutes(60);
    public static final Duration MAX_INACTIVITY = Duration.ofMinutes(15);
    public static final Duration MAX_WAITING_TIME = Duration.ofMinutes(5);

    private final Map<String, Room> activeRooms = new ConcurrentHashMap<>();
    private final SecureRandom secureRandom = new SecureRandom();
    private final ObjectMapper objectMapper = new ObjectMapper();

    /**
     * Creates a new temporary room with a cryptographically random 6-digit code.
     */
    public CreateRoomResponse createRoom(String creatorName) {
        String roomCode = generateUniqueCode();
        Room room = new Room(roomCode);

        String participantId = UUID.randomUUID().toString();
        String displayName = (creatorName != null && !creatorName.trim().isEmpty())
                ? creatorName.trim()
                : "Host";

        Participant creator = new Participant(participantId, displayName, true);
        room.addParticipant(creator);

        activeRooms.put(roomCode, room);
        log.info("Temporary room created with code: [PROTECTED]. Active rooms count: {}", activeRooms.size());

        return new CreateRoomResponse(
                roomCode,
                participantId,
                displayName,
                MAX_WAITING_TIME.toSeconds()
        );
    }

    /**
     * Joins an existing room using a 6-digit code.
     */
    public JoinRoomResponse joinRoom(String roomCode, String participantName) {
        if (roomCode == null || !roomCode.matches("^[0-9]{6}$")) {
            throw new RoomException("Room code must be exactly 6 numeric digits", HttpStatus.BAD_REQUEST);
        }

        Room room = activeRooms.get(roomCode);
        if (room == null || room.getStatus() == Room.Status.DESTROYED) {
            throw new RoomException("Room does not exist or has already expired", HttpStatus.NOT_FOUND);
        }

        synchronized (room) {
            if (room.isFull()) {
                throw new RoomException("Room is already full (maximum 2 participants)", HttpStatus.CONFLICT);
            }

            String participantId = UUID.randomUUID().toString();
            String displayName = (participantName != null && !participantName.trim().isEmpty())
                    ? participantName.trim()
                    : "Guest";

            Participant guest = new Participant(participantId, displayName, false);
            boolean added = room.addParticipant(guest);
            if (!added) {
                throw new RoomException("Could not join room. Room may be full or closed.", HttpStatus.CONFLICT);
            }

            log.info("Participant joined room. Participant count now 2. Room is ACTIVE.");

            // Notify creator via WebSocket if already connected
            notifyCreatorOfPeerJoin(room, guest);

            return new JoinRoomResponse(
                    roomCode,
                    participantId,
                    displayName,
                    MAX_ROOM_LIFETIME.toSeconds()
            );
        }
    }

    /**
     * Destroys a room and terminates both participant sessions.
     */
    public void destroyRoom(String roomCode, String reason) {
        if (roomCode == null) return;
        Room room = activeRooms.remove(roomCode);
        if (room != null) {
            room.setStatus(Room.Status.DESTROYED);
            log.info("Room destroyed. Reason: {}. Remaining rooms: {}", reason, activeRooms.size());

            // Notify participants and close WebSocket connections
            ChatMessage destroyMsg = new ChatMessage(
                    ChatMessage.Type.ROOM_DESTROYED,
                    roomCode,
                    "SYSTEM",
                    "BlinkChat",
                    reason != null ? reason : "Room has been closed and deleted."
            );

            for (Participant participant : room.getParticipants()) {
                WebSocketSession session = participant.getWebSocketSession();
                if (session != null && session.isOpen()) {
                    try {
                        String payload = objectMapper.writeValueAsString(destroyMsg);
                        session.sendMessage(new TextMessage(payload));
                        session.close();
                    } catch (Exception ignored) {
                    }
                }
            }
        }
    }

    /**
     * Participant voluntarily leaves a room. Destroys the room immediately.
     */
    public void leaveRoom(String roomCode, String participantId) {
        Room room = activeRooms.get(roomCode);
        if (room != null) {
            Participant participant = room.getParticipant(participantId);
            String name = (participant != null) ? participant.getDisplayName() : "Participant";
            destroyRoom(roomCode, name + " left the room. Room destroyed.");
        }
    }

    public Room getRoom(String roomCode) {
        return activeRooms.get(roomCode);
    }

    public Map<String, Room> getActiveRooms() {
        return Collections.unmodifiableMap(activeRooms);
    }

    public boolean validateParticipant(String roomCode, String participantId) {
        if (roomCode == null || participantId == null) return false;
        Room room = activeRooms.get(roomCode);
        if (room == null || room.getStatus() == Room.Status.DESTROYED) return false;
        return room.getParticipant(participantId) != null;
    }

    public void touchRoom(String roomCode) {
        Room room = activeRooms.get(roomCode);
        if (room != null) {
            room.touch();
        }
    }

    private void notifyCreatorOfPeerJoin(Room room, Participant newGuest) {
        room.getPeerOf(newGuest.getId()).ifPresent(creator -> {
            WebSocketSession session = creator.getWebSocketSession();
            if (session != null && session.isOpen()) {
                try {
                    ChatMessage peerJoined = new ChatMessage(
                            ChatMessage.Type.PEER_JOINED,
                            room.getCode(),
                            newGuest.getId(),
                            newGuest.getDisplayName(),
                            newGuest.getDisplayName() + " has joined the room."
                    );
                    session.sendMessage(new TextMessage(objectMapper.writeValueAsString(peerJoined)));
                } catch (Exception e) {
                    log.error("Failed to notify creator of peer join", e);
                }
            }
        });
    }

    private String generateUniqueCode() {
        for (int i = 0; i < 1000; i++) {
            // Generate 6-digit number from 100000 to 999999
            int num = 100000 + secureRandom.nextInt(900000);
            String code = String.valueOf(num);
            if (!activeRooms.containsKey(code)) {
                return code;
            }
        }
        throw new RoomException("Unable to generate unique room code. Try again later.", HttpStatus.SERVICE_UNAVAILABLE);
    }
}
