package com.blinkchat.service;

import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Lightweight in-memory rate limiter per IP address.
 * Prevents brute-forcing 6-digit room codes and excessive room creation.
 */
@Service
public class RateLimiterService {

    private static final int MAX_JOIN_ATTEMPTS_PER_MINUTE = 15;
    private static final int MAX_CREATE_ATTEMPTS_PER_MINUTE = 10;
    private static final long WINDOW_MILLIS = 60_000L;

    private static class RequestWindow {
        final long windowStart;
        final AtomicInteger count;

        RequestWindow(long windowStart) {
            this.windowStart = windowStart;
            this.count = new AtomicInteger(1);
        }
    }

    private final Map<String, RequestWindow> joinLimits = new ConcurrentHashMap<>();
    private final Map<String, RequestWindow> createLimits = new ConcurrentHashMap<>();

    public boolean allowJoin(String clientIp) {
        return checkLimit(joinLimits, clientIp, MAX_JOIN_ATTEMPTS_PER_MINUTE);
    }

    public boolean allowCreate(String clientIp) {
        return checkLimit(createLimits, clientIp, MAX_CREATE_ATTEMPTS_PER_MINUTE);
    }

    private boolean checkLimit(Map<String, RequestWindow> map, String ip, int maxAllowed) {
        long now = Instant.now().toEpochMilli();
        RequestWindow window = map.compute(ip, (key, existing) -> {
            if (existing == null || (now - existing.windowStart) > WINDOW_MILLIS) {
                return new RequestWindow(now);
            }
            existing.count.incrementAndGet();
            return existing;
        });

        // Periodic eviction if map gets large
        if (map.size() > 5000) {
            map.entrySet().removeIf(e -> (now - e.getValue().windowStart) > WINDOW_MILLIS);
        }

        return window.count.get() <= maxAllowed;
    }
}
