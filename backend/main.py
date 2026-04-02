from __future__ import annotations

import asyncio
import base64
import io
import json
import logging
import os
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from fastapi import FastAPI, File, HTTPException, Query, UploadFile, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from openai import OpenAI
from pydantic import BaseModel

from agent import RevenueGuardAgent
from call_simulator import simulate_phone_call
from campaign_engine import CampaignEngine
from memory import InMemoryStore
from simulator import simulate_resident_response
from voice_engine import VoiceCallSession

logger = logging.getLogger(__name__)

_tts_client: OpenAI | None = None

def _get_tts_client() -> OpenAI:
    global _tts_client
    if _tts_client is None:
        api_key = os.getenv("LITELLM_API_KEY") or os.getenv("OPENAI_API_KEY") or "sk-placeholder"
        gateway = os.getenv(
            "LITELLM_BASE_URL",
            "http://hackathon-litellm-alb-1254020773.us-east-1.elb.amazonaws.com/v1",
        )
        _tts_client = OpenAI(api_key=api_key, base_url=gateway)
    return _tts_client

def _generate_tts_b64(text: str) -> str | None:
    """Generate TTS audio and return as base64-encoded MP3. Returns None on failure."""
    try:
        client = _get_tts_client()
        response = client.audio.speech.create(
            model=AGENT_CONFIG.get("voice_model", "tts-1"),
            voice=AGENT_CONFIG.get("voice_name", "nova"),
            input=text,
            response_format="mp3",
            speed=AGENT_CONFIG.get("voice_speed", 1.0),
        )
        return base64.b64encode(response.content).decode("ascii")
    except Exception as exc:
        logger.warning("Inline TTS generation failed: %s", exc)
        return None


# Active WebSocket subscribers for real-time event feed
_event_subscribers: set[WebSocket] = set()

ROOT = Path(__file__).resolve().parent
FRONTEND_DIR = ROOT.parent / "frontend"
DATA_FILE = ROOT / "data.json"


class RunResult(BaseModel):
    resident_id: str
    resident_name: str
    run_trace: list[dict[str, Any]]
    latest_assessment: dict[str, Any]


class AutoScanResult(BaseModel):
    total_residents: int
    delinquent_count: int
    actions_taken: int
    calls_made: int
    results: list[dict[str, Any]]


def load_residents() -> list[dict[str, Any]]:
    with DATA_FILE.open("r", encoding="utf-8") as f:
        return json.load(f)


def baseline_risk(resident: dict[str, Any]) -> str:
    score = (
        resident["days_late"] * 0.04
        + resident["missed_payments_last_6m"] * 0.22
        + (1.0 - resident["payment_history_score"]) * 0.7
        + (1.0 - resident["engagement_score"]) * 0.35
    )
    if score >= 1.15:
        return "high"
    if score >= 0.68:
        return "medium"
    return "low"


