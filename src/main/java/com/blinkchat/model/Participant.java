package com.blinkchat.model;

import com.fasterxml.jackson.annotation.JsonIgnore;
import org.springframework.web.socket.WebSocketSession;

import java.time.Instant;
import java.util.Objects;

/**
 * In-memory representation of an active room participant.
 * Kept only in RAM; never written to persistent storage.
 */
public class Participant {

    private final String id;
    private final String displayName;
    private final boolean creator;
    private final Instant joinedAt;
    private volatile Instant lastActivityAt;

    @JsonIgnore
    private volatile WebSocketSession webSocketSession;

    public Participant(String id, String displayName, boolean creator) {
        this.id = id;
        this.displayName = displayName;
        this.creator = creator;
        this.joinedAt = Instant.now();
        this.lastActivityAt = Instant.now();
    }

    public String getId() {
        return id;
    }

    public String getDisplayName() {
        return displayName;
    }

    public boolean isCreator() {
        return creator;
    }

    public Instant getJoinedAt() {
        return joinedAt;
    }

    public Instant getLastActivityAt() {
        return lastActivityAt;
    }

    public void touch() {
        this.lastActivityAt = Instant.now();
    }

    public WebSocketSession getWebSocketSession() {
        return webSocketSession;
    }

    public void setWebSocketSession(WebSocketSession webSocketSession) {
        this.webSocketSession = webSocketSession;
    }

    public boolean isConnected() {
        return webSocketSession != null && webSocketSession.isOpen();
    }

    @Override
    public boolean equals(Object o) {
        if (this == o) return true;
        if (!(o instanceof Participant that)) return false;
        return Objects.equals(id, that.id);
    }

    @Override
    public int hashCode() {
        return Objects.hash(id);
    }
}
