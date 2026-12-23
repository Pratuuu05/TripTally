package com.triptally.backend;

import static org.junit.jupiter.api.Assertions.assertThrows;

import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;

class AiUsageGuardTest {

    @Test
    void blocksCallsOverTheHourlyLimit() {
        AiUsageGuard guard = new AiUsageGuard(2);

        guard.check();
        guard.check();

        assertThrows(ResponseStatusException.class, guard::check);
    }
}
