package com.triptally.backend;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Map;

import org.junit.jupiter.api.Test;

class BudgetPlannerTest {

    @Test
    void allocationsAlwaysAddUpToTheBudget() {
        for (long budget : new long[] {100, 12_345, 5_000_001, 999_999_999}) {
            BudgetPlanner.Summary summary = BudgetPlanner.summarise(budget, 3, 2, Map.of());
            long total = summary.lines().stream()
                    .mapToLong(BudgetPlanner.CategoryLine::allocatedPaise).sum();
            assertEquals(budget, total, "no paise may be lost for budget " + budget);
        }
    }

    @Test
    void flagsACategoryThatPassesItsAllocation() {
        // Transport gets 30 percent of 100000 = 30000, and 40000 is spent.
        BudgetPlanner.Summary summary =
                BudgetPlanner.summarise(100_000, 2, 1, Map.of("transport", 40_000L));

        assertTrue(summary.lines().get(0).overAllocation());
        assertFalse(summary.overBudget());
        assertEquals(60_000, summary.remainingPaise());
    }

    @Test
    void flagsATripThatPassesItsTotalBudget() {
        BudgetPlanner.Summary summary =
                BudgetPlanner.summarise(10_000, 1, 1, Map.of("food", 20_000L));

        assertTrue(summary.overBudget());
        assertEquals(-10_000, summary.remainingPaise());
    }

    @Test
    void computesPerPersonPerDayBudget() {
        BudgetPlanner.Summary summary = BudgetPlanner.summarise(600_000, 3, 2, Map.of());
        assertEquals(100_000, summary.perPersonPerDayPaise());
    }
}
