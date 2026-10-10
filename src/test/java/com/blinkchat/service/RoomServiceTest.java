package com.blinkchat.service;

import com.blinkchat.exception.RoomException;
import com.blinkchat.model.Room;
import com.blinkchat.model.dto.CreateRoomResponse;
import com.blinkchat.model.dto.JoinRoomResponse;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class RoomServiceTest {

    private RoomService roomService;

    @BeforeEach
    void setUp() {
        roomService = new RoomService();
    }

    @Test
    @DisplayName("Should create room with valid 6-digit numeric code")
    void testCreateRoom() {
        CreateRoomResponse response = roomService.createRoom("Alice");

        assertNotNull(response);
        assertNotNull(response.getRoomCode());
        assertTrue(response.getRoomCode().matches("^[0-9]{6}$"), "Room code must be 6 numeric digits");
        assertNotNull(response.getParticipantId());
        assertEquals("Alice", response.getDisplayName());

        Room room = roomService.getRoom(response.getRoomCode());
        assertNotNull(room);
        assertEquals(1, room.getParticipantCount());
        assertEquals(Room.Status.WAITING, room.getStatus());
    }

    @Test
    @DisplayName("Should allow second participant to join room and set status to ACTIVE")
    void testJoinRoomSuccess() {
        CreateRoomResponse created = roomService.createRoom("Alice");

        JoinRoomResponse joined = roomService.joinRoom(created.getRoomCode(), "Bob");

        assertNotNull(joined);
        assertEquals(created.getRoomCode(), joined.getRoomCode());
        assertEquals("Bob", joined.getDisplayName());
        assertNotEquals(created.getParticipantId(), joined.getParticipantId());

        Room room = roomService.getRoom(created.getRoomCode());
        assertEquals(2, room.getParticipantCount());
        assertEquals(Room.Status.ACTIVE, room.getStatus());
        assertTrue(room.isFull());
    }

    @Test
    @DisplayName("Should reject third participant when room already has two participants")
    void testRejectThirdParticipant() {
        CreateRoomResponse created = roomService.createRoom("Alice");
        roomService.joinRoom(created.getRoomCode(), "Bob");

        RoomException ex = assertThrows(RoomException.class, () -> {
            roomService.joinRoom(created.getRoomCode(), "Charlie");
        });

        assertTrue(ex.getMessage().contains("full"));
    }

    @Test
    @DisplayName("Should reject invalid or nonexistent room code")
    void testRejectInvalidRoomCode() {
        assertThrows(RoomException.class, () -> {
            roomService.joinRoom("invalid", "Bob");
        });

        assertThrows(RoomException.class, () -> {
            roomService.joinRoom("123", "Bob");
        });

        assertThrows(RoomException.class, () -> {
            roomService.joinRoom("999999", "Bob"); // Non-existent
        });
    }

    @Test
    @DisplayName("Should destroy room completely from server memory when a participant leaves")
    void testLeaveRoomDestroysRoom() {
        CreateRoomResponse created = roomService.createRoom("Alice");
        String code = created.getRoomCode();

        roomService.leaveRoom(code, created.getParticipantId());

        assertNull(roomService.getRoom(code), "Room must be removed from memory");
        assertFalse(roomService.validateParticipant(code, created.getParticipantId()));
    }

    @Test
    @DisplayName("Should correctly validate active participants and reject unknown tokens")
    void testValidateParticipant() {
        CreateRoomResponse created = roomService.createRoom("Alice");
        String code = created.getRoomCode();

        assertTrue(roomService.validateParticipant(code, created.getParticipantId()));
        assertFalse(roomService.validateParticipant(code, "random-fake-id"));
        assertFalse(roomService.validateParticipant("000000", created.getParticipantId()));
    }
}
