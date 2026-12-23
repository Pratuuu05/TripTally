package com.triptally.backend;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

public final class BudgetPlanner {

    private BudgetPlanner() {
    }

    public record Category(String key, String label, int percent) {
    }

    public record CategoryLine(String key, String label, int percent,
                               long allocatedPaise, long spentPaise,
                               boolean overAllocation) {
    }

    public record Summary(long budgetPaise, long spentPaise, long remainingPaise,
                          boolean overBudget, long perDayPaise,
                          long perPersonPerDayPaise, List<CategoryLine> lines) {
    }

    // Frontend jaisa hi split. Aakhri line (buffer) rounding ka bacha hua paisa leti hai.
    public static final List<Category> CATEGORIES = List.of(
            new Category("transport", "Transport", 30),
            new Category("stay", "Stay", 30),
            new Category("food", "Food", 15),
            new Category("activities", "Activities", 10),
            new Category("other", "Other", 5),
            new Category("buffer", "Emergency buffer", 10));

    public static Summary summarise(long budgetPaise, int days, int travellers,
                                    Map<String, Long> spentByCategory) {
        List<CategoryLine> lines = new ArrayList<>();
        long allocatedSoFar = 0;

        for (int i = 0; i < CATEGORIES.size(); i++) {
            Category category = CATEGORIES.get(i);
            boolean isBuffer = i == CATEGORIES.size() - 1;

            long allocated = isBuffer
                    ? budgetPaise - allocatedSoFar
                    : budgetPaise * category.percent() / 100;
            long spent = spentByCategory.getOrDefault(category.key(), 0L);

            allocatedSoFar += allocated;
            lines.add(new CategoryLine(category.key(), category.label(),
                    category.percent(), allocated, spent,
                    !isBuffer && spent > allocated));
        }

        long totalSpent = spentByCategory.values().stream()
                .mapToLong(Long::longValue).sum();
        long remaining = budgetPaise - totalSpent;

        return new Summary(budgetPaise, totalSpent, remaining, remaining < 0,
                budgetPaise / days,
                budgetPaise / ((long) days * travellers),
                lines);
    }
}