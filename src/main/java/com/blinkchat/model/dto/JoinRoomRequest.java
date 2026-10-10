package com.blinkchat.model.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public class JoinRoomRequest {

    @NotBlank(message = "Room code is required")
    @Pattern(regexp = "^[0-9]{6}$", message = "Room code must be exactly 6 numeric digits")
    private String roomCode;

    @Size(max = 30, message = "Display name cannot exceed 30 characters")
    private String displayName;

    public JoinRoomRequest() {}

    public JoinRoomRequest(String roomCode, String displayName) {
        this.roomCode = roomCode;
        this.displayName = displayName;
    }

    public String getRoomCode() {
        return roomCode;
    }

    public void setRoomCode(String roomCode) {
        this.roomCode = roomCode;
    }

    public String getDisplayName() {
        return displayName;
    }

    public void setDisplayName(String displayName) {
        this.displayName = displayName;
    }
}
