## Architecture Spec

**Name:** RevenueGuard AI
**Description:** Autonomous payment recovery agent that predicts delinquency risk, reasons about intent, selects intervention strategy, conducts AI-powered voice calls, and adapts after each resident response.
**Architecture:** Single ReAct-style Agent — direct OpenAI SDK via GenAI Gateway (no framework needed; decision loop is orchestrated in Python)
**Trigger:** API call `POST /run-agent/{resident_id}` from dashboard, or WebSocket `/ws/voice-call/{resident_id}` for voice calls

**Memory strategy:** External store — `InMemoryStore` persists decision history, simulation feedback, and full conversation transcripts per resident across turns; full event log available for re-evaluation at each turn.

**Negative constraints:**
- Never threaten or use aggressive language toward a resident.
- Never share resident financial data externally.
- Never bypass a payment_plan offer if a resident explicitly asks for help.
- Never send more than 4 outreach attempts without human escalation.
- Never assume non-payment is intentional; always consider financial stress first.
- Never auto-activate microphone without explicit user click.
- Never record or persist raw audio — only transcribed text.
- Never start a voice call without the user initiating it from the UI.

**Steps:**
1. Load resident profile + prior history → InMemoryStore
2. LLM call (GenAI Gateway) — infer intent, assess risk, select strategy → AgentDecision
3. Execute action (simulated outreach or AI voice call)
4. Receive resident response — simulated (script mode) or transcribed speech (interactive mode)
5. In interactive mode: LLM classifies transcribed speech into response category
6. Update resident context (balance, engagement, notes)
7. Record turn in memory store
8. Loop back to step 2 if not paid and iterations remain
9. Record full conversation transcript
10. Return full trace to dashboard

**Tools:**
| Tool | Purpose | Inputs | Output | Validation |
|------|---------|--------|--------|------------|
| decide | LLM-driven risk assessment and strategy selection | resident profile, history, turn index | AgentDecision (JSON) | mocked — fallback when gateway unavailable |
| simulate_resident_response | Generate uncertain resident behavior after action | resident, chosen_action, turn_index | response + probabilities | validated — deterministic weighted random |
| voice_engine.VoiceCallSession | Orchestrate voice call with conversation recording | resident, agent, voice_mode, max_turns | conversation transcript | validated — WebSocket integration |
| classify_response (interactive) | LLM-driven classification of transcribed resident speech | transcribed text | response category (paid/ignored/asked_for_help) | mocked — fallback to "ignored" |
| InMemoryStore.record_turn | Persist decision + feedback per resident | resident_id, decision, feedback | void | validated — unit tested |
| InMemoryStore.record_conversation | Persist full conversation transcript | resident_id, conversation dict | void | validated |
| InMemoryStore.get_conversations | Retrieve all conversations for a resident | resident_id | list of conversation dicts | validated |

**Voice Call Modes:**
| Mode | Flag | Behavior |
|------|------|----------|
| Script | `voice_mode=script` | AI speaks via browser TTS, resident response simulated. One-way demo. |
| Interactive | `voice_mode=interactive` | AI speaks via browser TTS, listens via browser STT, adapts in real-time. Two-way conversation. |

**Guardrails:** Max iterations: 20 | Max voice call turns: 4 | HITL: human_escalation action triggers stop | Retry: exponential backoff (3 attempts) on rate limit | Budget: via GenAI Gateway team key
**Interface:** FastAPI (backend API + WebSocket) + React CDN dashboard (frontend with Web Speech API)
**Docker:** Not yet — local Python for hackathon speed
**Model:** `gpt-5.4` (default via GenAI Gateway)
**Success criteria:** Given a high-risk resident (e.g. R-1004, 26 days late, 3 missed payments), the agent should: (1) classify risk as high, (2) explain financial stress or avoidance as likely cause, (3) select escalation or payment_plan, (4) generate empathetic contextual message, (5) speak the message aloud via browser TTS, (6) record the full conversation transcript, (7) show conversation history when clicking the resident.
