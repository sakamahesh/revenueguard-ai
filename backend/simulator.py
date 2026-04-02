from __future__ import annotations

import random
from typing import Any


def _clip(value: float, minimum: float = 0.02, maximum: float = 0.95) -> float:
    return max(minimum, min(maximum, value))


def simulate_resident_response(
    resident: dict[str, Any], chosen_action: str, turn_index: int
) -> dict[str, Any]:
    """Generate uncertain resident behavior after an agent action."""
    engagement = float(resident.get("engagement_score", 0.5))
    history = float(resident.get("payment_history_score", 0.5))
    days_late = float(resident.get("days_late", 0))
    missed = float(resident.get("missed_payments_last_6m", 0))

    base_paid = 0.40 * history + 0.35 * engagement - 0.01 * days_late - 0.04 * missed
    base_ignored = 0.55 - 0.30 * engagement + 0.01 * days_late + 0.03 * missed
    base_help = 0.18 + 0.03 * missed + (0.12 if days_late > 14 else 0.0)

    action_modifiers = {
        "friendly_nudge": {"paid": 0.10, "ignored": -0.06, "help": 0.00},
        "urgency_escalation": {"paid": 0.07, "ignored": 0.05, "help": 0.03},
        "payment_plan": {"paid": 0.05, "ignored": -0.04, "help": 0.16},
        "human_escalation": {"paid": 0.03, "ignored": 0.02, "help": 0.07},
    }.get(chosen_action, {"paid": 0.0, "ignored": 0.0, "help": 0.0})

    fatigue_penalty = max(0, turn_index - 1) * 0.04

    paid = _clip(base_paid + action_modifiers["paid"] - fatigue_penalty)
    ignored = _clip(base_ignored + action_modifiers["ignored"] + fatigue_penalty)
    asked_for_help = _clip(base_help + action_modifiers["help"])

    total = paid + ignored + asked_for_help
    paid /= total
    ignored /= total
    asked_for_help /= total

    response = random.choices(
        population=["paid", "ignored", "asked_for_help"],
        weights=[paid, ignored, asked_for_help],
        k=1,
    )[0]

    notes = {
        "paid": "Resident completed payment after outreach.",
        "ignored": "Resident did not respond to this touchpoint.",
        "asked_for_help": "Resident requested support options for repayment.",
    }[response]

    return {
        "response": response,
        "notes": notes,
        "probabilities": {
            "paid": round(paid, 3),
            "ignored": round(ignored, 3),
            "asked_for_help": round(asked_for_help, 3),
        },
    }
