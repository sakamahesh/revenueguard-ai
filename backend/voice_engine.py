"""Voice call engine — orchestrates AI-powered voice calls with conversation recording.

Two modes controlled by voice_mode flag:
- "script": Agent speaks, resident response simulated (one-way demo)
- "interactive": Agent speaks, listens for real speech, adapts (two-way)

Uses browser Web Speech API for TTS/STT (free, no external service).
"""

from __future__ import annotations

import json
import logging
import random
from datetime import datetime, timezone
from typing import Any

from agent import RevenueGuardAgent
from call_simulator import simulate_phone_call
from simulator import simulate_resident_response

logger = logging.getLogger(__name__)

SIMULATED_RESIDENT_LINES: dict[str, list[str]] = {
    "paid": [
        "Okay, I'll take care of that payment today. Thank you for the reminder.",
        "You're right, I've been meaning to pay. Let me do it now.",
        "I just submitted the payment online. It should reflect soon.",
    ],
    "ignored": [
        "...",
        "I'm busy right now, I can't talk about this.",
        "I'll think about it.",
    ],
    "asked_for_help": [
        "I'm going through a rough patch financially. Can we work out a payment plan?",
        "Is there a way to split this into smaller payments? I want to pay but can't do it all at once.",
        "I lost my job recently. I need some help figuring out how to handle this.",
    ],
}


