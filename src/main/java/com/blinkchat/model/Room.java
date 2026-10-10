package com.blinkchat.model;

import java.time.Duration;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Temporary in-memory room for exactly two participants.
 * Automatically cleared and deleted when either leaves or disconnects.
 */
public class Room {

    public enum Status {
        WAITING,   // Waiting for peer to join
        ACTIVE,    // Both participants joined and connected
        DESTROYED  // Closed and marked for deletion
    }

    private final String code;
    private final Instant createdAt;
    private volatile Instant lastActivityAt;
    private final Map<String, Participant> participants = new ConcurrentHashMap<>();
    private volatile Status status = Status.WAITING;

    public Room(String code) {
        this.code = code;
        this.createdAt = Instant.now();
        this.lastActivityAt = Instant.now();
    }

    public String getCode() {
        return code;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public Instant getLastActivityAt() {
        return lastActivityAt;
    }

    public void touch() {
        this.lastActivityAt = Instant.now();
    }

    public Status getStatus() {
        return status;
    }

    public void setStatus(Status status) {
        this.status = status;
    }

    public synchronized boolean addParticipant(Participant participant) {
        if (participants.size() >= 2 || status == Status.DESTROYED) {
            return false;
        }
        participants.put(participant.getId(), participant);
        touch();
        if (participants.size() == 2) {
            this.status = Status.ACTIVE;
        }
        return true;
    }

    public synchronized Optional<Participant> removeParticipant(String participantId) {
        Participant removed = participants.remove(participantId);
        touch();
        return Optional.ofNullable(removed);
    }

    public Participant getParticipant(String participantId) {
        return participants.get(participantId);
    }

    public List<Participant> getParticipants() {
        return new ArrayList<>(participants.values());
    }

    public Optional<Participant> getPeerOf(String participantId) {
        return participants.values().stream()
                .filter(p -> !p.getId().equals(participantId))
                .findFirst();
    }

    public int getParticipantCount() {
        return participants.size();
    }

    public boolean isFull() {
        return participants.size() >= 2;
    }

    public boolean isExpired(Duration maxLifetime, Duration maxInactivity, Duration maxWaiting) {
        Instant now = Instant.now();
        // Check maximum total lifetime
        if (Duration.between(createdAt, now).compareTo(maxLifetime) > 0) {
            return true;
        }
        // If waiting for second person, enforce waiting timeout
        if (participants.size() < 2 && Duration.between(createdAt, now).compareTo(maxWaiting) > 0) {
            return true;
        }
        // Enforce inactivity timeout
        return Duration.between(lastActivityAt, now).compareTo(maxInactivity) > 0;
    }
}
