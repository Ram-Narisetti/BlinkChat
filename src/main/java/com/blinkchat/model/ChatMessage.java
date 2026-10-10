package com.blinkchat.model;

import com.fasterxml.jackson.annotation.JsonInclude;

import java.time.Instant;

/**
 * Message object exchanged over WebSocket.
 * Transiently processed in RAM for real-time delivery; NEVER logged or persisted to disk/db.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public class ChatMessage {

    public enum Type {
        JOIN,
        PEER_JOINED,
        CHAT,
        SIGNAL,
        LEAVE,
        ROOM_DESTROYED,
        PING,
        PONG,
        ERROR
    }

    private Type type;
    private String roomCode;
    private String senderId;
    private String senderName;
    private String content;
    private Object signalPayload;
    private long timestamp;

    public ChatMessage() {
        this.timestamp = Instant.now().toEpochMilli();
    }

    public ChatMessage(Type type, String roomCode, String senderId, String senderName, String content) {
        this.type = type;
        this.roomCode = roomCode;
        this.senderId = senderId;
        this.senderName = senderName;
        this.content = content;
        this.timestamp = Instant.now().toEpochMilli();
    }

    public Type getType() {
        return type;
    }

    public void setType(Type type) {
        this.type = type;
    }

    public String getRoomCode() {
        return roomCode;
    }

    public void setRoomCode(String roomCode) {
        this.roomCode = roomCode;
    }

    public String getSenderId() {
        return senderId;
    }

    public void setSenderId(String senderId) {
        this.senderId = senderId;
    }

    public String getSenderName() {
        return senderName;
    }

    public void setSenderName(String senderName) {
        this.senderName = senderName;
    }

    public String getContent() {
        return content;
    }

    public void setContent(String content) {
        this.content = content;
    }

    public Object getSignalPayload() {
        return signalPayload;
    }

    public void setSignalPayload(Object signalPayload) {
        this.signalPayload = signalPayload;
    }

    public long getTimestamp() {
        return timestamp;
    }

    public void setTimestamp(long timestamp) {
        this.timestamp = timestamp;
    }
}
