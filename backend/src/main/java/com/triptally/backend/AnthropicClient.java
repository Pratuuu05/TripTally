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

@Component
@ConditionalOnProperty(name = "llm.provider", havingValue = "anthropic", matchIfMissing = true)
public class AnthropicClient implements LlmClient {

    private static final String URL = "https://api.anthropic.com/v1/messages";

    private final RestClient http;
    private final String apiKey;
    private final String model;

    public AnthropicClient(@Value("${llm.api-key:}") String apiKey,
                           @Value("${llm.model:claude-haiku-5-5}") String model) {
        this.apiKey = apiKey;
        this.model = model;

        JdkClientHttpRequestFactory factory = new JdkClientHttpRequestFactory(
                HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build());
        factory.setReadTimeout(Duration.ofSeconds(90));

        this.http = RestClient.builder().requestFactory(factory).build();
    }

    @Override
    public String complete(String systemPrompt, List<Message> messages, int maxTokens) {
        if (apiKey == null || apiKey.isBlank()) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,
                    "AI is not configured. Set the ANTHROPIC_API_KEY environment variable.");
        }

        Map<String, Object> body = Map.of(
                "model", model,
                "max_tokens", maxTokens,
                "system", systemPrompt,
                "messages", messages.stream()
                        .map(m -> Map.of("role", m.role(), "content", m.content()))
                        .toList());

        try {
            Map<String, Object> response = http.post()
                    .uri(URL)
                    .header("x-api-key", apiKey)
                    .header("anthropic-version", "2023-06-01")
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(body)
                    .retrieve()
                    .body(new ParameterizedTypeReference<Map<String, Object>>() { });
            return firstText(response);
        } catch (RestClientResponseException e) {
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY,
                    "The AI provider returned an error (" + e.getStatusCode().value() + ").");
        } catch (RestClientException e) {
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY,
                    "Could not reach the AI provider. Please try again.");
        }
    }

    private static String firstText(Map<String, Object> response) {
        Object content = response == null ? null : response.get("content");

        if (content instanceof List<?> blocks) {
            StringBuilder text = new StringBuilder();
            for (Object block : blocks) {
                if (block instanceof Map<?, ?> map
                        && "text".equals(map.get("type"))
                        && map.get("text") instanceof String part) {
                    text.append(part);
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
