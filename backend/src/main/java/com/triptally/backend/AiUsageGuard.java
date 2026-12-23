package com.triptally.backend;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.Deque;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

@Component
public class AiUsageGuard {

    private final int maxPerHour;
    private final Deque<Instant> calls = new ArrayDeque<>();

    public AiUsageGuard(@Value("${llm.max-calls-per-hour:30}") int maxPerHour) {
        this.maxPerHour = maxPerHour;
    }

    public synchronized void check() {
        Instant cutoff = Instant.now().minus(Duration.ofHours(1));

        while (!calls.isEmpty() && calls.peekFirst().isBefore(cutoff)) {
            calls.pollFirst();
        }

        if (calls.size() >= maxPerHour) {
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS,
                    "The demo's hourly AI limit was reached. Please try again later.");
        }

        calls.addLast(Instant.now());
    }
}
