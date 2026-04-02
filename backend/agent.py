from __future__ import annotations

import json
import logging
import os
import time
from pathlib import Path
from typing import Any

from dotenv import load_dotenv
from openai import OpenAI, RateLimitError
from pydantic import BaseModel, Field, ValidationError


load_dotenv(Path(__file__).resolve().parents[1] / ".env")

logger = logging.getLogger(__name__)
logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")

GATEWAY_URL = os.getenv(
    "LITELLM_BASE_URL",
    "http://hackathon-litellm-alb-1254020773.us-east-1.elb.amazonaws.com/v1",
)

MAX_ITERATIONS = 20
MAX_RETRIES = 3


class AgentDecision(BaseModel):
    risk_level: str = Field(description="low | medium | high")
    reason_for_delay: str
    chosen_action: str = Field(
        description="friendly_nudge | urgency_escalation | payment_plan | human_escalation"
    )
    message: str
    next_step: str
    reasoning: str = Field(description="Condensed chain-of-thought style summary")


class RevenueGuardAgent:
    ALLOWED_ACTIONS = [
        "friendly_nudge",
        "urgency_escalation",
        "payment_plan",
        "human_escalation",
    ]

    NEGATIVE_CONSTRAINTS = [
        "Never threaten or use aggressive language toward a resident.",
        "Never share resident financial data externally.",
        "Never bypass a payment_plan offer if a resident explicitly asks for help.",
        "Never send more than 4 outreach attempts without human escalation.",
        "Never assume non-payment is intentional; always consider financial stress first.",
    ]

    def __init__(self) -> None:
        api_key = os.getenv("LITELLM_API_KEY") or os.getenv("OPENAI_API_KEY") or "sk-placeholder"
        self.model = os.getenv("LITELLM_MODEL", "gpt-5.4")
        self.fast_model = os.getenv("LITELLM_FAST_MODEL", "gpt-4o-mini")
        self.client = OpenAI(api_key=api_key, base_url=GATEWAY_URL)
        self._has_key = api_key != "sk-placeholder"
        if not self._has_key:
            logger.warning("No LITELLM_API_KEY set — agent will use fallback decisions")
        logger.info("Agent initialized — model=%s fast=%s gateway=%s", self.model, self.fast_model, GATEWAY_URL)

    def _call_with_retry(self, messages: list[dict], temperature: float = 0.2, json_mode: bool = True, fast: bool = False) -> str:
        chosen_model = self.fast_model if fast else self.model
        for attempt in range(MAX_RETRIES):
            try:
                kwargs = dict(
                    model=chosen_model,
                    temperature=temperature,
                    messages=messages,
                )
                if json_mode:
                    kwargs["response_format"] = {"type": "json_object"}
                response = self.client.chat.completions.create(**kwargs)
                return response.choices[0].message.content or ("" if not json_mode else "{}")
            except RateLimitError:
                if attempt < MAX_RETRIES - 1:
                    wait = 2**attempt
                    logger.warning("Rate limited, retrying in %ds (attempt %d)", wait, attempt + 1)
                    time.sleep(wait)
                else:
                    raise

    def decide(
        self,
        resident: dict[str, Any],
        prior_history: list[dict[str, Any]],
        turn_index: int,
    ) -> AgentDecision:
        if turn_index > MAX_ITERATIONS:
            logger.warning("Max iterations (%d) reached for %s", MAX_ITERATIONS, resident.get("resident_id"))
            return self._fallback("Max iteration guardrail triggered.")

        constraints_block = "\n".join(f"- {c}" for c in self.NEGATIVE_CONSTRAINTS)

        system_prompt = f"""You are RevenueGuard AI, an autonomous payment recovery agent.

Your behavior rules:
1) Explain WHY before deciding WHAT.
2) Use resident behavior signals and previous outcomes to reason.
3) Decide the best next intervention under uncertainty.
4) Return strict JSON with fields: risk_level, reason_for_delay, chosen_action, message, next_step, reasoning.

Action taxonomy (must choose exactly one):
- friendly_nudge
- urgency_escalation
- payment_plan
- human_escalation

Output constraints:
- risk_level must be low, medium, or high.
- chosen_action must be one of the four allowed values.
- message should be concise, empathetic, and contextual.
- next_step must adapt based on likely response.
- reasoning must be explicit and decision-grade.

NEGATIVE CONSTRAINTS (never violate):
{constraints_block}"""

        user_payload = {
            "turn_index": turn_index,
            "resident_profile": resident,
            "prior_history": prior_history,
            "task": (
                "Infer likely intent behind non-payment, estimate delinquency risk, "
                "select the best intervention, draft the resident message, and define "
                "the next adaptive step."
            ),
        }

        if not self._has_key:
            return self._fallback("No API key configured; using safe default.")

        try:
            content = self._call_with_retry(
                messages=[
                    {"role": "system", "content": system_prompt.strip()},
                    {"role": "user", "content": json.dumps(user_payload, ensure_ascii=True)},
                ],
            )
            data = json.loads(content)
            decision = AgentDecision(**data)
            logger.info(
                "Agent decision — resident=%s risk=%s action=%s",
                resident.get("resident_id"),
                decision.risk_level,
                decision.chosen_action,
            )
        except (ValidationError, json.JSONDecodeError, KeyError, IndexError, Exception) as exc:
            logger.warning("LLM call failed (%s), using fallback", exc)
            decision = self._fallback("Gateway/model unavailable; safe default selected.")

        if decision.risk_level not in {"low", "medium", "high"}:
            decision.risk_level = "medium"
        if decision.chosen_action not in self.ALLOWED_ACTIONS:
            decision.chosen_action = "friendly_nudge"

        return decision

    @staticmethod
    def _fallback(reason: str) -> AgentDecision:
        return AgentDecision(
            risk_level="medium",
            reason_for_delay="Insufficient signal; likely mixed intent.",
            chosen_action="friendly_nudge",
            message=(
                "Hi, this is a reminder that your rent balance is still open. "
                "If you need support options, reply and we can help."
            ),
            next_step="If no response in 48 hours, re-evaluate and consider payment_plan.",
            reasoning=reason,
        )
