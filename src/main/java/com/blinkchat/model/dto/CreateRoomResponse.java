package com.blinkchat.model.dto;

public class CreateRoomResponse {

    private String roomCode;
    private String participantId;
    private String displayName;
    private long expiresInSeconds;

    public CreateRoomResponse() {}

    public CreateRoomResponse(String roomCode, String participantId, String displayName, long expiresInSeconds) {
        this.roomCode = roomCode;
        this.participantId = participantId;
        this.displayName = displayName;
        this.expiresInSeconds = expiresInSeconds;
    }

    public String getRoomCode() {
        return roomCode;
    }

    public void setRoomCode(String roomCode) {
        this.roomCode = roomCode;
    }

    public String getParticipantId() {
        return participantId;
    }

    public void setParticipantId(String participantId) {
        this.participantId = participantId;
    }

    public String getDisplayName() {
        return displayName;
    }

    public void setDisplayName(String displayName) {
        this.displayName = displayName;
    }

    public long getExpiresInSeconds() {
        return expiresInSeconds;
    }

    public void setExpiresInSeconds(long expiresInSeconds) {
        this.expiresInSeconds = expiresInSeconds;
    }
}
