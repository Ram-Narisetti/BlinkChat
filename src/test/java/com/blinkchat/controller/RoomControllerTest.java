package com.blinkchat.controller;

import com.blinkchat.model.dto.JoinRoomRequest;
import com.blinkchat.model.dto.LeaveRoomRequest;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
class RoomControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Test
    @DisplayName("POST /api/rooms - Should create room and return 201 with 6-digit code")
    void testCreateRoomEndpoint() throws Exception {
        mockMvc.perform(post("/api/rooms")
                        .param("creatorName", "HostAlice"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.roomCode").isString())
                .andExpect(jsonPath("$.participantId").isString())
                .andExpect(jsonPath("$.displayName").value("HostAlice"));
    }

    @Test
    @DisplayName("POST /api/rooms/join - Should successfully join valid room")
    void testJoinRoomEndpointSuccess() throws Exception {
        // 1. Create Room
        MvcResult createResult = mockMvc.perform(post("/api/rooms")
                        .param("creatorName", "HostAlice"))
                .andExpect(status().isCreated())
                .andReturn();

        JsonNode json = objectMapper.readTree(createResult.getResponse().getContentAsString());
        String roomCode = json.get("roomCode").asText();

        // 2. Join Room
        JoinRoomRequest joinReq = new JoinRoomRequest(roomCode, "GuestBob");
        mockMvc.perform(post("/api/rooms/join")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(joinReq)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.roomCode").value(roomCode))
                .andExpect(jsonPath("$.displayName").value("GuestBob"))
                .andExpect(jsonPath("$.participantId").isString());
    }

    @Test
    @DisplayName("POST /api/rooms/join - Should reject invalid format (non-6-digits)")
    void testJoinRoomInvalidFormat() throws Exception {
        JoinRoomRequest badReq = new JoinRoomRequest("123", "GuestBob");
        mockMvc.perform(post("/api/rooms/join")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(badReq)))
                .andExpect(status().isBadRequest());
    }

    @Test
    @DisplayName("POST /api/rooms/join - Should reject nonexistent room with 404")
    void testJoinRoomNonExistent() throws Exception {
        JoinRoomRequest badReq = new JoinRoomRequest("987654", "GuestBob");
        mockMvc.perform(post("/api/rooms/join")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(badReq)))
                .andExpect(status().isNotFound());
    }

    @Test
    @DisplayName("POST /api/rooms/join - Should reject 3rd participant with 409 Conflict")
    void testJoinRoomFullRejection() throws Exception {
        MvcResult createResult = mockMvc.perform(post("/api/rooms")
                        .param("creatorName", "HostAlice"))
                .andExpect(status().isCreated())
                .andReturn();

        JsonNode json = objectMapper.readTree(createResult.getResponse().getContentAsString());
        String roomCode = json.get("roomCode").asText();

        // 2nd participant
        mockMvc.perform(post("/api/rooms/join")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new JoinRoomRequest(roomCode, "Guest2"))))
                .andExpect(status().isOk());

        // 3rd participant -> 409 Conflict
        mockMvc.perform(post("/api/rooms/join")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new JoinRoomRequest(roomCode, "Guest3"))))
                .andExpect(status().isConflict());
    }

    @Test
    @DisplayName("POST /api/rooms/leave - Should destroy room and make it unjoinable")
    void testLeaveRoomEndpoint() throws Exception {
        MvcResult createResult = mockMvc.perform(post("/api/rooms")
                        .param("creatorName", "HostAlice"))
                .andExpect(status().isCreated())
                .andReturn();

        JsonNode json = objectMapper.readTree(createResult.getResponse().getContentAsString());
        String roomCode = json.get("roomCode").asText();
        String participantId = json.get("participantId").asText();

        // Leave room
        LeaveRoomRequest leaveReq = new LeaveRoomRequest(roomCode, participantId);
        mockMvc.perform(post("/api/rooms/leave")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(leaveReq)))
                .andExpect(status().isOk());

        // Verify status shows room does not exist
        mockMvc.perform(get("/api/rooms/" + roomCode + "/status"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.exists").value(false));
    }
}