class VoiceCallSession:
    """Manages a single voice call session with full conversation recording."""

    def __init__(
        self,
        resident: dict[str, Any],
        agent: RevenueGuardAgent,
        voice_mode: str = "script",
        max_turns: int = 4,
        agent_name: str = "Sarah",
    ):
        self.resident = dict(resident)
        self.agent = agent
        self.voice_mode = voice_mode
        self.max_turns = max_turns
        self.agent_name = agent_name
        self.conversation_id = f"CONV-{random.randint(100000, 999999)}"
        self.turns: list[dict[str, Any]] = []
        self.status = "in_progress"
        self.outcome = "in_progress"
        self.started_at = datetime.now(timezone.utc).isoformat()
        self.ended_at: str | None = None
        self.current_turn = 0
        self._working_profile = dict(resident)
        self._prior_history: list[dict[str, Any]] = []
        self._pending_reply: dict[str, Any] | None = None

    def get_next_agent_message(self) -> dict[str, Any]:
        """Return the agent's next spoken message for TTS.
        Turn 1 uses _fast_opening(). Turn 2+ uses cached reply from
        process_interactive_response (single-LLM-call path)."""
        self.current_turn += 1

        if self.current_turn == 1:
            return self._fast_opening()

        if self._pending_reply is not None:
            msg = self._pending_reply
            self._pending_reply = None
            return msg

        spoken_text = self._fast_reply("")
        action = "friendly_nudge"

        call_result = simulate_phone_call(
            resident=self._working_profile, action=action, message=spoken_text,
        )
        agent_turn = {
            "turn": self.current_turn, "speaker": "agent", "message": spoken_text,
            "action": action, "risk_level": "medium", "reasoning": "",
            "next_step": "", "call_record": call_result,
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }
        self.turns.append(agent_turn)
        return {
            "type": "agent_speaking", "turn": self.current_turn, "text": spoken_text,
            "action": action, "risk_level": "medium", "reasoning": "",
            "call_record": call_result,
        }

    def _fast_opening(self) -> dict[str, Any]:
        """Generate the opening greeting with a single fast LLM call."""
        resident = self._working_profile
        first_name = resident.get("name", "there").split()[0]
        balance = resident.get("balance_due", 0)
        days_late = resident.get("days_late", 0)

        try:
            spoken_text = self.agent._call_with_retry(
                messages=[
                    {"role": "system", "content": "You generate natural spoken phone dialogue. Return ONLY the spoken words."},
                    {"role": "user", "content": (
                        f"You are {self.agent_name}, a friendly property management assistant calling {first_name} "
                        f"about a ${balance} rent balance that is {days_late} days overdue.\n"
                        f"Write a warm 2-3 sentence opening: greet them, say why you're calling, "
                        f"ask how they're doing. Sound like a real person, not a robot. "
                        f"Return ONLY the spoken words."
                    )},
                ],
                temperature=0.7,
                json_mode=False,
                fast=True,
            ).strip().strip('"').strip("'")
        except Exception as exc:
            logger.warning("Fast opening LLM failed: %s", exc)
            spoken_text = (
                f"Hi {first_name}, this is {self.agent_name} from the property management team. "
                f"I'm calling about your rent balance of ${balance}. How are you doing today?"
            )

        call_result = simulate_phone_call(
            resident=self._working_profile,
            action="friendly_nudge",
            message=spoken_text,
        )

        agent_turn = {
            "turn": 1,
            "speaker": "agent",
            "message": spoken_text,
            "action": "friendly_nudge",
            "risk_level": "medium" if days_late >= 8 else "low",
            "reasoning": "Opening greeting for voice call",
            "next_step": "Listen for resident response",
            "call_record": call_result,
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }
        self.turns.append(agent_turn)

        return {
            "type": "agent_speaking",
            "turn": 1,
            "text": spoken_text,
            "action": "friendly_nudge",
            "risk_level": agent_turn["risk_level"],
            "reasoning": "Opening greeting",
            "call_record": call_result,
        }

    def _make_spoken(self, agent_message: str, action: str) -> str:
        """Rewrite the agent's text message into natural spoken phone dialogue."""
        conversation_so_far = ""
        for t in self.turns:
            who = "Agent" if t["speaker"] == "agent" else "Resident"
            conversation_so_far += f"{who}: {t['message']}\n"

        resident = self._working_profile
        name = resident.get("name", "there")
        first_name = name.split()[0] if name else "there"
        balance = resident.get("balance_due", 0)
        days_late = resident.get("days_late", 0)

        is_opening = self.current_turn == 1

        if is_opening:
            prompt_text = (
                f"You are a friendly, professional property management AI assistant named {self.agent_name} "
                f"making a phone call to {first_name} about their rent balance of ${balance} "
                f"that is {days_late} days late.\n\n"
                f"Write your opening greeting for this phone call. "
                f"Speak naturally as if you are a real person on the phone. "
                f"Introduce yourself, state why you're calling, and ask how the resident is doing.\n\n"
                f"The action strategy is: {action}\n"
                f"Base it on this draft message: {agent_message}\n\n"
                f"Rules:\n"
                f"- Write 2-4 natural spoken sentences\n"
                f"- Sound warm, conversational, and human — like a real phone call\n"
                f"- Use the resident's first name\n"
                f"- Mention the specific balance amount\n"
                f"- End with a question to invite the resident to respond\n"
                f"- Do NOT use bullet points, JSON, or any formatting\n"
                f"- Return ONLY the spoken words, nothing else"
            )
        else:
            prompt_text = (
                f"You are {self.agent_name}, a friendly property management AI assistant on a phone call "
                f"with {first_name} about their rent balance of ${balance}.\n\n"
                f"Conversation so far:\n{conversation_so_far}\n"
                f"Your action strategy is: {action}\n"
                f"Base your next response on: {agent_message}\n\n"
                f"Rules:\n"
                f"- Write 2-3 natural spoken sentences\n"
                f"- Respond naturally to what the resident just said\n"
                f"- Sound empathetic, warm, and human\n"
                f"- End with a question or clear next step\n"
                f"- Do NOT use bullet points, JSON, or any formatting\n"
                f"- Return ONLY the spoken words, nothing else"
            )

        try:
            content = self.agent._call_with_retry(
                messages=[
                    {"role": "system", "content": "You generate natural spoken dialogue for phone calls. Return ONLY the spoken words with no formatting."},
                    {"role": "user", "content": prompt_text},
                ],
                temperature=0.7,
                json_mode=False,
            )
            spoken = content.strip().strip('"').strip("'")
            if len(spoken) > 10:
                return spoken
        except Exception as exc:
            logger.warning("Spoken rewrite failed: %s", exc)

        return agent_message

    def process_simulated_response(self) -> dict[str, Any]:
        """Script mode — use existing simulator, pick a natural-language line."""
        last_agent = next(
            (t for t in reversed(self.turns) if t["speaker"] == "agent"), None
        )
        action = last_agent["action"] if last_agent else "friendly_nudge"

        simulation = simulate_resident_response(
            resident=self._working_profile,
            chosen_action=action,
            turn_index=self.current_turn,
        )

        spoken_line = random.choice(
            SIMULATED_RESIDENT_LINES.get(simulation["response"], SIMULATED_RESIDENT_LINES["ignored"])
        )

        resident_turn = {
            "turn": self.current_turn,
            "speaker": "resident",
            "message": spoken_line,
            "response_type": simulation["response"],
            "source": "simulated",
            "probabilities": simulation["probabilities"],
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }
        self.turns.append(resident_turn)
        self._apply_outcome(simulation["response"])
        self._record_to_history(action, simulation)

        if simulation["response"] == "paid" or self.current_turn >= self.max_turns:
            self._end_call(simulation["response"])

        return {
            "type": "resident_responded",
            "turn": self.current_turn,
            "text": spoken_line,
            "response_type": simulation["response"],
            "source": "simulated",
            "call_active": self.is_active,
        }

    def process_interactive_response(self, transcribed_text: str) -> dict[str, Any]:
        """Interactive mode — classify AND generate reply in ONE LLM call."""
        result = self._classify_and_reply(transcribed_text)
        response_type = result["response_type"]
        spoken_reply = result["reply"]

        resident_turn = {
            "turn": self.current_turn,
            "speaker": "resident",
            "message": transcribed_text,
            "response_type": response_type,
            "source": "transcribed",
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }
        self.turns.append(resident_turn)

        last_agent = next(
            (t for t in reversed(self.turns) if t["speaker"] == "agent"), None
        )
        action = last_agent["action"] if last_agent else "friendly_nudge"

        self._apply_outcome(response_type)
        self._record_to_history(action, {"response": response_type, "notes": transcribed_text})

        if response_type == "paid" or self.current_turn >= self.max_turns:
            self._end_call(response_type)

        call_result = simulate_phone_call(
            resident=self._working_profile, action=action, message=spoken_reply,
        )
        agent_turn = {
            "turn": self.current_turn + 1, "speaker": "agent", "message": spoken_reply,
            "action": action, "risk_level": "medium", "reasoning": "",
            "next_step": "", "call_record": call_result,
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }
        self.turns.append(agent_turn)

        self._pending_reply = {
            "type": "agent_speaking", "turn": self.current_turn + 1,
            "text": spoken_reply, "action": action, "risk_level": "medium",
            "reasoning": "", "call_record": call_result,
        }

        return {
            "type": "resident_responded",
            "turn": self.current_turn,
            "text": transcribed_text,
            "response_type": response_type,
            "source": "transcribed",
            "call_active": self.is_active,
        }

    def end_early(self) -> dict[str, Any]:
        """User ended the call manually."""
        self._end_call("ended_by_user")
        return {"type": "call_complete", "conversation": self.to_dict()}

    # ------------------------------------------------------------------
    # Internal helpers
    # ------------------------------------------------------------------

    def _classify_and_reply(self, resident_text: str) -> dict[str, str]:
        """Single LLM call: classify the resident's response AND generate the
        agent's next spoken reply.  Returns {"response_type": ..., "reply": ...}."""
        conversation_so_far = ""
        for t in self.turns:
            who = "Agent" if t["speaker"] == "agent" else "Resident"
            conversation_so_far += f"{who}: {t['message']}\n"
        conversation_so_far += f"Resident: {resident_text}\n"

        resident = self._working_profile
        first_name = resident.get("name", "there").split()[0]
        balance = resident.get("balance_due", 0)
        days_late = resident.get("days_late", 0)

        try:
            content = self.agent._call_with_retry(
                messages=[
                    {"role": "system", "content": (
                        "You are a phone call assistant. Do TWO things:\n"
                        "1. Classify the resident's LAST message into one of: paid, asked_for_help, ignored\n"
                        "2. Write your spoken reply (2-3 sentences, warm and natural)\n\n"
                        "Return ONLY valid JSON:\n"
                        '{"category":"paid|asked_for_help|ignored","reply":"your spoken words here"}\n'
                    )},
                    {"role": "user", "content": (
                        f"You are {self.agent_name}, property management assistant. "
                        f"Talking to {first_name} about ${balance} rent ({days_late} days late).\n\n"
                        f"Conversation:\n{conversation_so_far}\n"
                        f"Classify the resident's last message and write your next reply."
                    )},
                ],
                temperature=0.6,
                fast=True,
            )
            data = json.loads(content)
            cat = data.get("category", "ignored")
            if cat not in ("paid", "ignored", "asked_for_help"):
                cat = "ignored"
            reply = data.get("reply", "").strip()
            if len(reply) < 5:
                reply = self._fast_reply(resident_text)
            return {"response_type": cat, "reply": reply}
        except Exception as exc:
            logger.warning("classify_and_reply failed: %s", exc)
            return {"response_type": "ignored", "reply": self._fast_reply(resident_text)}

    def _fast_reply(self, resident_text: str) -> str:
        """Generate a quick spoken reply without classification overhead."""
        conversation_so_far = ""
        for t in self.turns:
            who = "Agent" if t["speaker"] == "agent" else "Resident"
            conversation_so_far += f"{who}: {t['message']}\n"
        if resident_text:
            conversation_so_far += f"Resident: {resident_text}\n"

        resident = self._working_profile
        first_name = resident.get("name", "there").split()[0]
        balance = resident.get("balance_due", 0)

        try:
            content = self.agent._call_with_retry(
                messages=[
                    {"role": "system", "content": "You generate natural phone dialogue. Return ONLY the spoken words."},
                    {"role": "user", "content": (
                        f"You are {self.agent_name}. Talking to {first_name} about ${balance} rent.\n\n"
                        f"Conversation:\n{conversation_so_far}\n"
                        f"Write your next 2-3 sentence spoken reply. Natural, warm, human."
                    )},
                ],
                temperature=0.7,
                json_mode=False,
                fast=True,
            ).strip().strip('"').strip("'")
            return content if len(content) > 5 else f"I understand, {first_name}. Let's work together to get this resolved."
        except Exception:
            return f"I understand, {first_name}. Let's work together to get this resolved."

    def _classify_response(self, text: str) -> str:
        """Use LLM to map transcribed resident speech to a response category."""
        try:
            content = self.agent._call_with_retry(
                messages=[
                    {
                        "role": "system",
                        "content": (
                            "Classify the resident's spoken response into exactly one category.\n"
                            'Return JSON: {"response": "paid|ignored|asked_for_help"}\n\n'
                            "Categories:\n"
                            '- "paid": Agreed to pay, confirmed payment, or said they will pay\n'
                            '- "asked_for_help": Requesting help, payment plan, expressing difficulty\n'
                            '- "ignored": Dismissive, wants to end call, non-committal, or unclear'
                        ),
                    },
                    {"role": "user", "content": f'Resident said: "{text}"'},
                ],
                fast=True,
            )
            data = json.loads(content)
            response = data.get("response", "ignored")
            if response not in ("paid", "ignored", "asked_for_help"):
                return "ignored"
            return response
        except Exception as exc:
            logger.warning("Response classification failed (%s), defaulting to ignored", exc)
            return "ignored"

    def _apply_outcome(self, response: str) -> None:
        if response == "paid":
            self._working_profile["balance_due"] = 0
            self._working_profile["days_late"] = 0
        elif response == "asked_for_help":
            self._working_profile["engagement_score"] = min(
                1.0, float(self._working_profile["engagement_score"]) + 0.08
            )
            self._working_profile["notes"] = (
                f"{self._working_profile.get('notes', '')} Resident requested assistance."
            ).strip()
        else:
            self._working_profile["engagement_score"] = max(
                0.05, float(self._working_profile["engagement_score"]) - 0.06
            )

    def _record_to_history(self, action: str, simulation: dict) -> None:
        self._prior_history.append(
            {
                "turn": self.current_turn,
                "decision": {"chosen_action": action},
                "simulation_feedback": simulation,
            }
        )

    def _end_call(self, final_response: str) -> None:
        self.status = "completed"
        self.outcome = final_response
        self.ended_at = datetime.now(timezone.utc).isoformat()

    def to_dict(self) -> dict[str, Any]:
        return {
            "conversation_id": self.conversation_id,
            "resident_id": self.resident["resident_id"],
            "resident_name": self.resident["name"],
            "voice_mode": self.voice_mode,
            "status": self.status,
            "outcome": self.outcome,
            "started_at": self.started_at,
            "ended_at": self.ended_at,
            "turns": list(self.turns),
            "total_turns": self.current_turn,
        }

    @property
    def is_active(self) -> bool:
        return self.status == "in_progress"
