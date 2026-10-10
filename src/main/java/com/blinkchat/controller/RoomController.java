package com.blinkchat.controller;

import com.blinkchat.exception.RoomException;
import com.blinkchat.model.Room;
import com.blinkchat.model.dto.*;
import com.blinkchat.service.RateLimiterService;
import com.blinkchat.service.RoomService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.time.Duration;
import java.time.Instant;
import java.util.Collections;
import java.util.Map;

@RestController
@RequestMapping("/api/rooms")
@CrossOrigin(origins = "*") // Configurable in production
public class RoomController {

    private final RoomService roomService;
    private final RateLimiterService rateLimiterService;

    public RoomController(RoomService roomService, RateLimiterService rateLimiterService) {
        this.roomService = roomService;
        this.rateLimiterService = rateLimiterService;
    }

    /**
     * Create a new temporary room.
     */
    @PostMapping
    public ResponseEntity<CreateRoomResponse> createRoom(
            @RequestParam(required = false) String creatorName,
            HttpServletRequest request) {

        String clientIp = getClientIp(request);
        if (!rateLimiterService.allowCreate(clientIp)) {
            throw new RoomException("Too many room creation requests. Please wait a moment.", HttpStatus.TOO_MANY_REQUESTS);
        }

        CreateRoomResponse response = roomService.createRoom(creatorName);
        return ResponseEntity.status(HttpStatus.CREATED).body(response);
    }

    /**
     * Join an existing room with a 6-digit code.
     */
    @PostMapping("/join")
    public ResponseEntity<JoinRoomResponse> joinRoom(
            @Valid @RequestBody JoinRoomRequest joinRequest,
            HttpServletRequest request) {

        String clientIp = getClientIp(request);
        if (!rateLimiterService.allowJoin(clientIp)) {
            throw new RoomException("Too many join attempts. Please slow down.", HttpStatus.TOO_MANY_REQUESTS);
        }

        JoinRoomResponse response = roomService.joinRoom(
                joinRequest.getRoomCode(),
                joinRequest.getDisplayName()
        );
        return ResponseEntity.ok(response);
    }

    /**
     * Voluntary leave endpoint.
     */
    @PostMapping("/leave")
    public ResponseEntity<Map<String, String>> leaveRoom(
            @Valid @RequestBody LeaveRoomRequest leaveRequest) {

        roomService.leaveRoom(leaveRequest.getRoomCode(), leaveRequest.getParticipantId());
        return ResponseEntity.ok(Collections.singletonMap("message", "Left room successfully"));
    }

    /**
     * Public room status check without leaking participants or data.
     */
    @GetMapping("/{code}/status")
    public ResponseEntity<RoomStatusResponse> getRoomStatus(@PathVariable String code) {
        if (code == null || !code.matches("^[0-9]{6}$")) {
            return ResponseEntity.ok(RoomStatusResponse.notFound());
        }

        Room room = roomService.getRoom(code);
        if (room == null || room.getStatus() == Room.Status.DESTROYED) {
            return ResponseEntity.ok(RoomStatusResponse.notFound());
        }

        long elapsedSeconds = Duration.between(room.getCreatedAt(), Instant.now()).toSeconds();
        long remaining = Math.max(0, RoomService.MAX_ROOM_LIFETIME.toSeconds() - elapsedSeconds);

        return ResponseEntity.ok(new RoomStatusResponse(
                true,
                room.getStatus().name(),
                room.getParticipantCount(),
                remaining
        ));
    }

    @ExceptionHandler(org.springframework.web.bind.MethodArgumentNotValidException.class)
    public ResponseEntity<Map<String, String>> handleValidationException(org.springframework.web.bind.MethodArgumentNotValidException ex) {
        String message = ex.getBindingResult().getFieldErrors().stream()
                .map(org.springframework.validation.FieldError::getDefaultMessage)
                .findFirst()
                .orElse("Validation failed");
        return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(Collections.singletonMap("error", message));
    }

    @ExceptionHandler(RoomException.class)
    public ResponseEntity<Map<String, String>> handleRoomException(RoomException ex) {
        return ResponseEntity.status(ex.getStatus()).body(Collections.singletonMap("error", ex.getMessage()));
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<Map<String, String>> handleGeneralException(Exception ex) {
        return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                .body(Collections.singletonMap("error", "An unexpected error occurred."));
    }

    private String getClientIp(HttpServletRequest request) {
        String xf = request.getHeader("X-Forwarded-For");
        if (xf != null && !xf.isBlank()) {
            return xf.split(",")[0].trim();
        }
        return request.getRemoteAddr() != null ? request.getRemoteAddr() : "unknown";
    }
}
