package com.blinkchat.model.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;

public class LeaveRoomRequest {

    @NotBlank(message = "Room code is required")
    @Pattern(regexp = "^[0-9]{6}$", message = "Room code must be exactly 6 numeric digits")
    private String roomCode;

    @NotBlank(message = "Participant ID is required")
    private String participantId;

    public LeaveRoomRequest() {}

    public LeaveRoomRequest(String roomCode, String participantId) {
        this.roomCode = roomCode;
        this.participantId = participantId;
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
}
