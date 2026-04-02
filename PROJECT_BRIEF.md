# RevenueGuard AI - Autonomous Payment Recovery Agent

## Objective
Build an agentic AI system that:
- Predicts payment delinquency risk
- Reasons about why a resident may not pay
- Decides the optimal intervention strategy
- Executes a simulated action (message/payment plan)
- Adapts based on feedback (response loop)

## Core Design Principles
1. LLM is the decision brain, not a rule engine.
2. Code provides guardrails and orchestration.
3. Every output includes:
   - `risk_level`
   - `reason_for_delay`
   - `chosen_action`
   - `message`
   - `next_step`
4. Simulate uncertainty:
   - ignored
   - responded
   - asked for help
5. Re-evaluate after each step.

## Architecture
- Backend: Python FastAPI
- Frontend: React dashboard
- AI: OpenAI API

### Required structure
- `/backend/main.py`
- `/backend/agent.py`
- `/backend/memory.py`
- `/backend/simulator.py`
- `/backend/data.json`
- `/frontend/App.js`
- `/.env`
- `/README.md`

## Agent Behavior
- Analyze behavioral signals (missed payments, delay, engagement).
- Infer intent (forgetful vs financial stress vs avoidance).
- Dynamically select strategy:
  - friendly nudge
  - urgency escalation
  - payment plan
  - human escalation
- Generate contextual message.
- Decide adaptive next action if no response.

Prompt directive:
> Explain WHY before deciding WHAT.

## Feedback Loop
1. Execute action.
2. Simulate resident response:
   - paid
   - ignored
   - asked_for_help
3. Update context and re-run agent.
4. Choose next best action.

## Dashboard Requirements
- List residents.
- Highlight risk levels.
- Provide "Run Agent" control.
- Show:
  - reasoning
  - decision
  - action taken
  - next step

## Mandatory Metrics
- Delinquency reduced from 25% -> 15%
- Manual effort reduced 4h -> 1h
- Recovery rate improved 60% -> 85%

## Anti-patterns
- No static if/else decision trees as core logic.
- No chatbot-only UI.
- No vague outputs.
- No heavy frameworks for orchestration.

## Success Criteria
The demo clearly shows:
reasoning -> decision -> action -> adaptation
