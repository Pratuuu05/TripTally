package com.triptally.backend;

import java.util.List;

import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/chat")
public class ChatController {

    private final ChatService chatService;

    public ChatController(ChatService chatService) {
        this.chatService = chatService;
    }

    @PostMapping
    public ChatResponse chat(@RequestBody ChatRequest request) {
        return new ChatResponse(
                chatService.reply(request.tripId(), request.message(), request.history()));
    }

    public record ChatRequest(Long tripId, String message, List<LlmClient.Message> history) {
    }

    public record ChatResponse(String reply) {
    }
}
