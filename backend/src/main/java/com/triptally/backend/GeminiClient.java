package com.triptally.backend;

import java.net.http.HttpClient;
import java.time.Duration;
import java.util.List;
import java.util.Map;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;
import org.springframework.web.server.ResponseStatusException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

// Used only when llm.provider=gemini (set LLM_PROVIDER=gemini).
@Component
@ConditionalOnProperty(name = "llm.provider", havingValue = "gemini")
public class GeminiClient implements LlmClient {

    private static final Logger log = LoggerFactory.getLogger(GeminiClient.class);

    private static final String BASE =
            "https://generativelanguage.googleapis.com/v1beta/models/";

    private final RestClient http;
    private final String apiKey;
    private final String model;

    public GeminiClient(@Value("${gemini.api-key:}") String apiKey,
                        @Value("${gemini.model:gemini-3.8-flash}") String model) {
        this.apiKey = apiKey;
        this.model = model;

        JdkClientHttpRequestFactory factory = new JdkClientHttpRequestFactory(
                HttpClient.newBuilder()
                        .version(HttpClient.Version.HTTP_1_1)
                        .connectTimeout(Duration.ofSeconds(10))
                        .build());
        factory.setReadTimeout(Duration.ofSeconds(90));

        this.http = RestClient.builder().requestFactory(factory).build();
    }

    @Override
    public String complete(String systemPrompt, List<Message> messages, int maxTokens) {
        if (apiKey == null || apiKey.isBlank()) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,
                    "AI is not configured. Set the GEMINI_API_KEY environment variable.");
        }

        List<Map<String, Object>> contents = messages.stream()
                .map(m -> Map.<String, Object>of(
                        "role", "assistant".equals(m.role()) ? "model" : "user",
                        "parts", List.of(Map.of("text", m.content()))))
                .toList();

        // Gemini counts its internal "thinking" tokens in the limit too, so leave extra room.
        Map<String, Object> body = Map.<String, Object>of(
                "systemInstruction", Map.of("parts", List.of(Map.of("text", systemPrompt))),
                "contents", contents,
                "generationConfig", Map.of("maxOutputTokens", Math.max(maxTokens * 2, 4096)));

        // Free Gemini models are sometimes busy (503). Retry a few times before giving up.
        int attempts = 3;

        for (int attempt = 1; attempt <= attempts; attempt++) {
            try {
                Map<String, Object> response = http.post()
                        .uri(BASE + model + ":generateContent")
                        .header("x-goog-api-key", apiKey)
                        .contentType(MediaType.APPLICATION_JSON)
                        .body(body)
                        .retrieve()
                        .body(new ParameterizedTypeReference<Map<String, Object>>() { });
                return firstText(response);
            } catch (RestClientResponseException e) {
                int status = e.getStatusCode().value();
                log.warn("Gemini returned HTTP {}", status);
                boolean busy = status == 500 || status == 502 || status == 503 || status == 504;

                if (busy && attempt < attempts) {
                    pause(attempt * 3000L);
                    continue;
                }
                if (status == 429) {
                    throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS,
                            "The free AI limit was reached. Wait a minute and try again.");
                }
                if (busy) {
                    throw new ResponseStatusException(HttpStatus.BAD_GATEWAY,
                            "The AI service is busy right now. Please try again in a minute.");
                }
                throw new ResponseStatusException(HttpStatus.BAD_GATEWAY,
                        "The AI provider returned an error (" + status + ").");
            } catch (RestClientException e) {
                log.warn("Gemini request failed: {}", e.toString());
                throw new ResponseStatusException(HttpStatus.BAD_GATEWAY,
                        "Could not reach the AI provider. Please try again.");
            }
        }

        throw new ResponseStatusException(HttpStatus.BAD_GATEWAY,
                "The AI service is busy right now. Please try again in a minute.");
    }

    private static void pause(long millis) {
        try {
            Thread.sleep(millis);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }

    // Reads candidates[0].content.parts[*].text
    private static String firstText(Map<String, Object> response) {
        Object candidates = response == null ? null : response.get("candidates");

        if (candidates instanceof List<?> list && !list.isEmpty()
                && list.get(0) instanceof Map<?, ?> candidate
                && candidate.get("content") instanceof Map<?, ?> content
                && content.get("parts") instanceof List<?> parts) {
            StringBuilder text = new StringBuilder();
            for (Object part : parts) {
                if (part instanceof Map<?, ?> map && map.get("text") instanceof String t) {
                    text.append(t);
                }
            }
            if (!text.isEmpty()) {
                return text.toString();
            }
        }

        throw new ResponseStatusException(HttpStatus.BAD_GATEWAY,
                "The AI returned an empty response. Please try again.");
    }
}