app = FastAPI(title="RevenueGuard AI API", version="2.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

agent = RevenueGuardAgent()
store = InMemoryStore()
residents = load_residents()
resident_index = {r["resident_id"]: r for r in residents}
call_log: list[dict[str, Any]] = []
campaign: CampaignEngine | None = None  # initialized after _broadcast_event is defined

# ---------------------------------------------------------------------------
# Agent Configuration (runtime-editable)
# ---------------------------------------------------------------------------

AGENT_CONFIG: dict[str, Any] = {
    "min_days_late": 1,
    "auto_scan_iterations": 2,
    "max_call_turns": 10,
    "voice_model": "tts-1",
    "voice_name": "nova",
    "voice_speed": 1.0,
    "llm_model": "gpt-5.4",
    "agent_name": "Sarah",
    "agent_persona": "friendly, professional property management assistant",
    "call_mode": "interactive",
    "silence_disconnect_count": 3,
    "risk_thresholds": {"high": 20, "medium": 8},
}


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/api/config")
def get_config() -> dict[str, Any]:
    return dict(AGENT_CONFIG)


@app.put("/api/config")
def update_config(body: dict[str, Any]) -> dict[str, Any]:
    allowed = set(AGENT_CONFIG.keys())
    updated = []
    for key, value in body.items():
        if key in allowed:
            AGENT_CONFIG[key] = value
            updated.append(key)
    logger.info("Config updated: %s", updated)
    return {"updated": updated, "config": dict(AGENT_CONFIG)}


@app.post("/api/transcribe")
async def transcribe_audio(file: UploadFile = File(...)) -> dict[str, str]:
    """Accept audio from the browser and return Whisper transcription."""
    import io
    import os

    from openai import OpenAI

    api_key = os.getenv("LITELLM_API_KEY") or os.getenv("OPENAI_API_KEY") or "sk-placeholder"
    gateway = os.getenv(
        "LITELLM_BASE_URL",
        "http://hackathon-litellm-alb-1254020773.us-east-1.elb.amazonaws.com/v1",
    )

    raw = await file.read()
    if len(raw) < 500:
        return {"text": "", "noise": True}

    buf = io.BytesIO(raw)
    buf.name = file.filename or "audio.webm"

    client = OpenAI(api_key=api_key, base_url=gateway)
    try:
        result = client.audio.transcriptions.create(
            model="whisper-1",
            file=buf,
            response_format="json",
            language="en",
            prompt="This is a phone call about rent payment.",
        )
        text = result.text if hasattr(result, "text") else result.get("text", "")
        text = text.strip()
        noise_phrases = {
            "", "you", "you.", "the end", "the end.", "thanks for watching",
            "thanks for watching.", "thank you.", "thank you", "bye", "bye.",
            "hmm", "um", "uh", "...", "thank you for watching.",
            "thanks for listening.", "subscribe", "like and subscribe",
        }
        if text.lower() in noise_phrases:
            return {"text": "", "noise": True}
        return {"text": text}
    except Exception as exc:
        logger.warning("Whisper transcription failed: %s", exc)
        return {"text": "", "error": str(exc)}


@app.post("/api/tts")
async def text_to_speech(request: dict) -> Any:
    """Convert text to natural speech using OpenAI TTS."""
    text = request.get("text", "").strip()
    if not text:
        raise HTTPException(status_code=400, detail="No text provided")

    client = _get_tts_client()
    try:
        response = await asyncio.to_thread(
            lambda: client.audio.speech.create(
                model=AGENT_CONFIG.get("voice_model", "tts-1"),
                voice=AGENT_CONFIG.get("voice_name", "nova"),
                input=text,
                response_format="mp3",
                speed=AGENT_CONFIG.get("voice_speed", 1.0),
            )
        )
        audio_bytes = response.content
        return StreamingResponse(
            io.BytesIO(audio_bytes),
            media_type="audio/mpeg",
            headers={"Content-Length": str(len(audio_bytes))},
        )
    except Exception as exc:
        logger.warning("TTS generation failed: %s", exc)
        raise HTTPException(status_code=500, detail=f"TTS failed: {exc}")


@app.get("/metrics")
def metrics() -> dict[str, Any]:
    TOTAL_PROPERTY_RESIDENTS = len(residents) + 20
    delinquent_before = sum(1 for r in residents if r.get("balance_due", 0) > 0)
    delinq_pct_before = round(delinquent_before / TOTAL_PROPERTY_RESIDENTS * 100)

    all_turns: list[dict[str, Any]] = []
    for r in residents:
        all_turns.extend(store.get_history(r["resident_id"]))
    all_convos = store.get_all_conversations()

    paid_count = 0
    help_count = 0
    total_actions = len(all_turns)
    paid_resident_ids: set[str] = set()

    for r in residents:
        rid = r["resident_id"]
        for turn in store.get_history(rid):
            fb = turn.get("feedback", {})
            resp = fb.get("response", "")
            if resp == "paid":
                paid_count += 1
                paid_resident_ids.add(rid)
            elif resp == "asked_for_help":
                help_count += 1

    for conv in all_convos:
        outcome = conv.get("outcome", "")
        if outcome == "paid":
            paid_count += 1
            paid_resident_ids.add(conv.get("resident_id", ""))
        elif outcome == "asked_for_help":
            help_count += 1

    recovered_residents = len(paid_resident_ids)
    delinquent_after = max(0, delinquent_before - recovered_residents)
    delinq_pct_after = round(delinquent_after / TOTAL_PROPERTY_RESIDENTS * 100)

    recovery_before = 60
    if total_actions or all_convos:
        resolved = paid_count + help_count
        recovery_after = min(
            95,
            recovery_before + round((resolved / max(1, delinquent_before)) * 35),
        )
    else:
        recovery_after = recovery_before

    effort_before = 4.0
    effort_saved = min(3.0, total_actions * 0.3 + len(all_convos) * 0.5)
    effort_after = round(max(0.5, effort_before - effort_saved), 1)

    dollars_recovered = sum(
        r.get("balance_due", 0) for r in residents
        if r["resident_id"] in paid_resident_ids
    )

    return {
        "delinquency_before": f"{delinq_pct_before}%",
        "delinquency_after": f"{delinq_pct_after}%",
        "manual_effort_before": f"{effort_before}h",
        "manual_effort_after": f"{effort_after}h",
        "recovery_rate_before": f"{recovery_before}%",
        "recovery_rate_after": f"{recovery_after}%",
        "total_agent_actions": total_actions,
        "total_conversations": len(all_convos),
        "residents_paid": paid_count,
        "residents_helped": help_count,
        "dollars_recovered": dollars_recovered,
    }


@app.get("/residents")
def list_residents() -> list[dict[str, Any]]:
    output: list[dict[str, Any]] = []
    for resident in residents:
        latest = store.get_latest(resident["resident_id"])
        output.append(
            {
                "resident_id": resident["resident_id"],
                "name": resident["name"],
                "unit": resident["unit"],
                "phone": resident.get("phone", ""),
                "balance_due": resident["balance_due"],
                "days_late": resident["days_late"],
                "preferred_channel": resident.get("preferred_channel", "phone"),
                "risk_level": (
                    latest["decision"]["risk_level"]
                    if latest and latest.get("decision")
                    else baseline_risk(resident)
                ),
            }
        )
    return output


@app.get("/call-log")
def get_call_log() -> list[dict[str, Any]]:
    return list(reversed(call_log[-50:]))


def _run_agent_loop(
    resident: dict[str, Any], iterations: int
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Shared agent loop logic. Returns (run_trace, calls_made)."""
    resident_id = resident["resident_id"]
    history = store.get_history(resident_id)
    run_trace: list[dict[str, Any]] = []
    calls: list[dict[str, Any]] = []
    working_profile = dict(resident)

    for i in range(iterations):
        turn_number = len(history) + i + 1
        decision = agent.decide(
            resident=working_profile,
            prior_history=history + run_trace,
            turn_index=turn_number,
        )

        call_result = simulate_phone_call(
            resident=working_profile,
            action=decision.chosen_action,
            message=decision.message,
        )
        calls.append(call_result)
        call_log.append(call_result)
        _broadcast_event({
            "event": "call_placed",
            "call": call_result,
            "decision": decision.model_dump(),
        })

        simulation = simulate_resident_response(
            resident=working_profile,
            chosen_action=decision.chosen_action,
            turn_index=turn_number,
        )

        if simulation["response"] == "paid":
            working_profile["balance_due"] = 0
            working_profile["days_late"] = 0
        elif simulation["response"] == "asked_for_help":
            working_profile["engagement_score"] = min(
                1.0, float(working_profile["engagement_score"]) + 0.08
            )
            working_profile["notes"] = (
                f"{working_profile.get('notes', '')} Resident requested assistance."
            ).strip()
        else:
            working_profile["engagement_score"] = max(
                0.05, float(working_profile["engagement_score"]) - 0.06
            )

        event = {
            "turn": turn_number,
            "decision": decision.model_dump(),
            "call": call_result,
            "simulation_feedback": simulation,
        }
        run_trace.append(event)
        store.record_turn(
            resident_id=resident_id,
            decision=decision.model_dump(),
            simulation_feedback=simulation,
        )

        if simulation["response"] == "paid":
            break

    return run_trace, calls


@app.post("/run-agent/{resident_id}", response_model=RunResult)
def run_agent_for_resident(
    resident_id: str, iterations: int = Query(default=2, ge=1, le=4)
) -> RunResult:
    resident = resident_index.get(resident_id)
    if not resident:
        raise HTTPException(status_code=404, detail="Resident not found")

    run_trace, _ = _run_agent_loop(resident, iterations)
    latest = run_trace[-1]["decision"] if run_trace else {}

    return RunResult(
        resident_id=resident_id,
        resident_name=resident["name"],
        run_trace=run_trace,
        latest_assessment=latest,
    )


@app.get("/conversations/{resident_id}")
def get_conversations(resident_id: str) -> list[dict[str, Any]]:
    if resident_id not in resident_index:
        raise HTTPException(status_code=404, detail="Resident not found")
    return store.get_conversations(resident_id)


@app.get("/conversations")
def get_all_conversations() -> list[dict[str, Any]]:
    return store.get_all_conversations()


@app.websocket("/ws/voice-call/{resident_id}")
async def voice_call_ws(websocket: WebSocket, resident_id: str):
    """Real-time voice call via WebSocket.

    Protocol:
      Client sends: {"type":"start","voice_mode":"script"|"interactive"}
      Server sends: agent_speaking / resident_responded / awaiting_response / call_complete
      Client sends (interactive): {"type":"resident_response","text":"..."}
      Client sends: {"type":"end_call"}
    """
    await websocket.accept()

    resident = resident_index.get(resident_id)
    if not resident:
        await websocket.send_json({"type": "error", "message": "Resident not found"})
        await websocket.close()
        return

    try:
        init = await asyncio.wait_for(websocket.receive_json(), timeout=30)
    except (asyncio.TimeoutError, WebSocketDisconnect):
        await websocket.close()
        return

    voice_mode = init.get("voice_mode", "script")
    if voice_mode not in ("script", "interactive"):
        voice_mode = "script"

    session = VoiceCallSession(
        resident=resident,
        agent=agent,
        voice_mode=AGENT_CONFIG.get("call_mode", "interactive") if voice_mode == "interactive" else voice_mode,
        max_turns=AGENT_CONFIG.get("max_call_turns", 10),
        agent_name=AGENT_CONFIG.get("agent_name", "Sarah"),
    )

    await websocket.send_json({
        "type": "call_started",
        "conversation_id": session.conversation_id,
        "resident_name": resident["name"],
        "voice_mode": voice_mode,
    })
    _broadcast_event({
        "event": "voice_call_started",
        "conversation_id": session.conversation_id,
        "resident_id": resident_id,
        "resident_name": resident["name"],
        "voice_mode": voice_mode,
    })

    try:
        while session.is_active:
            agent_msg = await asyncio.to_thread(session.get_next_agent_message)
            spoken_text = agent_msg.get("text", "")
            if spoken_text:
                audio_b64 = await asyncio.to_thread(_generate_tts_b64, spoken_text)
                if audio_b64:
                    agent_msg["audio_b64"] = audio_b64
            await websocket.send_json(agent_msg)

            if voice_mode == "interactive":
                await websocket.send_json({"type": "awaiting_response", "turn": session.current_turn})
                try:
                    msg = await asyncio.wait_for(websocket.receive_json(), timeout=90)
                except asyncio.TimeoutError:
                    session.end_early()
                    break

                if msg.get("type") == "end_call":
                    session.end_early()
                    break

                transcribed = msg.get("text", "")
                if not transcribed.strip():
                    transcribed = "(no response)"
                await asyncio.to_thread(session.process_interactive_response, transcribed)
            else:
                await asyncio.sleep(1.5)
                await asyncio.to_thread(session.process_simulated_response)

            if not session.is_active:
                break

        conversation = session.to_dict()
        store.record_conversation(resident_id, conversation)
        await websocket.send_json({"type": "call_complete", "conversation": conversation})
        _broadcast_event({
            "event": "voice_call_complete",
            "conversation_id": session.conversation_id,
            "resident_name": resident["name"],
            "outcome": conversation.get("outcome", "unknown"),
            "total_turns": conversation.get("total_turns", 0),
        })

    except WebSocketDisconnect:
        if session.is_active:
            session.end_early()
        store.record_conversation(resident_id, session.to_dict())
    except Exception as exc:
        logger.exception("Voice call error for %s: %s", resident_id, exc)
        try:
            await websocket.send_json({"type": "error", "message": str(exc)})
        except Exception:
            pass
        if session.is_active:
            session.end_early()
        store.record_conversation(resident_id, session.to_dict())


_event_queue: asyncio.Queue | None = None
_main_loop: asyncio.AbstractEventLoop | None = None


async def _event_broadcaster():
    """Background task that reads from the queue and pushes to all WS subscribers."""
    global _event_queue
    _event_queue = asyncio.Queue()
    while True:
        event = await _event_queue.get()
        dead: set[WebSocket] = set()
        for ws in list(_event_subscribers):
            try:
                await ws.send_json(event)
            except Exception:
                dead.add(ws)
        _event_subscribers.difference_update(dead)


@app.on_event("startup")
async def _start_broadcaster():
    global _main_loop
    _main_loop = asyncio.get_running_loop()
    asyncio.create_task(_event_broadcaster())


def _broadcast_event(event: dict[str, Any]) -> None:
    """Push event to all subscribed WebSocket clients (thread-safe).

    Sync endpoints run in a threadpool, so we use call_soon_threadsafe
    on the captured main event loop.
    """
    if _event_queue is None or _main_loop is None:
        return
    _main_loop.call_soon_threadsafe(_event_queue.put_nowait, event)


@app.websocket("/ws/events")
async def event_feed_ws(websocket: WebSocket):
    """Real-time event feed — pushes call_placed, scan_complete, etc. to subscribers.

    Also responds to {"type":"ping"} with {"type":"pong"} for connection health checks.
    """
    await websocket.accept()
    _event_subscribers.add(websocket)
    logger.info("Event feed subscriber connected (%d total)", len(_event_subscribers))
    try:
        while True:
            data = await websocket.receive_json()
            if data.get("type") == "ping":
                await websocket.send_json({"type": "pong", "ts": datetime.now(timezone.utc).isoformat()})
    except WebSocketDisconnect:
        pass
    finally:
        _event_subscribers.discard(websocket)
        logger.info("Event feed subscriber disconnected (%d remaining)", len(_event_subscribers))


# ---------------------------------------------------------------------------
# Campaign Engine (initialized lazily after broadcast infrastructure)
# ---------------------------------------------------------------------------

def _init_campaign():
    global campaign
    campaign = CampaignEngine(
        agent=agent, store=store,
        broadcast_fn=_broadcast_event,
        config_fn=lambda: dict(AGENT_CONFIG),
    )

_init_campaign()


@app.post("/api/campaign/start")
async def campaign_start() -> dict[str, Any]:
    """Start an autonomous collection campaign across all delinquent residents."""
    min_days = AGENT_CONFIG.get("min_days_late", 1)
    targets = [r for r in residents if r["days_late"] >= min_days and r["balance_due"] > 0]
    if not targets:
        return {"error": "No delinquent residents found"}
    logger.info("Starting campaign with %d targets", len(targets))
    result = await asyncio.to_thread(campaign.start_campaign, targets)
    logger.info("Campaign started: %s", result.get("campaign_id"))
    return result


@app.post("/api/campaign/pause")
async def campaign_pause() -> dict[str, Any]:
    return await asyncio.to_thread(campaign.pause_campaign)


@app.post("/api/campaign/resume")
async def campaign_resume() -> dict[str, Any]:
    return await asyncio.to_thread(campaign.resume_campaign)


@app.post("/api/campaign/stop")
async def campaign_stop() -> dict[str, Any]:
    return await asyncio.to_thread(campaign.stop_campaign)


@app.get("/api/campaign/status")
async def campaign_status() -> dict[str, Any]:
    return await asyncio.to_thread(campaign.get_status)


@app.get("/api/campaign/memory")
async def campaign_memory() -> dict[str, Any]:
    return campaign.get_all_memory()


@app.get("/api/campaign/memory/{resident_id}")
async def campaign_resident_memory(resident_id: str) -> dict[str, Any]:
    return campaign.get_memory(resident_id)


@app.post("/auto-scan", response_model=AutoScanResult)
def auto_scan(
    min_days_late: int | None = Query(default=None, ge=0),
    iterations: int | None = Query(default=None, ge=1, le=4),
) -> AutoScanResult:
    """Autonomous scan: detect ALL late payments, prioritize by risk, run agent, and call."""
    if min_days_late is None:
        min_days_late = AGENT_CONFIG.get("min_days_late", 1)
    if iterations is None:
        iterations = AGENT_CONFIG.get("auto_scan_iterations", 2)
    delinquent = [r for r in residents if r["days_late"] >= min_days_late and r["balance_due"] > 0]
    delinquent.sort(key=lambda r: (-r["days_late"], -r["missed_payments_last_6m"]))

    logger.info("Auto-scan: %d delinquent residents detected (min_days_late=%d)", len(delinquent), min_days_late)

    results: list[dict[str, Any]] = []
    total_calls = 0

    for resident in delinquent:
        run_trace, calls = _run_agent_loop(resident, iterations)
        total_calls += len(calls)
        latest = run_trace[-1] if run_trace else {}

        results.append({
            "resident_id": resident["resident_id"],
            "name": resident["name"],
            "phone": resident.get("phone", ""),
            "unit": resident["unit"],
            "days_late": resident["days_late"],
            "balance_due": resident["balance_due"],
            "risk_level": latest.get("decision", {}).get("risk_level", "unknown"),
            "chosen_action": latest.get("decision", {}).get("chosen_action", ""),
            "reasoning": latest.get("decision", {}).get("reasoning", ""),
            "message": latest.get("decision", {}).get("message", ""),
            "calls": calls,
            "simulation_outcome": latest.get("simulation_feedback", {}).get("response", ""),
            "turns": len(run_trace),
        })

    scan_result = AutoScanResult(
        total_residents=len(residents),
        delinquent_count=len(delinquent),
        actions_taken=len(results),
        calls_made=total_calls,
        results=results,
    )
    _broadcast_event({
        "event": "scan_complete",
        "total_residents": scan_result.total_residents,
        "delinquent_count": scan_result.delinquent_count,
        "calls_made": scan_result.calls_made,
    })
    return scan_result


# ---------------------------------------------------------------------------
# Serve frontend
# ---------------------------------------------------------------------------

@app.get("/")
def serve_index():
    return FileResponse(FRONTEND_DIR / "index.html")


app.mount("/frontend", StaticFiles(directory=str(FRONTEND_DIR)), name="frontend")
