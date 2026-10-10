package com.blinkchat.service;

import com.blinkchat.model.Room;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * Scheduled cleanup service to purge abandoned or expired rooms from memory.
 */
@Service
public class CleanupService {

    private static final Logger log = LoggerFactory.getLogger(CleanupService.class);

    private final RoomService roomService;

    public CleanupService(RoomService roomService) {
        this.roomService = roomService;
    }

    @Scheduled(fixedRate = 30000) // Runs every 30 seconds
    public void cleanupExpiredRooms() {
        Map<String, Room> activeRooms = roomService.getActiveRooms();
        if (activeRooms.isEmpty()) {
            return;
        }

        List<String> expiredCodes = new ArrayList<>();
        for (Room room : activeRooms.values()) {
            if (room.isExpired(
                    RoomService.MAX_ROOM_LIFETIME,
                    RoomService.MAX_INACTIVITY,
                    RoomService.MAX_WAITING_TIME)) {
                expiredCodes.add(room.getCode());
            }
        }

        for (String code : expiredCodes) {
            log.info("Cleaning up expired or inactive room: [PROTECTED]");
            roomService.destroyRoom(code, "Room expired due to inactivity or waiting timeout.");
        }
    }
}
