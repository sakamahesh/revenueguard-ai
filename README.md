# RevenueGuard AI — Autonomous Payment Recovery Agent

An agentic AI system that predicts payment delinquency risk, reasons about why a resident may not pay, selects the optimal intervention strategy, and adapts after each uncertain response.

## Architecture

See [ARCHITECTURE.md](ARCHITECTURE.md) for the full spec including tools, guardrails, memory, and negative constraints.

**Pattern:** Single ReAct-style decision loop (Level 5 on the complexity spectrum).
**Gateway:** All LLM calls route through the Entrata GenAI Gateway — no direct vendor API keys.

## Project Structure

```
revenueguard-ai/
  backend/
    main.py            # FastAPI endpoints
    agent.py           # LLM decision engine (GenAI Gateway)
    memory.py          # Thread-safe in-memory state store
    simulator.py       # Uncertain resident response generator
    data.json          # 10 resident profiles
    requirements.txt
  frontend/
    index.html         # React CDN dashboard
    App.js             # Dashboard component
  .env.example         # Gateway env template
  .gitignore
  ARCHITECTURE.md      # Architecture spec
  PROJECT_BRIEF.md     # Original hackathon brief
  README.md
```

## Getting Started

### Option A: Local Python (fastest)

```bash
# 1. Clone and enter project
cd revenueguard-ai

# 2. Set up environment
cp .env.example .env
# Edit .env — add your LITELLM_API_KEY from the AI Platform tile
# (see cursor-tools/skills/build-agent/references/genai-gateway.md)

# 3. Install backend deps
cd backend
python3 -m pip install -r requirements.txt

# 4. Start backend API
python3 -m uvicorn main:app --host 0.0.0.0 --port 8000

# 5. In a second terminal — start frontend
cd frontend
python3 -m http.server 5173
```

Open [http://127.0.0.1:5173](http://127.0.0.1:5173) in your browser.

### Key Endpoints

| Method | Path | Description |
|--------|------|-------------|
| GET | `/health` | Health check |
| GET | `/residents` | List all residents with risk levels |
| GET | `/metrics` | Simulated improvement metrics |
| POST | `/run-agent/{id}?iterations=3` | Run adaptive agent loop |

## Agent Output Contract

Every decision includes:
- `risk_level` — low / medium / high
- `reason_for_delay` — inferred intent
- `chosen_action` — friendly_nudge / urgency_escalation / payment_plan / human_escalation
- `message` — contextual outreach text
- `next_step` — adaptive plan if no response
- `reasoning` — explicit chain-of-thought

## Demo Flow (2-minute judge walkthrough)

1. Open dashboard — see 10 residents with risk badges.
2. Click **Run Agent** on a high-risk resident (e.g. Noah Kim, 26 days late).
3. Watch the trace:
   - **WHY** — reasoning about financial stress / avoidance
   - **WHAT** — chosen strategy (payment_plan, escalation)
   - **MESSAGE** — empathetic, contextual outreach
   - **FEEDBACK** — simulated response (paid / ignored / asked_for_help)
   - **ADAPT** — next step changes based on outcome
4. Metrics cards show impact:
   - Delinquency: **25% → 15%**
   - Manual effort: **4h → 1h**
   - Recovery rate: **60% → 85%**

## Guardrails

- Max 20 iterations per agent run
- Exponential backoff on rate limits (3 retries)
- Negative constraints enforced in system prompt
- Fallback decision if gateway is unavailable
- All reasoning logged for auditability

## Environment Variables

| Variable | Purpose | Default |
|----------|---------|---------|
| `LITELLM_API_KEY` | GenAI Gateway virtual key | (must fill) |
| `LITELLM_MODEL` | Which model to use | `gpt-5.4` |
| `LITELLM_BASE_URL` | Gateway endpoint | Hackathon Dev URL |

## Troubleshooting

| Symptom | Fix |
|---------|-----|
| 401 Unauthorized | Check `LITELLM_API_KEY` in `.env` |
| Connection timeout | Ensure VPN is connected; check `LITELLM_BASE_URL` |
| Fallback decisions only | API key missing or gateway unreachable — agent still runs with safe defaults |
| Port in use | `lsof -ti :8000 \| xargs kill` then restart |
