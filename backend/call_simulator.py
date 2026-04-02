from __future__ import annotations

import random
import time
import logging
from datetime import datetime, timezone
from typing import Any

logger = logging.getLogger(__name__)


def simulate_phone_call(
    resident: dict[str, Any],
    action: str,
    message: str,
) -> dict[str, Any]:
    """Simulate placing a phone call / SMS / email to a resident."""
    channel = resident.get("preferred_channel", "phone")
    phone = resident.get("phone", "unknown")
    email = resident.get("email", "unknown")
    name = resident.get("name", "Resident")

    contact = phone if channel in ("phone", "sms") else email
    call_id = f"CALL-{random.randint(100000, 999999)}"
    started = datetime.now(timezone.utc)

    if channel == "phone":
        duration = random.randint(8, 45)
        connected = random.random() < 0.55
        status = "connected" if connected else "voicemail"
    elif channel == "sms":
        duration = 0
        connected = True
        status = "delivered"
    else:
        duration = 0
        connected = True
        status = "sent"

    logger.info(
        "CALL %s → %s (%s) via %s | status=%s | action=%s",
        call_id, name, contact, channel, status, action,
    )

    return {
        "call_id": call_id,
        "channel": channel,
        "contact": contact,
        "resident_name": name,
        "action": action,
        "message_preview": message[:120] + ("..." if len(message) > 120 else ""),
        "status": status,
        "connected": connected,
        "duration_seconds": duration,
        "timestamp": started.isoformat(),
    }
