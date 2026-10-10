package com.blinkchat.model.dto;

public class RoomStatusResponse {

    private boolean exists;
    private String status;
    private int participantCount;
    private long remainingSeconds;

    public RoomStatusResponse() {}

    public RoomStatusResponse(boolean exists, String status, int participantCount, long remainingSeconds) {
        this.exists = exists;
        this.status = status;
        this.participantCount = participantCount;
        this.remainingSeconds = remainingSeconds;
    }

    public static RoomStatusResponse notFound() {
        return new RoomStatusResponse(false, "NOT_FOUND", 0, 0);
    }

    public boolean isExists() {
        return exists;
    }

    public void setExists(boolean exists) {
        this.exists = exists;
    }

    public String getStatus() {
        return status;
    }

    public void setStatus(String status) {
        this.status = status;
    }

    public int getParticipantCount() {
        return participantCount;
    }

    public void setParticipantCount(int participantCount) {
        this.participantCount = participantCount;
    }

    public long getRemainingSeconds() {
        return remainingSeconds;
    }

    public void setRemainingSeconds(long remainingSeconds) {
        this.remainingSeconds = remainingSeconds;
    }
}
