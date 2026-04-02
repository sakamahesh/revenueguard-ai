"""Campaign Engine — Autonomous multi-resident outreach orchestrator.

Manages a queue of delinquent residents, prioritizes by risk, runs AI voice
calls (simulated in script mode), tracks outcomes, persists state, schedules
follow-ups, and supports multi-channel outreach (voice, SMS, email).
"""

from __future__ import annotations

import json
import logging
import random
import threading
import time
from datetime import datetime, timezone, timedelta
from enum import Enum
from pathlib import Path
from typing import Any, Callable

logger = logging.getLogger(__name__)

PERSIST_FILE = Path(__file__).resolve().parent / "campaign_state.json"


class ResidentStatus(str, Enum):
    QUEUED = "queued"
    RINGING = "ringing"
    IN_CALL = "in_call"
    COMPLETED = "completed"
    NO_ANSWER = "no_answer"
    CALLBACK = "callback"
    SKIPPED = "skipped"


class CampaignStatus(str, Enum):
    IDLE = "idle"
    RUNNING = "running"
    PAUSED = "paused"
    COMPLETED = "completed"


class CampaignEngine:
    """Orchestrates autonomous outreach campaigns across multiple residents."""

    def __init__(self, agent, store, broadcast_fn: Callable, config_fn: Callable):
        self._agent = agent
        self._store = store
        self._broadcast = broadcast_fn
        self._get_config = config_fn
        self._lock = threading.RLock()

        self.campaign_id: str | None = None
        self.status = CampaignStatus.IDLE
        self.queue: list[dict[str, Any]] = []
        self.results: list[dict[str, Any]] = []
        self.current_resident: dict[str, Any] | None = None
        self.started_at: str | None = None
        self.ended_at: str | None = None
        self.stats = {
            "total": 0, "completed": 0, "paid": 0, "payment_plan": 0,
            "no_answer": 0, "refused": 0, "callback": 0, "in_progress": 0,
            "dollars_recovered": 0, "total_delinquent": 0,
        }
        self._worker: threading.Thread | None = None
        self._stop_flag = False
        self._pause_flag = False
        self._call_callback: Callable | None = None

        self._follow_ups: list[dict[str, Any]] = []
        self._resident_memory: dict[str, dict[str, Any]] = {}

        self._load_state()

    def _prioritize_queue(self, residents: list[dict]) -> list[dict]:
        """Smart priority: highest risk first, skip already contacted recently."""
        scored = []
        for r in residents:
            if r.get("balance_due", 0) <= 0:
                continue

            mem = self._resident_memory.get(r["resident_id"], {})
            attempts = mem.get("attempts", 0)
            last_outcome = mem.get("last_outcome", "")
            last_contact = mem.get("last_contact", "")

            if last_outcome == "paid":
                continue
            if attempts >= 4 and last_outcome != "callback":
                continue

            days_late = r.get("days_late", 0)
            missed = r.get("missed_payments_last_6m", 0)
            engagement = r.get("engagement_score", 0.5)
            history = r.get("payment_history_score", 0.5)

            priority = (
                days_late * 3.0
                + missed * 15.0
                + (1.0 - engagement) * 20.0
                + (1.0 - history) * 25.0
                + r.get("balance_due", 0) / 100.0
            )

            if last_outcome == "callback":
                priority += 50
            if attempts > 0:
                priority -= attempts * 5

            channel = self._pick_channel(r)

            scored.append({
                **r,
                "_priority": priority,
                "_channel": channel,
                "_attempts": attempts,
                "_last_outcome": last_outcome,
                "status": "queued",
            })

        scored.sort(key=lambda x: -x["_priority"])
        return scored

    def _pick_channel(self, resident: dict) -> str:
        """Multi-channel logic: voice for high-risk, SMS for medium, email for low."""
        days_late = resident.get("days_late", 0)
        engagement = resident.get("engagement_score", 0.5)
        preferred = resident.get("preferred_channel", "phone")

        mem = self._resident_memory.get(resident["resident_id"], {})
        last_channel = mem.get("last_channel", "")
        attempts = mem.get("attempts", 0)

        if days_late >= 15 or engagement < 0.35:
            return "phone"
        if days_late >= 8:
            if last_channel == "sms" and attempts > 0:
                return "phone"
            return preferred if preferred in ("phone", "sms") else "sms"
        if attempts == 0:
            return "sms" if preferred in ("sms", "email") else preferred
        if last_channel == "sms":
            return "email"
        if last_channel == "email":
            return "phone"
        return preferred

    def start_campaign(self, residents: list[dict], call_callback: Callable | None = None) -> dict:
        """Launch an autonomous collection campaign."""
        with self._lock:
            if self.status == CampaignStatus.RUNNING:
                return {"error": "Campaign already running"}

            self.campaign_id = f"CAMP-{random.randint(100000, 999999)}"
            self.queue = self._prioritize_queue(residents)
            self.results = []
            self.current_resident = None
            self.started_at = datetime.now(timezone.utc).isoformat()
            self.ended_at = None
            self.status = CampaignStatus.RUNNING
            self._stop_flag = False
            self._pause_flag = False
            self._call_callback = call_callback

            self.stats = {
                "total": len(self.queue), "completed": 0, "paid": 0,
                "payment_plan": 0, "no_answer": 0, "refused": 0,
                "callback": 0, "in_progress": 0, "dollars_recovered": 0,
                "total_delinquent": sum(r.get("balance_due", 0) for r in self.queue),
            }

            self._worker = threading.Thread(target=self._run_loop, daemon=True)
            self._worker.start()

            self._broadcast({
                "event": "campaign_started",
                "campaign_id": self.campaign_id,
                "total_residents": len(self.queue),
                "total_delinquent": self.stats["total_delinquent"],
            })

            return self.get_status()

    def pause_campaign(self) -> dict:
        with self._lock:
            if self.status != CampaignStatus.RUNNING:
                return {"error": "Campaign not running"}
            self._pause_flag = True
            self.status = CampaignStatus.PAUSED
            self._broadcast({"event": "campaign_paused", "campaign_id": self.campaign_id})
            return self.get_status()

    def resume_campaign(self) -> dict:
        with self._lock:
            if self.status != CampaignStatus.PAUSED:
                return {"error": "Campaign not paused"}
            self._pause_flag = False
            self.status = CampaignStatus.RUNNING
            self._broadcast({"event": "campaign_resumed", "campaign_id": self.campaign_id})
            return self.get_status()

    def stop_campaign(self) -> dict:
        with self._lock:
            self._stop_flag = True
            self._pause_flag = False
            if self.status in (CampaignStatus.RUNNING, CampaignStatus.PAUSED):
                self.status = CampaignStatus.COMPLETED
                self.ended_at = datetime.now(timezone.utc).isoformat()
                self._broadcast({
                    "event": "campaign_stopped",
                    "campaign_id": self.campaign_id,
                    "stats": dict(self.stats),
                })
            self._save_state()
            return self.get_status()

    def get_status(self) -> dict:
        with self._lock:
            remaining = [r for r in self.queue if r.get("status") == "queued"]
            return {
                "campaign_id": self.campaign_id,
                "status": self.status.value,
                "started_at": self.started_at,
                "ended_at": self.ended_at,
                "stats": dict(self.stats),
                "current_resident": {
                    "resident_id": self.current_resident["resident_id"],
                    "name": self.current_resident["name"],
                    "balance_due": self.current_resident["balance_due"],
                    "channel": self.current_resident.get("_channel", "phone"),
                    "status": self.current_resident.get("status", "unknown"),
                } if self.current_resident else None,
                "queue_remaining": len(remaining),
                "results": self.results[-20:],
                "follow_ups": self._follow_ups[-10:],
            }

    def get_memory(self, resident_id: str) -> dict:
        return self._resident_memory.get(resident_id, {})

    def get_all_memory(self) -> dict:
        return dict(self._resident_memory)

    def _run_loop(self):
        """Main campaign worker — processes queue sequentially."""
        try:
            for i, entry in enumerate(self.queue):
                if self._stop_flag:
                    break

                while self._pause_flag and not self._stop_flag:
                    time.sleep(0.5)
                if self._stop_flag:
                    break

                with self._lock:
                    entry["status"] = "ringing"
                    self.current_resident = entry
                    self.stats["in_progress"] = 1

                self._broadcast({
                    "event": "campaign_calling",
                    "campaign_id": self.campaign_id,
                    "resident_id": entry["resident_id"],
                    "resident_name": entry["name"],
                    "balance_due": entry["balance_due"],
                    "channel": entry.get("_channel", "phone"),
                    "position": i + 1,
                    "total": len(self.queue),
                })

                result = self._process_resident(entry)

                with self._lock:
                    entry["status"] = "completed"
                    self.current_resident = None
                    self.stats["in_progress"] = 0
                    self.stats["completed"] += 1
                    self.results.append(result)

                    outcome = result.get("outcome", "ignored")
                    if outcome == "paid":
                        self.stats["paid"] += 1
                        self.stats["dollars_recovered"] += entry.get("balance_due", 0)
                    elif outcome == "asked_for_help":
                        self.stats["payment_plan"] += 1
                    elif outcome == "no_answer":
                        self.stats["no_answer"] += 1
                    elif outcome == "callback":
                        self.stats["callback"] += 1
                    else:
                        self.stats["refused"] += 1

                self._update_memory(entry, result)

                self._broadcast({
                    "event": "campaign_call_complete",
                    "campaign_id": self.campaign_id,
                    "resident_id": entry["resident_id"],
                    "resident_name": entry["name"],
                    "outcome": result.get("outcome", "unknown"),
                    "channel": result.get("channel", "phone"),
                    "balance": entry.get("balance_due", 0),
                    "stats": dict(self.stats),
                    "position": i + 1,
                    "total": len(self.queue),
                })

                time.sleep(1.5)

            with self._lock:
                self.status = CampaignStatus.COMPLETED
                self.ended_at = datetime.now(timezone.utc).isoformat()

            self._save_state()

            self._broadcast({
                "event": "campaign_completed",
                "campaign_id": self.campaign_id,
                "stats": dict(self.stats),
                "duration_seconds": self._calc_duration(),
            })

        except Exception as exc:
            logger.exception("Campaign loop error: %s", exc)
            with self._lock:
                self.status = CampaignStatus.COMPLETED
                self.ended_at = datetime.now(timezone.utc).isoformat()

    def _process_resident(self, entry: dict) -> dict:
        """Run AI agent + simulated call for a single resident."""
        from call_simulator import simulate_phone_call
        from simulator import simulate_resident_response

        config = self._get_config()
        channel = entry.get("_channel", "phone")
        iterations = config.get("auto_scan_iterations", 2)
        resident = {k: v for k, v in entry.items() if not k.startswith("_")}
        working = dict(resident)

        mem = self._resident_memory.get(entry["resident_id"], {})
        prior_notes = mem.get("notes", [])

        history = self._store.get_history(entry["resident_id"])
        run_trace = []
        calls = []
        final_outcome = "ignored"

        if channel == "sms":
            decision = self._agent.decide(resident=working, prior_history=history, turn_index=1)
            sms_result = {
                "call_id": f"SMS-{random.randint(100000, 999999)}",
                "channel": "sms",
                "contact": working.get("phone", "unknown"),
                "resident_name": working.get("name", "Resident"),
                "action": decision.chosen_action,
                "message_preview": decision.message[:120],
                "status": "delivered",
                "connected": True,
                "duration_seconds": 0,
                "timestamp": datetime.now(timezone.utc).isoformat(),
            }
            calls.append(sms_result)

            sim = simulate_resident_response(resident=working, chosen_action=decision.chosen_action, turn_index=1)
            final_outcome = sim["response"]
            run_trace.append({
                "turn": 1, "decision": decision.model_dump(),
                "call": sms_result, "simulation_feedback": sim,
            })
            self._store.record_turn(entry["resident_id"], decision.model_dump(), sim)

        elif channel == "email":
            decision = self._agent.decide(resident=working, prior_history=history, turn_index=1)
            email_result = {
                "call_id": f"EMAIL-{random.randint(100000, 999999)}",
                "channel": "email",
                "contact": working.get("email", "unknown"),
                "resident_name": working.get("name", "Resident"),
                "action": decision.chosen_action,
                "message_preview": decision.message[:120],
                "status": "sent",
                "connected": True,
                "duration_seconds": 0,
                "timestamp": datetime.now(timezone.utc).isoformat(),
            }
            calls.append(email_result)

            sim = simulate_resident_response(resident=working, chosen_action=decision.chosen_action, turn_index=1)
            final_outcome = sim["response"]
            run_trace.append({
                "turn": 1, "decision": decision.model_dump(),
                "call": email_result, "simulation_feedback": sim,
            })
            self._store.record_turn(entry["resident_id"], decision.model_dump(), sim)

        else:
            connected = random.random() < 0.70
            if not connected:
                no_answer_result = {
                    "call_id": f"CALL-{random.randint(100000, 999999)}",
                    "channel": "phone",
                    "contact": working.get("phone", "unknown"),
                    "resident_name": working.get("name", "Resident"),
                    "action": "friendly_nudge",
                    "message_preview": "Call attempt — no answer",
                    "status": "no_answer",
                    "connected": False,
                    "duration_seconds": 0,
                    "timestamp": datetime.now(timezone.utc).isoformat(),
                }
                calls.append(no_answer_result)
                final_outcome = "no_answer"

                self._schedule_follow_up(entry, "no_answer", channel)
            else:
                for i in range(iterations):
                    turn = len(history) + i + 1
                    decision = self._agent.decide(
                        resident=working, prior_history=history + run_trace, turn_index=turn,
                    )
                    call_result = simulate_phone_call(
                        resident=working, action=decision.chosen_action, message=decision.message,
                    )
                    calls.append(call_result)

                    sim = simulate_resident_response(
                        resident=working, chosen_action=decision.chosen_action, turn_index=turn,
                    )

                    if sim["response"] == "paid":
                        working["balance_due"] = 0
                        working["days_late"] = 0
                    elif sim["response"] == "asked_for_help":
                        working["engagement_score"] = min(1.0, float(working["engagement_score"]) + 0.08)

                    run_trace.append({
                        "turn": turn, "decision": decision.model_dump(),
                        "call": call_result, "simulation_feedback": sim,
                    })
                    self._store.record_turn(entry["resident_id"], decision.model_dump(), sim)

                    final_outcome = sim["response"]
                    if sim["response"] == "paid":
                        break

                if final_outcome == "ignored":
                    self._schedule_follow_up(entry, "ignored", "phone")

        return {
            "resident_id": entry["resident_id"],
            "name": entry["name"],
            "unit": entry.get("unit", ""),
            "balance_due": entry.get("balance_due", 0),
            "days_late": entry.get("days_late", 0),
            "channel": channel,
            "outcome": final_outcome,
            "calls": len(calls),
            "turns": len(run_trace),
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }

    def _update_memory(self, entry: dict, result: dict):
        """Persist per-resident memory for cross-call learning."""
        rid = entry["resident_id"]
        if rid not in self._resident_memory:
            self._resident_memory[rid] = {
                "attempts": 0, "notes": [], "outcomes": [],
                "last_outcome": "", "last_channel": "", "last_contact": "",
            }
        mem = self._resident_memory[rid]
        mem["attempts"] += 1
        mem["last_outcome"] = result.get("outcome", "unknown")
        mem["last_channel"] = result.get("channel", "phone")
        mem["last_contact"] = datetime.now(timezone.utc).isoformat()
        mem["outcomes"].append(result.get("outcome", "unknown"))

        if result.get("outcome") == "paid":
            mem["notes"].append(f"Paid ${entry.get('balance_due', 0)} via {result.get('channel', 'phone')}")
        elif result.get("outcome") == "asked_for_help":
            mem["notes"].append("Requested payment plan — follow up in 2 days")
        elif result.get("outcome") == "no_answer":
            mem["notes"].append(f"No answer on {result.get('channel', 'phone')} — retry scheduled")
        elif result.get("outcome") == "ignored":
            mem["notes"].append(f"Non-committal on {result.get('channel', 'phone')} — escalate next time")

    def _schedule_follow_up(self, entry: dict, reason: str, channel: str):
        """Schedule a follow-up contact."""
        delay_map = {
            "no_answer": timedelta(hours=4),
            "ignored": timedelta(days=2),
            "asked_for_help": timedelta(days=2),
        }
        delay = delay_map.get(reason, timedelta(days=1))
        follow_up_at = datetime.now(timezone.utc) + delay

        next_channel = "phone" if channel in ("sms", "email") else "sms"

        self._follow_ups.append({
            "resident_id": entry["resident_id"],
            "name": entry["name"],
            "balance_due": entry.get("balance_due", 0),
            "reason": reason,
            "follow_up_at": follow_up_at.isoformat(),
            "channel": next_channel,
            "scheduled_at": datetime.now(timezone.utc).isoformat(),
        })

    def _calc_duration(self) -> int:
        if not self.started_at:
            return 0
        start = datetime.fromisoformat(self.started_at)
        end = datetime.fromisoformat(self.ended_at) if self.ended_at else datetime.now(timezone.utc)
        return int((end - start).total_seconds())

    def _save_state(self):
        """Persist campaign state and memory to disk."""
        try:
            state = {
                "campaign_id": self.campaign_id,
                "status": self.status.value,
                "started_at": self.started_at,
                "ended_at": self.ended_at,
                "stats": self.stats,
                "results": self.results,
                "follow_ups": self._follow_ups,
                "resident_memory": self._resident_memory,
                "saved_at": datetime.now(timezone.utc).isoformat(),
            }
            PERSIST_FILE.write_text(json.dumps(state, indent=2, default=str), encoding="utf-8")
            logger.info("Campaign state saved to %s", PERSIST_FILE)
        except Exception as exc:
            logger.warning("Failed to save campaign state: %s", exc)

    def _load_state(self):
        """Load persisted state on startup."""
        if not PERSIST_FILE.exists():
            return
        try:
            state = json.loads(PERSIST_FILE.read_text(encoding="utf-8"))
            self._resident_memory = state.get("resident_memory", {})
            self._follow_ups = state.get("follow_ups", [])
            logger.info("Loaded campaign state: %d residents in memory, %d follow-ups",
                        len(self._resident_memory), len(self._follow_ups))
        except Exception as exc:
            logger.warning("Failed to load campaign state: %s", exc)
