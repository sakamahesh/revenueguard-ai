const { useEffect, useState, useRef, useCallback } = React;

const _origin = window.location.origin.startsWith("http")
  ? window.location.origin
  : "http://127.0.0.1:8000";
const API_BASE = _origin;
const WS_BASE = _origin.replace(/^http/, "ws");

// ═══════════════════════════════════════════════════════════════════════════
// ENTRATA MENU STRUCTURE
// ═══════════════════════════════════════════════════════════════════════════

const ENTRATA_TABS = [
  { id: "dashboard",   label: "Dashboard",       icon: "\u2302",  subtabs: ["My Dashboard", "Leasing Center", "Revenue Intelligence", "Onboarding Centralization"] },
  { id: "leads",       label: "Leads",           icon: "\uD83D\uDCCB", subtabs: ["Assign Agents", "Never Contacted", "Contact Needed", "Not Progressing"] },
  { id: "applicants",  label: "Applicants",      icon: "\uD83D\uDCC4", subtabs: ["Generate Leases", "Missing Insurance", "Assign Units", "Screening"] },
  { id: "residents",   label: "Residents",       icon: "\uD83C\uDFE0", subtabs: ["All Residents", "Contact Needed", "Move-in Reviews", "Move-out"] },
  { id: "commercial",  label: "Commercial",      icon: "\uD83C\uDFE2", subtabs: ["Tenants", "Leases", "CAM Charges", "Billing"] },
  { id: "corporate",   label: "Corporate",       icon: "\uD83C\uDFF0", subtabs: ["Properties", "Companies", "Users", "Roles & Permissions"] },
  { id: "accounting",  label: "Accounting",      icon: "\uD83D\uDCB0", subtabs: ["General Ledger", "Accounts Payable", "Accounts Receivable", "Bank Reconciliation", "Budgets"] },
  { id: "tools",       label: "Tools",           icon: "\uD83D\uDD27", subtabs: ["Work Orders", "Inspections", "Purchasing", "Vendor Management", "Make Ready"] },
  { id: "reports",     label: "Data & Reports",  icon: "\uD83D\uDCCA", subtabs: ["Standard Reports", "Custom Reports", "Scheduled Reports", "Exports"] },
  { id: "apps",        label: "Apps",            icon: "\uD83D\uDCF1", subtabs: ["Marketplace", "Installed Apps", "Integrations", "API Settings"] },
  { id: "setup",       label: "Setup",           icon: "\u2699\uFE0F",  subtabs: ["Resident Portal", "Property Settings", "Fee Configuration", "Templates", "Notifications", "Integrations"] },
];

// ═══════════════════════════════════════════════════════════════════════════
// REAL-TIME EVENT FEED (WebSocket)
// ═══════════════════════════════════════════════════════════════════════════

function useEventFeed() {
  const [wsStatus, setWsStatus] = useState("disconnected");
  const [liveEvents, setLiveEvents] = useState([]);
  const [activeCalls, setActiveCalls] = useState([]);
  const wsRef = useRef(null);
  const reconnectRef = useRef(null);
  const pingRef = useRef(null);

  const connect = useCallback(() => {
    if (wsRef.current && wsRef.current.readyState <= 1) return;

    const ws = new WebSocket(`${WS_BASE}/ws/events`);
    wsRef.current = ws;

    ws.onopen = () => {
      setWsStatus("connected");
      pingRef.current = setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: "ping" }));
      }, 15000);
    };

    ws.onmessage = (evt) => {
      const data = JSON.parse(evt.data);
      if (data.type === "pong") return;

      setLiveEvents((prev) => [{ ...data, _ts: Date.now() }, ...prev].slice(0, 50));

      if (data.event === "voice_call_started") {
        setActiveCalls((prev) => [...prev, { id: data.conversation_id, name: data.resident_name, mode: data.voice_mode, startedAt: Date.now() }]);
      }
      if (data.event === "voice_call_complete") {
        setActiveCalls((prev) => prev.filter((c) => c.id !== data.conversation_id));
      }
    };

    ws.onclose = () => {
      setWsStatus("disconnected");
      if (pingRef.current) clearInterval(pingRef.current);
      reconnectRef.current = setTimeout(connect, 3000);
    };

    ws.onerror = () => {
      setWsStatus("error");
      ws.close();
    };
  }, []);

  useEffect(() => {
    connect();
    return () => {
      if (wsRef.current) wsRef.current.close();
      if (reconnectRef.current) clearTimeout(reconnectRef.current);
      if (pingRef.current) clearInterval(pingRef.current);
    };
  }, [connect]);

  return { wsStatus, liveEvents, activeCalls };
}

// ═══════════════════════════════════════════════════════════════════════════
// UTILITIES
// ═══════════════════════════════════════════════════════════════════════════

function StatusDot({ status }) {
  const colors = { connected: "#22c55e", voicemail: "#f59e0b", delivered: "#3b82f6", sent: "#3b82f6" };
  return React.createElement("span", {
    style: { display: "inline-block", width: 7, height: 7, borderRadius: "50%", background: colors[status] || "#94a3b8", marginRight: 5 },
  });
}

function timeAgo(iso) {
  if (!iso) return "";
  const diff = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (diff < 60) return `${diff}s ago`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  return `${Math.floor(diff / 3600)}h ago`;
}

function Badge({ type, children }) {
  const cls = { green: "badge badge-green", yellow: "badge badge-yellow", red: "badge badge-red", blue: "badge badge-blue", gray: "badge badge-gray", purple: "badge badge-purple" };
  return React.createElement("span", { className: cls[type] || "badge badge-gray" }, children);
}

// ═══════════════════════════════════════════════════════════════════════════
// MOCK DATA
// ═══════════════════════════════════════════════════════════════════════════

const MOCK_APPLICATIONS = [
  { name: "Jessica Martinez", unit: "22B", date: "2026-03-28", status: "Pending", creditScore: 720, income: "$5,200/mo" },
  { name: "David Chen", unit: "15A", date: "2026-03-26", status: "Approved", creditScore: 780, income: "$7,100/mo" },
  { name: "Sarah Williams", unit: "09D", date: "2026-03-25", status: "Pending", creditScore: 650, income: "$3,800/mo" },
  { name: "Michael Brown", unit: "17C", date: "2026-03-24", status: "Denied", creditScore: 520, income: "$2,900/mo" },
  { name: "Ashley Davis", unit: "06E", date: "2026-03-23", status: "Approved", creditScore: 745, income: "$6,300/mo" },
  { name: "Robert Taylor", unit: "19F", date: "2026-03-22", status: "Pending", creditScore: 690, income: "$4,600/mo" },
];

const MOCK_PAYMENTS = [
  { resident: "Ava Thompson", unit: "12A", amount: "$1,420", type: "Rent", date: "2026-03-28", status: "Pending" },
  { resident: "Sophia Patel", unit: "03B", amount: "$980", type: "Rent", date: "2026-03-27", status: "Processed" },
  { resident: "Ethan Rivera", unit: "07A", amount: "$860", type: "Rent", date: "2026-03-27", status: "Processed" },
  { resident: "Noah Kim", unit: "14F", amount: "$1,200", type: "Partial", date: "2026-03-26", status: "Pending" },
  { resident: "Liam Walker", unit: "08C", amount: "$2,190", type: "Rent", date: "2026-03-25", status: "Failed" },
  { resident: "James Carter", unit: "04G", amount: "$1,295", type: "Rent", date: "2026-03-25", status: "Processed" },
  { resident: "Emma Brooks", unit: "18H", amount: "$500", type: "Partial", date: "2026-03-24", status: "Pending" },
  { resident: "Mia Johnson", unit: "21D", amount: "$1,575", type: "Rent", date: "2026-03-23", status: "Failed" },
];

const MOCK_RENEWALS = [
  { resident: "Ava Thompson", unit: "12A", expires: "2026-05-31", offerSent: "Yes", status: "Pending", amount: "$1,450/mo" },
  { resident: "Sophia Patel", unit: "03B", expires: "2026-06-15", offerSent: "Yes", status: "Signed", amount: "$1,020/mo" },
  { resident: "Ethan Rivera", unit: "07A", expires: "2026-04-30", offerSent: "No", status: "Not Started", amount: "$890/mo" },
  { resident: "James Carter", unit: "04G", expires: "2026-07-01", offerSent: "Yes", status: "Countered", amount: "$1,350/mo" },
  { resident: "Benjamin Scott", unit: "05B", expires: "2026-05-15", offerSent: "No", status: "Not Started", amount: "$1,750/mo" },
];

const MOCK_INSPECTIONS = [
  { unit: "12A", type: "Move-out", scheduled: "2026-04-05", completed: "\u2014", inspector: "Mike R.", status: "Scheduled" },
  { unit: "22B", type: "Move-in", scheduled: "2026-04-02", completed: "\u2014", inspector: "Lisa K.", status: "Scheduled" },
  { unit: "09D", type: "Annual", scheduled: "2026-03-28", completed: "2026-03-28", inspector: "Mike R.", status: "Completed" },
  { unit: "17C", type: "Maintenance", scheduled: "2026-03-25", completed: "2026-03-26", inspector: "Tom H.", status: "Completed" },
];

const MOCK_LEADS = [
  { name: "Karen White", source: "Apartments.com", date: "2026-03-30", agent: "Unassigned", status: "New", phone: "+1-801-555-2001", lastContact: "\u2014" },
  { name: "Tom Harris", source: "Walk-in", date: "2026-03-29", agent: "Sarah M.", status: "Toured", phone: "+1-801-555-2002", lastContact: "Mar 29" },
  { name: "Emily Clark", source: "Website", date: "2026-03-28", agent: "Unassigned", status: "New", phone: "+1-801-555-2003", lastContact: "\u2014" },
  { name: "Jason Lee", source: "Zillow", date: "2026-03-27", agent: "John D.", status: "Applied", phone: "+1-801-555-2004", lastContact: "Mar 28" },
  { name: "Michelle Young", source: "Referral", date: "2026-03-26", agent: "Unassigned", status: "New", phone: "+1-801-555-2005", lastContact: "\u2014" },
  { name: "Brian Anderson", source: "Apartments.com", date: "2026-03-25", agent: "Sarah M.", status: "Not Progressing", phone: "+1-801-555-2006", lastContact: "Mar 20" },
  { name: "Laura Thomas", source: "Website", date: "2026-03-24", agent: "John D.", status: "Toured", phone: "+1-801-555-2007", lastContact: "Mar 25" },
  { name: "Kevin Jackson", source: "Walk-in", date: "2026-03-23", agent: "Unassigned", status: "New", phone: "+1-801-555-2008", lastContact: "\u2014" },
];

const MOCK_APPLICANTS = [
  { name: "David Chen", unit: "15A", moveIn: "2026-04-15", leaseStatus: "Generated", insurance: "Verified" },
  { name: "Ashley Davis", unit: "06E", moveIn: "2026-04-10", leaseStatus: "Pending Signature", insurance: "Missing" },
  { name: "Robert Taylor", unit: "19F", moveIn: "2026-04-20", leaseStatus: "Not Generated", insurance: "Missing" },
  { name: "Jessica Martinez", unit: "22B", moveIn: "2026-04-12", leaseStatus: "Not Generated", insurance: "Missing" },
  { name: "Jason Lee", unit: "10C", moveIn: "2026-04-18", leaseStatus: "Generated", insurance: "Verified" },
];

const MOCK_GOOD_STANDING = [
  { resident_id: "R-2001", name: "Grace Nguyen", unit: "20A", phone: "+1-801-555-3001", email: "grace.nguyen@email.com", balance_due: 0, days_late: 0, payment_history_score: 0.98, status: "Current" },
  { resident_id: "R-2002", name: "Daniel Foster", unit: "16B", phone: "+1-801-555-3002", email: "daniel.foster@email.com", balance_due: 0, days_late: 0, payment_history_score: 0.95, status: "Current" },
  { resident_id: "R-2003", name: "Rachel Adams", unit: "02C", phone: "+1-801-555-3003", email: "rachel.adams@email.com", balance_due: 0, days_late: 0, payment_history_score: 0.99, status: "Current" },
  { resident_id: "R-2004", name: "Chris Morgan", unit: "13D", phone: "+1-801-555-3004", email: "chris.morgan@email.com", balance_due: 0, days_late: 0, payment_history_score: 0.92, status: "Current" },
  { resident_id: "R-2005", name: "Lisa Wang", unit: "25E", phone: "+1-801-555-3005", email: "lisa.wang@email.com", balance_due: 0, days_late: 0, payment_history_score: 0.97, status: "Current" },
];

const MOCK_DASHBOARD_TASKS = [
  { type: "Payment", resident: "Noah Kim", unit: "14F", priority: "High", due: "2026-04-01" },
  { type: "Renewal", resident: "Ethan Rivera", unit: "07A", priority: "Medium", due: "2026-04-05" },
  { type: "Inspection", resident: "\u2014", unit: "12A", priority: "Low", due: "2026-04-05" },
  { type: "Lead Follow-up", resident: "Karen White", unit: "\u2014", priority: "High", due: "2026-04-01" },
  { type: "Insurance", resident: "Ashley Davis", unit: "06E", priority: "Medium", due: "2026-04-08" },
];

const MOCK_RECENT_ACTIVITY = [
  { action: "Payment Processed", detail: "Sophia Patel \u2014 Unit 03B \u2014 $980", time: "10 min ago" },
  { action: "Application Approved", detail: "David Chen \u2014 Unit 15A", time: "32 min ago" },
  { action: "Lease Renewal Signed", detail: "Sophia Patel \u2014 Unit 03B", time: "1 hr ago" },
  { action: "AI Call Completed", detail: "Ava Thompson \u2014 Unit 12A \u2014 Paid", time: "2 hr ago" },
  { action: "Inspection Completed", detail: "Unit 09D \u2014 Annual", time: "3 hr ago" },
];

const MOCK_WORK_ORDERS = [
  { id: "WO-4281", unit: "12A", type: "Plumbing", priority: "High", status: "Open", assigned: "Mike R.", created: "2026-03-30" },
  { id: "WO-4279", unit: "08C", type: "HVAC", priority: "Medium", status: "In Progress", assigned: "Tom H.", created: "2026-03-28" },
  { id: "WO-4275", unit: "03B", type: "Electrical", priority: "Low", status: "Completed", assigned: "Lisa K.", created: "2026-03-25" },
  { id: "WO-4272", unit: "14F", type: "Appliance", priority: "Medium", status: "Open", assigned: "Unassigned", created: "2026-03-24" },
  { id: "WO-4268", unit: "21D", type: "General", priority: "Low", status: "Completed", assigned: "Mike R.", created: "2026-03-22" },
];

const MOCK_GL_ENTRIES = [
  { date: "2026-03-31", account: "4000 - Rental Income", debit: "", credit: "$42,800", description: "March rent collected" },
  { date: "2026-03-31", account: "1000 - Cash", debit: "$42,800", credit: "", description: "March rent collected" },
  { date: "2026-03-28", account: "6100 - Repairs & Maintenance", debit: "$1,250", credit: "", description: "HVAC repair - Unit 08C" },
  { date: "2026-03-28", account: "2000 - Accounts Payable", debit: "", credit: "$1,250", description: "HVAC repair - Unit 08C" },
  { date: "2026-03-25", account: "6200 - Utilities", debit: "$3,400", credit: "", description: "Water bill - March" },
];

// ═══════════════════════════════════════════════════════════════════════════
// VOICE CALL MODAL (preserved)
// ═══════════════════════════════════════════════════════════════════════════

function VoiceCallModal({ resident, onClose }) {
  const [voiceMode, setVoiceMode] = useState("script");
  const [callState, setCallState] = useState("idle");
  const [turns, setTurns] = useState([]);
  const [conversation, setConversation] = useState(null);
  const [error, setError] = useState(null);
  const [recording, setRecording] = useState(false);
  const [awaitingMic, setAwaitingMic] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const wsRef = useRef(null);
  const synthRef = useRef(window.speechSynthesis);
  const recorderRef = useRef(null);
  const mediaStreamRef2 = useRef(null);
  const chunksRef2 = useRef([]);
  const timerRef = useRef(null);
  const transcriptRef = useRef(null);

  useEffect(() => {
    return () => {
      if (wsRef.current) wsRef.current.close();
      if (timerRef.current) clearInterval(timerRef.current);
      synthRef.current.cancel();
      if (recorderRef.current && recorderRef.current.state === "recording") recorderRef.current.stop();
      if (mediaStreamRef2.current) mediaStreamRef2.current.getTracks().forEach((t) => t.stop());
    };
  }, []);

  useEffect(() => {
    if (transcriptRef.current) transcriptRef.current.scrollTop = transcriptRef.current.scrollHeight;
  }, [turns]);

  function speak(text) {
    return new Promise((resolve) => {
      synthRef.current.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.rate = 1.05; u.pitch = 1.0; u.onend = resolve; u.onerror = resolve;
      synthRef.current.speak(u);
    });
  }

  async function openModalMic() {
    if (recording) return;
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      mediaStreamRef2.current = stream;
      const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/webm") ? "audio/webm" : "";
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      recorderRef.current = recorder;
      chunksRef2.current = [];

      recorder.ondataavailable = (e) => { if (e.data.size > 0) chunksRef2.current.push(e.data); };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        mediaStreamRef2.current = null;

        const chunks = chunksRef2.current;
        if (chunks.length === 0) { setRecording(false); setAwaitingMic(false); return; }
        const blob = new Blob(chunks, { type: mimeType || "audio/webm" });

        setTranscribing(true);
        try {
          const fd = new FormData();
          fd.append("file", blob, "recording.webm");
          const resp = await fetch(`${API_BASE}/api/transcribe`, { method: "POST", body: fd });
          const data = await resp.json();
          const text = (data.text || "").trim();
          if (text && wsRef.current && wsRef.current.readyState === WebSocket.OPEN)
            wsRef.current.send(JSON.stringify({ type: "resident_response", text }));
          else
            wsRef.current && wsRef.current.readyState === WebSocket.OPEN &&
              wsRef.current.send(JSON.stringify({ type: "resident_response", text: "I didn't say anything clearly, could you repeat?" }));
        } catch (err) {
          setError("Could not transcribe audio \u2014 retrying may help");
          if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN)
            wsRef.current.send(JSON.stringify({ type: "resident_response", text: "Sorry, I didn't catch that. Could you please repeat?" }));
        }
        setRecording(false); setTranscribing(false); setAwaitingMic(false);
      };

      recorder.start(250);
      setRecording(true);
    } catch (err) {
      setError("Microphone access denied: " + err.message);
      setRecording(false);
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN)
        wsRef.current.send(JSON.stringify({ type: "resident_response", text: "(mic unavailable)" }));
      setAwaitingMic(false);
    }
  }

  function sendModalMic() {
    if (recorderRef.current && recorderRef.current.state === "recording") recorderRef.current.stop();
  }

  function toggleModalMic() {
    if (recording) sendModalMic();
    else if (awaitingMic) openModalMic();
  }

  function startCall() {
    setCallState("ringing"); setTurns([]); setConversation(null); setError(null); setElapsedSec(0);
    setAwaitingMic(false); setRecording(false); setTranscribing(false);
    const ws = new WebSocket(`${WS_BASE}/ws/voice-call/${resident.resident_id}`);
    wsRef.current = ws;
    ws.onopen = () => {
      ws.send(JSON.stringify({ type: "start", voice_mode: voiceMode }));
      timerRef.current = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    };
    ws.onmessage = async (evt) => {
      const d = JSON.parse(evt.data);
      if (d.type === "call_started") setCallState("active");
      else if (d.type === "agent_speaking") {
        setAwaitingMic(false);
        setTurns((p) => [...p, { speaker: "agent", text: d.text, action: d.action, risk_level: d.risk_level, reasoning: d.reasoning, turn: d.turn }]);
        await speak(d.text);
      } else if (d.type === "awaiting_response") {
        setCallState("awaiting");
        if (voiceMode === "interactive") setAwaitingMic(true);
      } else if (d.type === "resident_responded") {
        setCallState("active"); setAwaitingMic(false);
        setTurns((p) => [...p, { speaker: "resident", text: d.text, response_type: d.response_type, source: d.source, turn: d.turn }]);
      } else if (d.type === "call_complete") {
        setCallState("ended"); setConversation(d.conversation); setAwaitingMic(false);
        if (timerRef.current) clearInterval(timerRef.current);
      } else if (d.type === "error") {
        setError(d.message); setCallState("ended"); setAwaitingMic(false);
        if (timerRef.current) clearInterval(timerRef.current);
      }
    };
    ws.onerror = () => { setError("WebSocket failed. Is backend running?"); setCallState("ended"); if (timerRef.current) clearInterval(timerRef.current); };
    ws.onclose = () => { if (callState !== "ended") setCallState("ended"); if (timerRef.current) clearInterval(timerRef.current); };
  }

  function endCall() {
    synthRef.current.cancel();
    if (recorderRef.current && recorderRef.current.state === "recording") recorderRef.current.stop();
    if (mediaStreamRef2.current) { mediaStreamRef2.current.getTracks().forEach((t) => t.stop()); mediaStreamRef2.current = null; }
    setRecording(false); setAwaitingMic(false);
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) wsRef.current.send(JSON.stringify({ type: "end_call" }));
  }

  const fmt = (s) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;

  const micLabel = recording ? "Recording\u2026 Tap to send"
    : transcribing ? "Transcribing with Whisper\u2026"
    : awaitingMic ? "Your turn \u2014 Tap mic to speak"
    : "";

  return React.createElement("div", { className: "modal-overlay", onClick: (e) => e.target.className === "modal-overlay" && callState !== "active" && onClose() },
    React.createElement("div", { className: "voice-modal" },
      React.createElement("div", { className: "voice-header" },
        React.createElement("div", null,
          React.createElement("h3", { style: { margin: 0 } }, "AI Call \u2014 ", resident.name),
          React.createElement("div", { className: "small" }, "Unit ", resident.unit, " | $", resident.balance_due, " due | ", resident.days_late, " days late"),
        ),
        React.createElement("div", { style: { textAlign: "right" } },
          callState !== "idle" && React.createElement("div", { className: "call-timer" }, fmt(elapsedSec)),
          React.createElement("span", { className: `call-status ${callState}` },
            callState === "idle" ? "Ready"
              : callState === "ringing" ? React.createElement("span", { style: { display: "flex", alignItems: "center", gap: 6 } }, React.createElement("span", { className: "spinner" }), "Connecting\u2026")
              : callState === "active" ? "On Call"
              : recording ? "\uD83C\uDF99\uFE0F Recording\u2026"
              : transcribing ? React.createElement("span", { style: { display: "flex", alignItems: "center", gap: 6 } }, React.createElement("span", { className: "spinner" }), "Transcribing\u2026")
              : callState === "awaiting" ? "Your Turn" : "Call Ended"),
        ),
      ),
      callState === "idle" && React.createElement("div", { className: "mode-selector" },
        React.createElement("label", { className: `mode-btn ${voiceMode === "script" ? "active" : ""}`, onClick: () => setVoiceMode("script") },
          React.createElement("b", null, "Script Mode"), React.createElement("div", { className: "small" }, "Responses simulated")),
        React.createElement("label", { className: `mode-btn ${voiceMode === "interactive" ? "active" : ""}`, onClick: () => setVoiceMode("interactive") },
          React.createElement("b", null, "Interactive"), React.createElement("div", { className: "small" }, "You reply as resident")),
      ),
      React.createElement("div", { className: "transcript", ref: transcriptRef },
        turns.length === 0 && callState === "idle" && React.createElement("div", { className: "transcript-empty" }, "Click Start Call to begin"),
        turns.map((t, i) =>
          React.createElement("div", { key: i, className: `turn ${t.speaker}` },
            React.createElement("div", { className: "turn-header" },
              React.createElement("b", null, t.speaker === "agent" ? "RevenueGuard AI" : resident.name),
              t.speaker === "agent" && React.createElement("span", { className: `risk ${t.risk_level}` }, t.action.replace(/_/g, " ")),
              t.source === "simulated" && React.createElement("span", { className: "sim-badge" }, "sim"),
              t.source === "transcribed" && React.createElement("span", { className: "live-badge" }, "live")),
            React.createElement("div", { className: "turn-text" }, t.text),
            t.speaker === "agent" && t.reasoning && React.createElement("div", { className: "turn-reasoning" }, "Reasoning: ", t.reasoning.length > 140 ? t.reasoning.slice(0, 140) + "..." : t.reasoning),
          )),
        (awaitingMic || recording || transcribing) && React.createElement("div", { className: "listening-indicator",
          style: recording ? { background: "#dcfce7", color: "#166534", cursor: "pointer" } : transcribing ? { background: "#fef3c7", color: "#92400e" } : { cursor: "pointer" },
          onClick: toggleModalMic },
          recording && React.createElement("div", { className: "mic-pulse", style: { background: "#16a34a" } }),
          !recording && !transcribing && React.createElement("div", { className: "mic-pulse" }),
          micLabel),
      ),
      error && React.createElement("div", { className: "voice-error" }, error),
      conversation && React.createElement("div", { className: "call-outcome" },
        React.createElement("b", null, "Outcome: "), React.createElement("span", { className: `outcome-badge ${conversation.outcome}` }, conversation.outcome.replace(/_/g, " ")),
        " | ", conversation.total_turns, " turns | ", conversation.voice_mode),
      voiceMode === "interactive" && callState === "idle" && React.createElement("div", { className: "headphone-hint", style: { margin: "6px 0" } }, "\uD83C\uDFA7 Headphones recommended for interactive mode"),
      React.createElement("div", { className: "voice-controls" },
        callState === "idle" && React.createElement("button", { className: "btn-call", onClick: startCall }, "Start Call"),
        (callState === "active" || callState === "awaiting" || callState === "ringing") && React.createElement("button", { className: "btn-endcall", onClick: endCall }, "End Call"),
        callState === "ended" && React.createElement("button", { className: "btn-secondary", onClick: onClose }, "Close")),
    ),
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// CONVERSATION HISTORY (preserved)
// ═══════════════════════════════════════════════════════════════════════════

function ConversationHistory({ resident, onClose }) {
  const [conversations, setConversations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState(null);

  useEffect(() => {
    fetch(`${API_BASE}/conversations/${resident.resident_id}`)
      .then((r) => r.json()).then((d) => { setConversations(d); setLoading(false); })
      .catch(() => setLoading(false));
  }, [resident.resident_id]);

  return React.createElement("div", { className: "modal-overlay", onClick: (e) => e.target.className === "modal-overlay" && onClose() },
    React.createElement("div", { className: "history-modal" },
      React.createElement("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 } },
        React.createElement("h3", { style: { margin: 0 } }, "Conversations \u2014 ", resident.name),
        React.createElement("button", { onClick: onClose, className: "btn-secondary" }, "Close")),
      loading ? React.createElement("div", { className: "small" }, "Loading...")
        : conversations.length === 0
          ? React.createElement("div", { className: "transcript-empty" }, "No conversations yet. Run an AI Call first.")
          : conversations.slice().reverse().map((conv, ci) =>
            React.createElement("div", { key: ci, className: "conv-card" },
              React.createElement("div", { className: "conv-header", onClick: () => setExpanded(expanded === ci ? null : ci), style: { cursor: "pointer" } },
                React.createElement("div", null,
                  React.createElement("b", null, conv.conversation_id),
                  React.createElement("span", { className: `outcome-badge ${conv.outcome}`, style: { marginLeft: 8 } }, conv.outcome.replace(/_/g, " ")),
                  React.createElement("span", { className: conv.voice_mode === "interactive" ? "live-badge" : "sim-badge", style: { marginLeft: 6 } }, conv.voice_mode)),
                React.createElement("div", { className: "small" }, conv.total_turns, " turns | ", timeAgo(conv.started_at))),
              expanded === ci && React.createElement("div", { className: "conv-transcript" },
                conv.turns.map((t, ti) =>
                  React.createElement("div", { key: ti, className: `turn ${t.speaker}` },
                    React.createElement("div", { className: "turn-header" },
                      React.createElement("b", null, t.speaker === "agent" ? "RevenueGuard AI" : conv.resident_name),
                      t.action && React.createElement("span", { className: `risk ${t.risk_level || "medium"}` }, t.action.replace(/_/g, " ")),
                      t.source && React.createElement("span", { className: t.source === "transcribed" ? "live-badge" : "sim-badge" }, t.source)),
                    React.createElement("div", { className: "turn-text" }, t.message),
                    t.reasoning && React.createElement("div", { className: "turn-reasoning" }, "Reasoning: ", t.reasoning.length > 180 ? t.reasoning.slice(0, 180) + "..." : t.reasoning)))),
            )),
    ),
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// GENERIC HELPERS
// ═══════════════════════════════════════════════════════════════════════════

function statusBadge(s) {
  const m = { Pending: "yellow", Approved: "green", Denied: "red", Processed: "green", Failed: "red", Signed: "green", Countered: "blue", "Not Started": "gray", Scheduled: "blue", Completed: "green", New: "blue", Toured: "green", Applied: "green", "Not Progressing": "red", Open: "yellow", "In Progress": "blue", Current: "green", Delinquent: "red" };
  return React.createElement(Badge, { type: m[s] || "gray" }, s);
}

function PlaceholderPage({ icon, title, desc }) {
  return React.createElement("div", { className: "placeholder-page" },
    React.createElement("div", { className: "placeholder-icon" }, icon),
    React.createElement("div", { className: "placeholder-title" }, title),
    React.createElement("div", { className: "placeholder-sub" }, desc));
}

function SimpleTable({ title, count, headers, rows }) {
  return React.createElement("div", { className: "data-table-wrapper" },
    React.createElement("div", { className: "data-table-title" }, title, count != null && React.createElement("span", { className: "small" }, count)),
    React.createElement("table", { className: "data-table" },
      React.createElement("thead", null, React.createElement("tr", null, headers.map((h) => React.createElement("th", { key: h }, h)))),
      React.createElement("tbody", null, rows)));
}

// ═══════════════════════════════════════════════════════════════════════════
// TAB: DASHBOARD
// ═══════════════════════════════════════════════════════════════════════════

function MetricCard({ label, before, after, color, icon }) {
  const bNum = parseFloat(before);
  const aNum = parseFloat(after);
  const improved = aNum < bNum;
  const pct = bNum > 0 ? Math.round((Math.abs(bNum - aNum) / bNum) * 100) : 0;
  const arrow = improved ? "\u2193" : aNum > bNum ? "\u2191" : "";
  const changeColor = improved ? "#22c55e" : aNum > bNum ? "#ef4444" : "#94a3b8";
  return React.createElement("div", { className: "kpi-card", style: { position: "relative" } },
    React.createElement("div", { className: "kpi-label" }, icon, " ", label),
    React.createElement("div", { style: { display: "flex", alignItems: "baseline", gap: 8 } },
      React.createElement("div", { className: "kpi-value", style: { color } }, after),
      before !== after && React.createElement("span", { style: { fontSize: 12, color: changeColor, fontWeight: 600 } }, arrow, " ", pct, "% from ", before)),
    React.createElement("div", { className: "metrics-bar", style: { marginTop: 8 } },
      React.createElement("div", { className: "metrics-bar-fill", style: { width: Math.min(100, aNum) + "%", background: color } })),
  );
}

function DashboardTab({ residents, metrics }) {
  const total = residents.length + MOCK_GOOD_STANDING.length;
  const delq = residents.filter((r) => r.days_late > 0).length;
  const occ = Math.round((total / (total + 3)) * 100);
  const rev = residents.reduce((s, r) => s + (r.balance_due || 0), 0) + 12400;
  const m = metrics || {};

  return React.createElement("div", null,
    React.createElement("div", { className: "kpi-row" },
      [["Total Residents", total, total - delq + " in good standing"], ["Occupancy Rate", occ + "%", "3 units available"],
       ["Delinquency Rate", Math.round((delq / total) * 100) + "%", delq + " residents overdue"], ["Revenue Collected", "$" + rev.toLocaleString(), "This month"]
      ].map(([l, v, s], i) => React.createElement("div", { key: i, className: "kpi-card" },
        React.createElement("div", { className: "kpi-label" }, l), React.createElement("div", { className: "kpi-value" }, v), React.createElement("div", { className: "kpi-sub" }, s)))),

    m.total_agent_actions != null && React.createElement("div", null,
      React.createElement("div", { style: { fontSize: 14, fontWeight: 700, margin: "18px 0 10px", color: "#1e293b" } }, "RevenueGuard AI Performance"),
      !m.total_agent_actions && !m.total_conversations
        ? React.createElement("div", { style: { padding: "20px 0", textAlign: "center", color: "#94a3b8", fontSize: 13 } },
            "No agent runs yet. Go to Setup \u2192 Resident Portal to run Auto Recovery or call a resident.")
        : React.createElement("div", null,
            React.createElement("div", { className: "kpi-row", style: { marginBottom: 12 } },
              React.createElement(MetricCard, { label: "Delinquency Rate", before: m.delinquency_before, after: m.delinquency_after, color: "#ef4444", icon: "\uD83D\uDCC9" }),
              React.createElement(MetricCard, { label: "Recovery Rate", before: m.recovery_rate_before, after: m.recovery_rate_after, color: "#22c55e", icon: "\uD83D\uDCCA" }),
              React.createElement(MetricCard, { label: "Manual Effort", before: m.manual_effort_before, after: m.manual_effort_after, color: "#3b82f6", icon: "\u23F1\uFE0F" }),
              React.createElement("div", { className: "kpi-card" },
                React.createElement("div", { className: "kpi-label" }, "\uD83D\uDCB0 Dollars Recovered"),
                React.createElement("div", { className: "kpi-value", style: { color: "#22c55e" } }, "$", (m.dollars_recovered || 0).toLocaleString()),
                React.createElement("div", { className: "kpi-sub" }, m.residents_paid || 0, " paid, ", m.residents_helped || 0, " seeking help")),
            ),
            React.createElement("div", { className: "kpi-row" },
              React.createElement("div", { className: "kpi-card" },
                React.createElement("div", { className: "kpi-label" }, "\uD83E\uDD16 Agent Actions"), React.createElement("div", { className: "kpi-value" }, m.total_agent_actions),
                React.createElement("div", { className: "kpi-sub" }, "Automated interventions")),
              React.createElement("div", { className: "kpi-card" },
                React.createElement("div", { className: "kpi-label" }, "\uD83D\uDCDE Voice Conversations"), React.createElement("div", { className: "kpi-value" }, m.total_conversations),
                React.createElement("div", { className: "kpi-sub" }, "AI-powered calls")),
            ),
          ),
    ),

    React.createElement("div", { style: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, marginTop: 14 } },
      React.createElement(SimpleTable, { title: "Tasks Needing Attention", count: null,
        headers: ["Type", "Resident", "Unit", "Priority", "Due"],
        rows: MOCK_DASHBOARD_TASKS.map((t, i) => React.createElement("tr", { key: i },
          React.createElement("td", null, t.type), React.createElement("td", null, t.resident), React.createElement("td", null, t.unit),
          React.createElement("td", null, React.createElement(Badge, { type: t.priority === "High" ? "red" : t.priority === "Medium" ? "yellow" : "gray" }, t.priority)),
          React.createElement("td", null, t.due))) }),
      React.createElement(SimpleTable, { title: "Recent Activity", count: null,
        headers: ["Action", "Detail", "Time"],
        rows: MOCK_RECENT_ACTIVITY.map((a, i) => React.createElement("tr", { key: i },
          React.createElement("td", { style: { fontWeight: 600 } }, a.action), React.createElement("td", null, a.detail), React.createElement("td", { className: "small" }, a.time))) }),
    ));
}

// ═══════════════════════════════════════════════════════════════════════════
// TAB: LEADS
// ═══════════════════════════════════════════════════════════════════════════

function LeadsTab({ sub }) {
  const f = sub === "Never Contacted" ? MOCK_LEADS.filter((l) => l.lastContact === "\u2014")
    : sub === "Contact Needed" ? MOCK_LEADS.filter((l) => l.status === "New")
    : sub === "Not Progressing" ? MOCK_LEADS.filter((l) => l.status === "Not Progressing")
    : MOCK_LEADS.filter((l) => l.agent === "Unassigned");

  return React.createElement(SimpleTable, { title: "Leads", count: f.length + " shown",
    headers: ["Name", "Source", "Date", "Agent", "Status", "Phone", "Last Contact", "Actions"],
    rows: f.length === 0
      ? [React.createElement("tr", { key: "e" }, React.createElement("td", { colSpan: 8, style: { textAlign: "center", color: "#94a3b8", padding: 24 } }, "No leads in this view"))]
      : f.map((l, i) => React.createElement("tr", { key: i },
        React.createElement("td", { style: { fontWeight: 600 } }, l.name), React.createElement("td", null, l.source), React.createElement("td", null, l.date),
        React.createElement("td", null, l.agent === "Unassigned" ? React.createElement(Badge, { type: "yellow" }, "Unassigned") : l.agent),
        React.createElement("td", null, statusBadge(l.status)), React.createElement("td", null, l.phone), React.createElement("td", null, l.lastContact),
        React.createElement("td", null, React.createElement("span", { className: "action-link" }, "View")))) });
}

// ═══════════════════════════════════════════════════════════════════════════
// TAB: APPLICANTS
// ═══════════════════════════════════════════════════════════════════════════

function ApplicantsTab({ sub }) {
  if (sub === "Screening") return React.createElement(SimpleTable, { title: "Applications", count: MOCK_APPLICATIONS.length + " total",
    headers: ["Applicant", "Unit", "Applied", "Status", "Credit Score", "Income", "Actions"],
    rows: MOCK_APPLICATIONS.map((a, i) => React.createElement("tr", { key: i },
      React.createElement("td", { style: { fontWeight: 600 } }, a.name), React.createElement("td", null, a.unit), React.createElement("td", null, a.date),
      React.createElement("td", null, statusBadge(a.status)), React.createElement("td", null, a.creditScore), React.createElement("td", null, a.income),
      React.createElement("td", null, React.createElement("span", { className: "action-link", style: { marginRight: 8 } }, "Review"),
        a.status === "Pending" && React.createElement("span", { className: "action-link", style: { color: "#16a34a" } }, "Approve")))) });

  const f = sub === "Missing Insurance" ? MOCK_APPLICANTS.filter((a) => a.insurance === "Missing")
    : sub === "Assign Units" ? MOCK_APPLICANTS.filter((a) => a.leaseStatus === "Not Generated")
    : MOCK_APPLICANTS;

  return React.createElement(SimpleTable, { title: "Applicants", count: f.length + " shown",
    headers: ["Applicant", "Unit", "Move-in", "Lease Status", "Insurance", "Actions"],
    rows: f.map((a, i) => React.createElement("tr", { key: i },
      React.createElement("td", { style: { fontWeight: 600 } }, a.name), React.createElement("td", null, a.unit), React.createElement("td", null, a.moveIn),
      React.createElement("td", null, React.createElement(Badge, { type: a.leaseStatus === "Generated" ? "green" : a.leaseStatus === "Pending Signature" ? "yellow" : "gray" }, a.leaseStatus)),
      React.createElement("td", null, React.createElement(Badge, { type: a.insurance === "Verified" ? "green" : "red" }, a.insurance)),
      React.createElement("td", null, React.createElement("span", { className: "action-link" }, "View")))) });
}

// ═══════════════════════════════════════════════════════════════════════════
// TAB: RESIDENTS
// ═══════════════════════════════════════════════════════════════════════════

function ResidentsTab({ residents, sub }) {
  const api = residents.map((r) => ({ ...r, status: r.days_late > 0 ? "Delinquent" : "Current" }));
  const all = [...api, ...MOCK_GOOD_STANDING];
  const f = sub === "Contact Needed" ? all.filter((r) => r.days_late > 7)
    : sub === "Move-in Reviews" ? MOCK_GOOD_STANDING.slice(0, 2)
    : sub === "Move-out" ? [] : all;

  return f.length === 0
    ? React.createElement(PlaceholderPage, { icon: "\uD83D\uDCE6", title: "No Records", desc: "No residents match this filter." })
    : React.createElement(SimpleTable, { title: "Residents", count: f.length + " shown",
      headers: ["Name", "Unit", "Phone", "Email", "Balance", "Days Late", "Pay Score", "Status"],
      rows: f.map((r, i) => React.createElement("tr", { key: r.resident_id || i },
        React.createElement("td", { style: { fontWeight: 600 } }, r.name), React.createElement("td", null, r.unit), React.createElement("td", null, r.phone), React.createElement("td", null, r.email),
        React.createElement("td", null, r.balance_due > 0 ? React.createElement("span", { style: { color: "#dc2626", fontWeight: 600 } }, "$", r.balance_due) : "$0"),
        React.createElement("td", null, r.days_late > 0 ? React.createElement("span", { style: { color: "#dc2626" } }, r.days_late) : "0"),
        React.createElement("td", null, r.payment_history_score ? (r.payment_history_score * 100).toFixed(0) + "%" : "\u2014"),
        React.createElement("td", null, statusBadge(r.status || "Current")))) });
}

// ═══════════════════════════════════════════════════════════════════════════
// TAB: ACCOUNTING
// ═══════════════════════════════════════════════════════════════════════════

function AccountingTab({ sub }) {
  if (sub === "General Ledger") return React.createElement(SimpleTable, { title: "General Ledger", count: MOCK_GL_ENTRIES.length + " entries",
    headers: ["Date", "Account", "Debit", "Credit", "Description"],
    rows: MOCK_GL_ENTRIES.map((e, i) => React.createElement("tr", { key: i },
      React.createElement("td", null, e.date), React.createElement("td", { style: { fontWeight: 600 } }, e.account),
      React.createElement("td", { style: { color: e.debit ? "#dc2626" : "#94a3b8" } }, e.debit || "\u2014"),
      React.createElement("td", { style: { color: e.credit ? "#16a34a" : "#94a3b8" } }, e.credit || "\u2014"),
      React.createElement("td", null, e.description))) });
  if (sub === "Accounts Payable") return React.createElement(PlaceholderPage, { icon: "\uD83D\uDCE4", title: "Accounts Payable", desc: "View and manage vendor invoices and payments." });
  if (sub === "Accounts Receivable") return React.createElement(PlaceholderPage, { icon: "\uD83D\uDCE5", title: "Accounts Receivable", desc: "Track resident charges and payments." });
  if (sub === "Bank Reconciliation") return React.createElement(PlaceholderPage, { icon: "\uD83C\uDFE6", title: "Bank Reconciliation", desc: "Match bank transactions with ledger entries." });
  return React.createElement(PlaceholderPage, { icon: "\uD83D\uDCC8", title: "Budgets", desc: "Create and manage property budgets." });
}

// ═══════════════════════════════════════════════════════════════════════════
// TAB: TOOLS
// ═══════════════════════════════════════════════════════════════════════════

function ToolsTab({ sub }) {
  if (sub === "Work Orders") return React.createElement(SimpleTable, { title: "Work Orders", count: MOCK_WORK_ORDERS.length + " total",
    headers: ["ID", "Unit", "Type", "Priority", "Status", "Assigned", "Created"],
    rows: MOCK_WORK_ORDERS.map((w, i) => React.createElement("tr", { key: i },
      React.createElement("td", { style: { fontWeight: 600 } }, w.id), React.createElement("td", null, w.unit), React.createElement("td", null, w.type),
      React.createElement("td", null, React.createElement(Badge, { type: w.priority === "High" ? "red" : w.priority === "Medium" ? "yellow" : "gray" }, w.priority)),
      React.createElement("td", null, statusBadge(w.status)),
      React.createElement("td", null, w.assigned === "Unassigned" ? React.createElement(Badge, { type: "yellow" }, "Unassigned") : w.assigned),
      React.createElement("td", null, w.created))) });
  if (sub === "Inspections") return React.createElement(SimpleTable, { title: "Inspections", count: MOCK_INSPECTIONS.length + " total",
    headers: ["Unit", "Type", "Scheduled", "Completed", "Inspector", "Status"],
    rows: MOCK_INSPECTIONS.map((ins, i) => React.createElement("tr", { key: i },
      React.createElement("td", null, ins.unit), React.createElement("td", null, ins.type), React.createElement("td", null, ins.scheduled),
      React.createElement("td", null, ins.completed), React.createElement("td", null, ins.inspector), React.createElement("td", null, statusBadge(ins.status)))) });
  return React.createElement(PlaceholderPage, { icon: "\uD83D\uDD27", title: sub, desc: "Manage " + sub.toLowerCase() + " for your property." });
}

// ═══════════════════════════════════════════════════════════════════════════
// TAB: APPROVALS (payments / renewals data from mock)
// ═══════════════════════════════════════════════════════════════════════════

function ApprovalsContent({ sub }) {
  if (sub === "Payments") return React.createElement(SimpleTable, { title: "Payments", count: MOCK_PAYMENTS.length + " total",
    headers: ["Resident", "Unit", "Amount", "Type", "Date", "Status"],
    rows: MOCK_PAYMENTS.map((p, i) => React.createElement("tr", { key: i },
      React.createElement("td", { style: { fontWeight: 600 } }, p.resident), React.createElement("td", null, p.unit), React.createElement("td", null, p.amount),
      React.createElement("td", null, p.type), React.createElement("td", null, p.date), React.createElement("td", null, statusBadge(p.status)))) });
  if (sub === "Renewals") return React.createElement(SimpleTable, { title: "Renewals", count: MOCK_RENEWALS.length + " total",
    headers: ["Resident", "Unit", "Expires", "Offer Sent", "Status", "Amount"],
    rows: MOCK_RENEWALS.map((r, i) => React.createElement("tr", { key: i },
      React.createElement("td", { style: { fontWeight: 600 } }, r.resident), React.createElement("td", null, r.unit), React.createElement("td", null, r.expires),
      React.createElement("td", null, r.offerSent), React.createElement("td", null, statusBadge(r.status)), React.createElement("td", null, r.amount))) });
  return React.createElement(PlaceholderPage, { icon: "\u2705", title: sub || "Approvals", desc: "Review and manage " + (sub || "items").toLowerCase() + " for your property." });
}

// ═══════════════════════════════════════════════════════════════════════════
// ANDROID PHONE SIMULATOR
// ═══════════════════════════════════════════════════════════════════════════

function PhoneSimulator({ resident, onClose }) {
  const [phase, setPhase] = useState("ringing");
  const [callState, setCallState] = useState("ringing");
  const [agentConfig, setAgentConfig] = useState({ silence_disconnect_count: 3 });
  const [speaking, setSpeaking] = useState(false);
  const [muted, setMuted] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState(null);
  const [outcome, setOutcome] = useState(null);
  const [userSpeaking, setUserSpeaking] = useState(false);
  const [animTick, setAnimTick] = useState(0);

  useEffect(() => {
    if (!speaking && !userSpeaking) return;
    const id = setInterval(() => setAnimTick(t => t + 1), 100);
    return () => clearInterval(id);
  }, [speaking, userSpeaking]);

  const wsRef = useRef(null);
  const timerRef = useRef(null);
  const callEndedRef = useRef(false);
  const recognitionRef = useRef(null);
  const listenStateRef = useRef("idle");
  const silenceCountRef = useRef(0);
  const noResponseTimerRef = useRef(null);
  const lastDupRef = useRef({ t: "", at: 0 });
  const ringtoneRef = useRef(null);
  const ringTimeoutRef = useRef(null);

  function startRingtone() {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const gainNode = ctx.createGain();
      gainNode.gain.value = 0;
      gainNode.connect(ctx.destination);

      let playing = true;
      function playRingCycle() {
        if (!playing) return;
        const osc1 = ctx.createOscillator();
        const osc2 = ctx.createOscillator();
        osc1.type = "sine";
        osc2.type = "sine";
        osc1.frequency.value = 440;
        osc2.frequency.value = 480;
        osc1.connect(gainNode);
        osc2.connect(gainNode);
        const now = ctx.currentTime;
        gainNode.gain.setValueAtTime(0, now);
        gainNode.gain.linearRampToValueAtTime(0.3, now + 0.05);
        gainNode.gain.setValueAtTime(0.3, now + 0.8);
        gainNode.gain.linearRampToValueAtTime(0, now + 0.85);
        gainNode.gain.setValueAtTime(0, now + 0.85);
        gainNode.gain.linearRampToValueAtTime(0.3, now + 0.9);
        gainNode.gain.setValueAtTime(0.3, now + 1.7);
        gainNode.gain.linearRampToValueAtTime(0, now + 1.75);
        osc1.start(now);
        osc2.start(now);
        osc1.stop(now + 1.8);
        osc2.stop(now + 1.8);
      }
      playRingCycle();
      const interval = setInterval(playRingCycle, 3000);
      ringtoneRef.current = { ctx, stop: () => { playing = false; clearInterval(interval); gainNode.gain.value = 0; ctx.close().catch(() => {}); } };
    } catch (e) {
      console.warn("Ringtone failed:", e);
    }
  }

  function stopRingtone() {
    if (ringtoneRef.current) { ringtoneRef.current.stop(); ringtoneRef.current = null; }
    if (ringTimeoutRef.current) { clearTimeout(ringTimeoutRef.current); ringTimeoutRef.current = null; }
  }

  function answerCall() {
    stopRingtone();
    setPhase("active");
    setCallState("connecting");
    autoConnect();
  }

  function declineCall() {
    stopRingtone();
    callEndedRef.current = true;
    setPhase("ended");
    setCallState("ended");
  }

  useEffect(() => {
    fetch(`${API_BASE}/api/config`).then(r => r.json()).then(setAgentConfig).catch(() => {});
    startRingtone();
    ringTimeoutRef.current = setTimeout(() => { stopRingtone(); callEndedRef.current = true; setPhase("ended"); setCallState("ended"); }, 30000);
    return () => {
      stopRingtone();
      callEndedRef.current = true;
      if (wsRef.current) wsRef.current.close();
      if (timerRef.current) clearInterval(timerRef.current);
      if (ttsAudioRef.current) { ttsAudioRef.current.pause(); ttsAudioRef.current = null; }
      window.speechSynthesis.cancel();
      stopRecognition();
    };
  }, []);

  function stopRecognition() {
    listenStateRef.current = "idle";
    if (noResponseTimerRef.current) { clearTimeout(noResponseTimerRef.current); noResponseTimerRef.current = null; }
    if (recognitionRef.current) { try { recognitionRef.current.abort(); } catch(e) {} recognitionRef.current = null; }
  }

  const ttsAudioRef = useRef(null);

  function speakTTS(text, audioB64) {
    return new Promise(async (resolve) => {
      if (callEndedRef.current) { resolve(); return; }
      setSpeaking(true);

      function playBlob(blob) {
        const url = URL.createObjectURL(blob);
        const audio = new Audio(url);
        ttsAudioRef.current = audio;
        audio.volume = 1.0;
        audio.onended = () => { setSpeaking(false); URL.revokeObjectURL(url); ttsAudioRef.current = null; resolve(); };
        audio.onerror = () => { setSpeaking(false); URL.revokeObjectURL(url); ttsAudioRef.current = null; resolve(); };
        if (callEndedRef.current) { setSpeaking(false); resolve(); return; }
        audio.play().catch(() => { setSpeaking(false); resolve(); });
      }

      try {
        if (audioB64) {
          const raw = atob(audioB64);
          const arr = new Uint8Array(raw.length);
          for (let i = 0; i < raw.length; i++) arr[i] = raw.charCodeAt(i);
          playBlob(new Blob([arr], { type: "audio/mpeg" }));
          return;
        }

        const resp = await fetch(`${API_BASE}/api/tts`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text }),
        });
        if (!resp.ok) throw new Error("TTS request failed");
        playBlob(await resp.blob());
      } catch (err) {
        console.warn("AI TTS failed, falling back to browser voice:", err);
        fallbackBrowserTTS(text).then(() => { setSpeaking(false); resolve(); });
      }
    });
  }

  function fallbackBrowserTTS(text) {
    return new Promise((resolve) => {
      const synth = window.speechSynthesis;
      synth.cancel();
      const u = new SpeechSynthesisUtterance(text);
      const voices = synth.getVoices();
      const natural = ["Google UK English Female", "Samantha", "Karen", "Google US English"];
      for (const name of natural) {
        const v = voices.find((v) => v.name.includes(name) && v.lang.startsWith("en"));
        if (v) { u.voice = v; break; }
      }
      u.rate = 0.93; u.pitch = 1.08; u.volume = 1.0;
      u.onend = resolve; u.onerror = resolve;
      synth.speak(u);
    });
  }

  const NO_RESPONSE_TIMEOUT = 15000;

  function startListening() {
    if (callEndedRef.current) return;
    stopRecognition();

    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { setError("Speech recognition not supported. Use Chrome or Edge."); return; }

    const rec = new SR();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = "en-US";
    recognitionRef.current = rec;
    listenStateRef.current = "listening";

    rec.onresult = (ev) => {
      if (listenStateRef.current !== "listening" || callEndedRef.current) return;
      let finalText = "";
      let hasInterim = false;
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        if (ev.results[i].isFinal) {
          finalText += ev.results[i][0].transcript;
        } else {
          hasInterim = true;
        }
      }

      if (hasInterim) {
        setUserSpeaking(true);
        if (noResponseTimerRef.current) { clearTimeout(noResponseTimerRef.current); noResponseTimerRef.current = null; }
      }

      finalText = (finalText || "").trim();
      if (!finalText) return;

      const now = Date.now();
      if (finalText === lastDupRef.current.t && now - lastDupRef.current.at < 1500) return;
      lastDupRef.current = { t: finalText, at: now };

      listenStateRef.current = "processing";
      setUserSpeaking(false);
      silenceCountRef.current = 0;
      if (noResponseTimerRef.current) { clearTimeout(noResponseTimerRef.current); noResponseTimerRef.current = null; }
      try { rec.stop(); } catch(e) {}

      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN)
        wsRef.current.send(JSON.stringify({ type: "resident_response", text: finalText }));
    };

    rec.onerror = (ev) => {
      if (ev.error === "no-speech" && listenStateRef.current === "listening" && !callEndedRef.current) {
        try { rec.start(); } catch(e) {}
        return;
      }
      if (ev.error === "aborted" || ev.error === "network") return;
      console.warn("Speech recognition error:", ev.error);
    };

    rec.onend = () => {
      setUserSpeaking(false);
      if (listenStateRef.current === "listening" && !callEndedRef.current) {
        try { rec.start(); } catch(e) {}
      }
    };

    try { rec.start(); } catch(e) { setError("Could not start speech recognition"); }

    noResponseTimerRef.current = setTimeout(() => {
      noResponseTimerRef.current = null;
      if (listenStateRef.current === "listening" && !callEndedRef.current) {
        silenceCountRef.current++;
        const mx = agentConfig.silence_disconnect_count || 3;
        if (silenceCountRef.current >= mx) {
          if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN)
            wsRef.current.send(JSON.stringify({ type: "end_call" }));
        } else {
          stopRecognition();
          if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN)
            wsRef.current.send(JSON.stringify({ type: "resident_response", text: "(no response)" }));
        }
      }
    }, NO_RESPONSE_TIMEOUT);
  }

  function autoConnect() {
    setElapsed(0);
    setError(null);
    setOutcome(null);
    callEndedRef.current = false;
    silenceCountRef.current = 0;

    const ws = new WebSocket(`${WS_BASE}/ws/voice-call/${resident.resident_id}`);
    wsRef.current = ws;

    ws.onopen = () => {
      ws.send(JSON.stringify({ type: "start", voice_mode: "interactive" }));
      timerRef.current = setInterval(() => setElapsed((s) => s + 1), 1000);
    };

    const msgQueue = [];
    let processing = false;

    async function processQueue() {
      if (processing) return;
      processing = true;
      while (msgQueue.length > 0) {
        if (callEndedRef.current) { msgQueue.length = 0; break; }
        const d = msgQueue.shift();
        if (d.type === "call_started") {
          setCallState("active");
        } else if (d.type === "agent_speaking") {
          setCallState("active");
          stopRecognition();
          await speakTTS(d.text, d.audio_b64);
        } else if (d.type === "awaiting_response") {
          setCallState("listening");
          startListening();
        } else if (d.type === "resident_responded") {
          setCallState("active");
        } else if (d.type === "call_complete") {
          callEndedRef.current = true;
          setCallState("ended"); setPhase("ended"); setOutcome(d.conversation);
          stopTTSAudio(); stopRecognition();
          if (timerRef.current) clearInterval(timerRef.current);
        } else if (d.type === "error") {
          callEndedRef.current = true;
          setError(d.message); setCallState("ended"); setPhase("ended");
          stopTTSAudio(); stopRecognition();
          if (timerRef.current) clearInterval(timerRef.current);
        }
      }
      processing = false;
    }

    ws.onmessage = (evt) => {
      const d = JSON.parse(evt.data);
      msgQueue.push(d);
      processQueue();
    };

    ws.onerror = () => {
      callEndedRef.current = true;
      setError("Connection failed"); setCallState("ended"); setPhase("ended");
      stopRecognition();
      if (timerRef.current) clearInterval(timerRef.current);
    };
    ws.onclose = () => {
      if (!callEndedRef.current) {
        callEndedRef.current = true;
        setPhase("ended"); setCallState("ended"); stopRecognition();
      }
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }

  function stopTTSAudio() {
    if (ttsAudioRef.current) {
      ttsAudioRef.current.pause();
      ttsAudioRef.current.currentTime = 0;
      ttsAudioRef.current = null;
    }
    window.speechSynthesis.cancel();
  }

  function endCall() {
    callEndedRef.current = true;
    stopRingtone();
    stopTTSAudio();
    stopRecognition();
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN)
      wsRef.current.send(JSON.stringify({ type: "end_call" }));
    setPhase("ended"); setCallState("ended"); setSpeaking(false); setUserSpeaking(false);
    if (timerRef.current) clearInterval(timerRef.current);
  }

  function toggleMute() { setMuted((m) => !m); }

  const fmt = (s) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  const callerName = "Resident Portal Team";
  const initials = "RP";
  const time = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

  const barClass = userSpeaking ? "listening" : speaking ? "speaking" : "";
  const waveBars = Array.from({ length: 20 }, (_, i) => {
    const base = speaking ? 12 + Math.sin(Date.now() / 200 + i) * 18 : userSpeaking ? 10 + Math.sin(Date.now() / 150 + i) * 14 : 4;
    return React.createElement("div", { key: i, className: `wave-bar ${barClass}`, style: { height: Math.max(4, base) + "px" } });
  });

  const panelRunning = phase !== "ended";

  return React.createElement("div", { className: "phone-sim-overlay" },

    React.createElement("div", { className: "phone-panel-toolbar" },
      React.createElement("div", { className: "phone-panel-toolbar-title" },
        React.createElement("div", { className: `phone-panel-toolbar-dot ${panelRunning ? "" : "off"}` }),
        "Pixel 7 \u2014 RevenueGuard AI"),
      React.createElement("button", { className: "phone-panel-close", onClick: () => { stopRingtone(); if (phase === "active") endCall(); onClose(); }, title: "Close panel" }, "\u2715"),
    ),

    React.createElement("div", { className: "phone-frame" },

      React.createElement("div", { className: "phone-notch" },
        React.createElement("div", { className: "phone-notch-cam" })),

      React.createElement("div", { className: "phone-statusbar" },
        React.createElement("span", null, time),
        React.createElement("span", null, "\uD83D\uDCF6 \uD83D\uDD0B")),

      React.createElement("div", { className: "phone-screen" },

        phase === "ringing" && React.createElement("div", { className: "phone-incoming phone-ringing" },
          React.createElement("div", { className: "phone-caller-avatar" }, initials),
          React.createElement("div", { className: "phone-caller-name" }, callerName),
          React.createElement("div", { className: "phone-caller-info" }, "Incoming voice call"),
          React.createElement("div", { className: "phone-incoming-label" }, "Ringing\u2026"),
          React.createElement("div", { className: "phone-incoming-actions" },
            React.createElement("button", { className: "phone-action-btn phone-decline", onClick: declineCall, title: "Decline" }, "\u2715"),
            React.createElement("button", { className: "phone-action-btn phone-accept", onClick: answerCall, title: "Answer" }, "\u260E"),
          ),
        ),

        phase === "active" && React.createElement("div", { className: "phone-call-active", style: { alignItems: "center", justifyContent: "center" } },
          React.createElement("div", { className: "phone-caller-avatar", style: { width: 80, height: 80, fontSize: 30, marginBottom: 14, animation: speaking ? "ringPulse 2s infinite" : "none",
            background: speaking ? "linear-gradient(135deg, #8b5cf6, #6366f1)" : userSpeaking ? "linear-gradient(135deg, #22c55e, #16a34a)" : "linear-gradient(135deg, #3b82f6, #8b5cf6)" } }, initials),
          React.createElement("div", { className: "phone-call-name", style: { marginBottom: 4 } }, callerName),
          React.createElement("div", { className: "phone-call-timer", style: { fontSize: 40, marginBottom: 8 } }, fmt(elapsed)),

          React.createElement("div", { style: { fontSize: 13, fontWeight: 600, marginBottom: 16, padding: "4px 14px", borderRadius: 999,
            background: speaking ? "rgba(139,92,246,.2)" : userSpeaking ? "rgba(34,197,94,.2)" : callState === "connecting" ? "rgba(255,255,255,.1)" : "rgba(34,197,94,.15)",
            color: speaking ? "#a78bfa" : userSpeaking ? "#22c55e" : callState === "connecting" ? "#94a3b8" : "#22c55e" } },
            callState === "connecting"
              ? React.createElement("span", { style: { display: "flex", alignItems: "center", gap: 6 } }, React.createElement("span", { className: "spinner" }), "Connecting\u2026")
              : speaking ? "\uD83D\uDD0A AI Speaking" : userSpeaking ? "\uD83C\uDF99\uFE0F Listening" : "On Call"),

          React.createElement("div", { className: "phone-waveform", style: { width: "85%", marginBottom: 20 } }, waveBars),

          error && React.createElement("div", { style: { color: "#fca5a5", fontSize: 11, marginBottom: 8 } }, error),

          React.createElement("div", { className: "phone-controls" },
            React.createElement("button", { className: `phone-ctrl-btn phone-ctrl-mute ${muted ? "muted" : ""}`, onClick: toggleMute, title: muted ? "Unmute" : "Mute" }, muted ? "\uD83D\uDD07" : "\uD83C\uDF99"),
            React.createElement("button", { className: "phone-ctrl-btn phone-ctrl-end", onClick: endCall, title: "End Call" }, "\u260E"),
            React.createElement("button", { className: "phone-ctrl-btn phone-ctrl-speaker", title: "Speaker" }, "\uD83D\uDD0A"),
          ),
          React.createElement("div", { className: "headphone-hint" }, "\uD83C\uDFA7 Use headphones for best experience"),
        ),

        phase === "ended" && React.createElement("div", { className: "phone-incoming", style: { justifyContent: "center" } },
          React.createElement("div", { className: "phone-caller-avatar", style: { animation: "none", opacity: .6 } }, initials),
          React.createElement("div", { className: "phone-caller-name" }, "Call Ended"),
          React.createElement("div", { className: "phone-caller-info" }, callerName, " \u2022 ", fmt(elapsed)),
          outcome && React.createElement("div", { style: { marginTop: 12, padding: "6px 16px", borderRadius: 999, fontSize: 13, fontWeight: 600,
            background: outcome.outcome === "paid" ? "rgba(34,197,94,.2)" : outcome.outcome === "asked_for_help" ? "rgba(59,130,246,.2)" : "rgba(255,255,255,.1)",
            color: outcome.outcome === "paid" ? "#22c55e" : outcome.outcome === "asked_for_help" ? "#60a5fa" : "#94a3b8" } },
            "Outcome: ", (outcome.outcome || "").replace(/_/g, " ")),
          error && React.createElement("div", { style: { color: "#fca5a5", fontSize: 12, marginTop: 8 } }, error),
          React.createElement("div", { style: { marginTop: 24 } },
            React.createElement("button", { onClick: onClose, style: { background: "#334155", color: "#fff", padding: "10px 32px", borderRadius: 999, fontSize: 14 } }, "Close")),
        ),
      ),

      React.createElement("div", { className: "phone-bottombar" },
        React.createElement("div", { className: "phone-homebar" })),
    ),
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// CAMPAIGN DASHBOARD — Autonomous Collection Campaign
// ═══════════════════════════════════════════════════════════════════════════

function CampaignDashboard({ residents, onPhoneSim }) {
  const [campaign, setCampaign] = useState(null);
  const [loading, setLoading] = useState(false);
  const [polling, setPolling] = useState(false);
  const pollRef = useRef(null);

  function fetchStatus() {
    return fetch(`${API_BASE}/api/campaign/status`).then(r => r.json()).then(d => { setCampaign(d); return d; });
  }

  useEffect(() => {
    fetchStatus().catch(() => {});
    return () => { if (pollRef.current) clearInterval(pollRef.current); };
  }, []);

  useEffect(() => {
    if (campaign && (campaign.status === "running" || campaign.status === "paused")) {
      if (!pollRef.current) {
        setPolling(true);
        pollRef.current = setInterval(() => { fetchStatus().catch(() => {}); }, 2000);
      }
    } else {
      if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null; setPolling(false); }
    }
  }, [campaign?.status]);

  async function startCampaign() {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/campaign/start`, { method: "POST" });
      setCampaign(await res.json());
    } catch (e) { alert("Failed to start: " + e.message); }
    finally { setLoading(false); }
  }

  async function action(act) {
    try {
      const res = await fetch(`${API_BASE}/api/campaign/${act}`, { method: "POST" });
      setCampaign(await res.json());
    } catch (e) { alert("Failed: " + e.message); }
  }

  const s = campaign?.stats || {};
  const isRunning = campaign?.status === "running";
  const isPaused = campaign?.status === "paused";
  const isCompleted = campaign?.status === "completed";
  const isIdle = !campaign || campaign.status === "idle";

  const pct = s.total ? Math.round((s.completed / s.total) * 100) : 0;
  const recoveryPct = s.total_delinquent ? Math.round((s.dollars_recovered / s.total_delinquent) * 100) : 0;

  const delq = residents.filter(r => r.days_late > 0 && r.balance_due > 0);
  const totalDelinquent = delq.reduce((sum, r) => sum + r.balance_due, 0);

  const outcomeColors = { paid: "#22c55e", payment_plan: "#3b82f6", no_answer: "#f59e0b", refused: "#ef4444", callback: "#8b5cf6" };

  return React.createElement("div", null,

    isIdle && React.createElement("div", { style: { textAlign: "center", padding: "40px 20px" } },
      React.createElement("div", { style: { fontSize: 48, marginBottom: 12 } }, "\uD83D\uDE80"),
      React.createElement("div", { style: { fontSize: 22, fontWeight: 700, color: "#1e293b", marginBottom: 8 } }, "AI Collection Campaign"),
      React.createElement("div", { style: { color: "#64748b", fontSize: 14, maxWidth: 500, margin: "0 auto 24px" } },
        "Launch an autonomous campaign to contact all ", delq.length, " delinquent residents ($",
        totalDelinquent.toLocaleString(), " outstanding). The AI will prioritize by risk, choose the best channel (call/SMS/email), and adapt based on each response."),

      React.createElement("div", { style: { display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12, maxWidth: 500, margin: "0 auto 24px" } },
        React.createElement("div", { className: "kpi-card" }, React.createElement("div", { className: "kpi-value", style: { color: "#dc2626" } }, delq.length), React.createElement("div", { className: "kpi-label" }, "Delinquent")),
        React.createElement("div", { className: "kpi-card" }, React.createElement("div", { className: "kpi-value", style: { color: "#dc2626" } }, "$", totalDelinquent.toLocaleString()), React.createElement("div", { className: "kpi-label" }, "Total Owed")),
        React.createElement("div", { className: "kpi-card" }, React.createElement("div", { className: "kpi-value", style: { color: "#3b82f6" } }, "AI"), React.createElement("div", { className: "kpi-label" }, "Fully Autonomous")),
      ),

      React.createElement("button", {
        onClick: startCampaign, disabled: loading || delq.length === 0,
        style: { background: "linear-gradient(135deg, #22c55e, #16a34a)", color: "#fff", border: "none",
          padding: "14px 40px", borderRadius: 12, fontSize: 16, fontWeight: 700, cursor: "pointer",
          boxShadow: "0 4px 20px rgba(34,197,94,.4)", transition: "transform .12s",
        }
      }, loading
        ? React.createElement("span", { style: { display: "flex", alignItems: "center", gap: 8 } }, React.createElement("span", { className: "spinner" }), "Starting Campaign\u2026")
        : "\uD83D\uDCDE Start AI Collection Campaign"),
      React.createElement("div", { style: { color: "#94a3b8", fontSize: 12, marginTop: 10 } }, "One click \u2014 AI handles everything autonomously"),
    ),

    (isRunning || isPaused) && React.createElement("div", null,
      React.createElement("div", { style: { display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 } },
        React.createElement("div", null,
          React.createElement("div", { style: { fontSize: 18, fontWeight: 700, color: "#1e293b" } }, "\uD83D\uDE80 Campaign In Progress"),
          React.createElement("div", { style: { fontSize: 12, color: "#64748b" } }, campaign.campaign_id, " \u2022 Started ", new Date(campaign.started_at).toLocaleTimeString()),
        ),
        React.createElement("div", { style: { display: "flex", gap: 8 } },
          isRunning && React.createElement("button", { className: "btn-secondary btn-sm", onClick: () => action("pause") }, "\u23F8 Pause"),
          isPaused && React.createElement("button", { className: "btn-primary btn-sm", onClick: () => action("resume") }, "\u25B6 Resume"),
          React.createElement("button", { className: "btn-danger btn-sm", onClick: () => action("stop") }, "\u25A0 Stop"),
        ),
      ),

      React.createElement("div", { style: { background: "#f8fafc", borderRadius: 12, padding: 16, marginBottom: 16, border: "1px solid #e2e8f0" } },
        React.createElement("div", { style: { display: "flex", justifyContent: "space-between", marginBottom: 8 } },
          React.createElement("span", { style: { fontWeight: 600, fontSize: 13 } }, s.completed, " / ", s.total, " residents contacted"),
          React.createElement("span", { style: { fontWeight: 700, fontSize: 13, color: "#22c55e" } }, pct, "%"),
        ),
        React.createElement("div", { style: { background: "#e2e8f0", borderRadius: 999, height: 12, overflow: "hidden" } },
          React.createElement("div", { style: { width: pct + "%", height: "100%", borderRadius: 999, transition: "width .5s ease",
            background: "linear-gradient(90deg, #22c55e, #16a34a)", boxShadow: isRunning ? "0 0 12px rgba(34,197,94,.5)" : "none" } }),
        ),
        campaign.current_resident && React.createElement("div", { style: { marginTop: 10, display: "flex", alignItems: "center", gap: 8, fontSize: 13 } },
          React.createElement("div", { style: { width: 10, height: 10, borderRadius: "50%", background: "#3b82f6", animation: "pulse 1s infinite" } }),
          React.createElement("span", { style: { fontWeight: 600 } }, "Now calling: "),
          React.createElement("span", null, campaign.current_resident.name),
          React.createElement("span", { style: { color: "#64748b" } }, " \u2022 $", campaign.current_resident.balance_due, " \u2022 ", campaign.current_resident.channel.toUpperCase()),
        ),
        isPaused && React.createElement("div", { style: { marginTop: 8, color: "#f59e0b", fontWeight: 600, fontSize: 13 } }, "\u23F8 Campaign paused \u2014 click Resume to continue"),
      ),

      React.createElement("div", { className: "kpi-row", style: { marginBottom: 16 } },
        [
          ["\uD83D\uDCB0 Recovered", "$" + (s.dollars_recovered || 0).toLocaleString(), "#22c55e"],
          ["\u2705 Paid", s.paid || 0, "#22c55e"],
          ["\uD83D\uDCC4 Payment Plan", s.payment_plan || 0, "#3b82f6"],
          ["\uD83D\uDCF5 No Answer", s.no_answer || 0, "#f59e0b"],
          ["\u274C Refused", s.refused || 0, "#ef4444"],
          ["\uD83D\uDD04 Callback", s.callback || 0, "#8b5cf6"],
        ].map(([label, val, color], i) => React.createElement("div", { key: i, className: "kpi-card", style: { borderLeft: `3px solid ${color}` } },
          React.createElement("div", { className: "kpi-value", style: { color } }, val),
          React.createElement("div", { className: "kpi-label" }, label),
        )),
      ),

      React.createElement("div", { style: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginBottom: 16 } },
        React.createElement("div", { className: "kpi-card", style: { textAlign: "center" } },
          React.createElement("div", { style: { fontSize: 32, fontWeight: 800, color: "#22c55e" } }, recoveryPct, "%"),
          React.createElement("div", { className: "kpi-label" }, "Recovery Rate"),
          React.createElement("div", { style: { fontSize: 11, color: "#94a3b8" } }, "$", (s.dollars_recovered || 0).toLocaleString(), " of $", (s.total_delinquent || 0).toLocaleString()),
        ),
        React.createElement("div", { className: "kpi-card", style: { textAlign: "center" } },
          React.createElement("div", { style: { fontSize: 32, fontWeight: 800, color: "#3b82f6" } }, s.total - s.completed),
          React.createElement("div", { className: "kpi-label" }, "Remaining in Queue"),
          React.createElement("div", { style: { fontSize: 11, color: "#94a3b8" } }, campaign.queue_remaining, " residents left to contact"),
        ),
      ),

      (campaign.results && campaign.results.length > 0) && React.createElement("div", { className: "data-table-wrapper" },
        React.createElement("div", { className: "data-table-title" }, "Call Results"),
        React.createElement("table", { className: "data-table" },
          React.createElement("thead", null, React.createElement("tr", null,
            ["Name", "Unit", "Balance", "Channel", "Outcome", "Turns"].map(h => React.createElement("th", { key: h }, h)))),
          React.createElement("tbody", null,
            campaign.results.slice().reverse().map((r, i) => {
              const oColor = outcomeColors[r.outcome] || "#94a3b8";
              return React.createElement("tr", { key: i },
                React.createElement("td", { style: { fontWeight: 600 } }, r.name),
                React.createElement("td", null, r.unit),
                React.createElement("td", { style: { color: "#dc2626", fontWeight: 600 } }, "$", r.balance_due),
                React.createElement("td", null, React.createElement("span", { style: { padding: "2px 8px", borderRadius: 999, fontSize: 11, fontWeight: 600,
                  background: r.channel === "phone" ? "#eff6ff" : r.channel === "sms" ? "#f0fdf4" : "#fef3c7",
                  color: r.channel === "phone" ? "#3b82f6" : r.channel === "sms" ? "#22c55e" : "#f59e0b" } }, r.channel.toUpperCase())),
                React.createElement("td", null, React.createElement("span", { style: { padding: "2px 10px", borderRadius: 999, fontSize: 11, fontWeight: 600,
                  background: oColor + "22", color: oColor } }, (r.outcome || "").replace(/_/g, " "))),
                React.createElement("td", null, r.turns),
              );
            }),
          ),
        ),
      ),

      (campaign.follow_ups && campaign.follow_ups.length > 0) && React.createElement("div", { className: "data-table-wrapper", style: { marginTop: 16 } },
        React.createElement("div", { className: "data-table-title" }, "\uD83D\uDD04 Scheduled Follow-ups"),
        React.createElement("table", { className: "data-table" },
          React.createElement("thead", null, React.createElement("tr", null,
            ["Name", "Balance", "Reason", "Next Channel", "Follow-up At"].map(h => React.createElement("th", { key: h }, h)))),
          React.createElement("tbody", null,
            campaign.follow_ups.map((f, i) => React.createElement("tr", { key: i },
              React.createElement("td", { style: { fontWeight: 600 } }, f.name),
              React.createElement("td", { style: { color: "#dc2626" } }, "$", f.balance_due),
              React.createElement("td", null, f.reason.replace(/_/g, " ")),
              React.createElement("td", null, f.channel.toUpperCase()),
              React.createElement("td", { style: { fontSize: 12 } }, new Date(f.follow_up_at).toLocaleString()),
            )),
          ),
        ),
      ),
    ),

    isCompleted && React.createElement("div", null,
      React.createElement("div", { style: { textAlign: "center", padding: "20px 0", marginBottom: 16 } },
        React.createElement("div", { style: { fontSize: 48, marginBottom: 8 } }, s.paid > 0 ? "\uD83C\uDF89" : "\u2705"),
        React.createElement("div", { style: { fontSize: 22, fontWeight: 700, color: "#1e293b", marginBottom: 4 } }, "Campaign Complete"),
        React.createElement("div", { style: { color: "#64748b", fontSize: 14 } }, "Contacted ", s.completed, " of ", s.total, " residents \u2022 Recovered $", (s.dollars_recovered || 0).toLocaleString()),
      ),

      React.createElement("div", { className: "kpi-row", style: { marginBottom: 16 } },
        [
          ["\uD83D\uDCB0 Total Recovered", "$" + (s.dollars_recovered || 0).toLocaleString(), "#22c55e"],
          ["\u2705 Paid", s.paid || 0, "#22c55e"],
          ["\uD83D\uDCC4 Payment Plan", s.payment_plan || 0, "#3b82f6"],
          ["\uD83D\uDCF5 No Answer", s.no_answer || 0, "#f59e0b"],
          ["\u274C Refused", s.refused || 0, "#ef4444"],
          ["Recovery Rate", recoveryPct + "%", "#22c55e"],
        ].map(([label, val, color], i) => React.createElement("div", { key: i, className: "kpi-card", style: { borderLeft: `3px solid ${color}` } },
          React.createElement("div", { className: "kpi-value", style: { color } }, val),
          React.createElement("div", { className: "kpi-label" }, label),
        )),
      ),

      (campaign.results && campaign.results.length > 0) && React.createElement("div", { className: "data-table-wrapper" },
        React.createElement("div", { className: "data-table-title" }, "All Results"),
        React.createElement("table", { className: "data-table" },
          React.createElement("thead", null, React.createElement("tr", null,
            ["Name", "Unit", "Balance", "Days Late", "Channel", "Outcome", "Turns"].map(h => React.createElement("th", { key: h }, h)))),
          React.createElement("tbody", null,
            campaign.results.map((r, i) => {
              const oColor = outcomeColors[r.outcome] || "#94a3b8";
              return React.createElement("tr", { key: i },
                React.createElement("td", { style: { fontWeight: 600 } }, r.name),
                React.createElement("td", null, r.unit),
                React.createElement("td", { style: { color: "#dc2626", fontWeight: 600 } }, "$", r.balance_due),
                React.createElement("td", null, r.days_late),
                React.createElement("td", null, React.createElement("span", { style: { padding: "2px 8px", borderRadius: 999, fontSize: 11, fontWeight: 600,
                  background: r.channel === "phone" ? "#eff6ff" : r.channel === "sms" ? "#f0fdf4" : "#fef3c7",
                  color: r.channel === "phone" ? "#3b82f6" : r.channel === "sms" ? "#22c55e" : "#f59e0b" } }, r.channel.toUpperCase())),
                React.createElement("td", null, React.createElement("span", { style: { padding: "2px 10px", borderRadius: 999, fontSize: 11, fontWeight: 600,
                  background: oColor + "22", color: oColor } }, (r.outcome || "").replace(/_/g, " "))),
                React.createElement("td", null, r.turns),
              );
            }),
          ),
        ),
      ),

      (campaign.follow_ups && campaign.follow_ups.length > 0) && React.createElement("div", { className: "data-table-wrapper", style: { marginTop: 16 } },
        React.createElement("div", { className: "data-table-title" }, "\uD83D\uDD04 Scheduled Follow-ups"),
        React.createElement("table", { className: "data-table" },
          React.createElement("thead", null, React.createElement("tr", null,
            ["Name", "Balance", "Reason", "Next Channel", "Follow-up At"].map(h => React.createElement("th", { key: h }, h)))),
          React.createElement("tbody", null,
            campaign.follow_ups.map((f, i) => React.createElement("tr", { key: i },
              React.createElement("td", { style: { fontWeight: 600 } }, f.name),
              React.createElement("td", { style: { color: "#dc2626" } }, "$", f.balance_due),
              React.createElement("td", null, f.reason.replace(/_/g, " ")),
              React.createElement("td", null, f.channel.toUpperCase()),
              React.createElement("td", { style: { fontSize: 12 } }, new Date(f.follow_up_at).toLocaleString()),
            )),
          ),
        ),
      ),

      React.createElement("div", { style: { textAlign: "center", marginTop: 20 } },
        React.createElement("button", {
          onClick: startCampaign, disabled: loading,
          style: { background: "linear-gradient(135deg, #22c55e, #16a34a)", color: "#fff", border: "none",
            padding: "12px 32px", borderRadius: 10, fontSize: 14, fontWeight: 700, cursor: "pointer" }
        }, "\uD83D\uDD04 Run Another Campaign"),
      ),
    ),
  );
}


// ═══════════════════════════════════════════════════════════════════════════
// SETUP → RESIDENT PORTAL (RevenueGuard AI embedded)
// ═══════════════════════════════════════════════════════════════════════════

function SetupResidentPortal({ residents, callLog, scanning, scanResult, singleLoading, singleTrace, onAutoScan, onRunSingle, onVoiceCall, onPhoneSim, onHistory, wsStatus, liveEvents, activeCalls }) {
  const [rgTab, setRgTab] = useState("campaign");
  const feedRef = useRef(null);
  const rgTabs = [
    { id: "campaign", label: "\uD83D\uDE80 Campaign" }, { id: "delinquent", label: "Delinquent" }, { id: "autoscan", label: "Auto Scan" },
    { id: "calllog", label: "Call Log" }, { id: "conversations", label: "Conversations" },
    { id: "livefeed", label: "\u26A1 Live Feed" }, { id: "settings", label: "\u2699\uFE0F Settings" },
  ];

  useEffect(() => { if (feedRef.current) feedRef.current.scrollTop = 0; }, [callLog]);

  const risk = (r) => r.days_late >= 20 ? "high" : r.days_late >= 8 ? "medium" : "low";
  const delq = residents.filter((r) => r.days_late > 0);

  const wsColor = wsStatus === "connected" ? "#22c55e" : wsStatus === "error" ? "#ef4444" : "#f59e0b";
  const wsLabel = wsStatus === "connected" ? "Socket Connected" : wsStatus === "error" ? "Socket Error" : "Reconnecting\u2026";

  return React.createElement("div", null,
    React.createElement("div", { className: "rg-embed-header" },
      React.createElement("div", null,
        React.createElement("div", { className: "rg-embed-logo" }, "Revenue", React.createElement("span", null, "Guard"), " AI"),
        React.createElement("div", { style: { color: "#94a3b8", fontSize: 12, marginTop: 2 } }, "Autonomous Payment Recovery \u2014 Auto-detect, Reason, Call, Adapt"),
      ),
      React.createElement("div", { style: { display: "flex", alignItems: "center", gap: 12 } },
        activeCalls.length > 0 && React.createElement("div", { style: { display: "flex", alignItems: "center", gap: 6, background: "rgba(34,197,94,.15)", padding: "4px 12px", borderRadius: 999, fontSize: 11, fontWeight: 600, color: "#22c55e" } },
          React.createElement("div", { style: { width: 8, height: 8, borderRadius: "50%", background: "#22c55e", animation: "pulse 1s infinite" } }),
          activeCalls.length, " active call", activeCalls.length > 1 ? "s" : "",
        ),
        React.createElement("div", { className: "rg-embed-status" },
          React.createElement("div", { style: { width: 8, height: 8, borderRadius: "50%", background: wsColor, animation: wsStatus === "connected" ? "none" : "pulse 1.5s infinite" } }),
          React.createElement("div", { style: { background: wsColor + "22", color: wsColor, fontSize: 11, fontWeight: 600, padding: "4px 10px", borderRadius: 999 } }, wsLabel),
        ),
      ),
    ),

    activeCalls.length > 0 && React.createElement("div", { style: { marginBottom: 12 } },
      activeCalls.map((c) =>
        React.createElement("div", { key: c.id, style: { display: "flex", alignItems: "center", gap: 10, background: "#eff6ff", border: "1px solid #bfdbfe", borderRadius: 8, padding: "10px 16px", marginBottom: 6 } },
          React.createElement("div", { style: { width: 10, height: 10, borderRadius: "50%", background: "#3b82f6", animation: "pulse 1s infinite" } }),
          React.createElement("div", null,
            React.createElement("b", { style: { fontSize: 13 } }, "\uD83D\uDCDE Active Call: ", c.name),
            React.createElement("div", { style: { fontSize: 11, color: "#64748b" } }, "Mode: ", c.mode, " | ID: ", c.id, " | Started ", Math.round((Date.now() - c.startedAt) / 1000), "s ago"),
          ),
        )
      ),
    ),

    React.createElement("div", { className: "ent-subnav", style: { margin: "0 0 14px", borderRadius: 6, border: "1px solid #e2e8f0" } },
      rgTabs.map((t) => React.createElement("div", { key: t.id, className: `ent-subnav-item ${rgTab === t.id ? "active" : ""}`, onClick: () => setRgTab(t.id) }, t.label))),

    rgTab === "campaign" && React.createElement(CampaignDashboard, { residents: residents, onPhoneSim: onPhoneSim }),

    rgTab === "delinquent" && React.createElement(SimpleTable, { title: "Delinquent Residents", count: delq.length + " residents",
      headers: ["Name", "Unit", "Balance", "Days Late", "Risk", "Channel", "Actions"],
      rows: delq.map((r) => React.createElement("tr", { key: r.resident_id },
        React.createElement("td", { style: { fontWeight: 600 } }, r.name), React.createElement("td", null, r.unit),
        React.createElement("td", { style: { color: "#dc2626", fontWeight: 600 } }, "$", r.balance_due), React.createElement("td", null, r.days_late),
        React.createElement("td", null, React.createElement("span", { className: `risk ${risk(r)}` }, risk(r))), React.createElement("td", null, r.preferred_channel),
        React.createElement("td", { style: { whiteSpace: "nowrap" } },
          React.createElement("button", { className: "btn-success btn-sm", style: { marginRight: 4 }, onClick: () => onPhoneSim(r), title: "Start AI voice call" }, "\uD83D\uDCDE Call"),
          React.createElement("button", { className: "btn-primary btn-sm", style: { marginRight: 4 }, onClick: () => onRunSingle(r.resident_id), disabled: !!singleLoading },
            singleLoading === r.resident_id
              ? React.createElement("span", { style: { display: "flex", alignItems: "center", gap: 6 } }, React.createElement("span", { className: "spinner" }), "Thinking\u2026")
              : "\uD83E\uDD16 Run Agent"),
          React.createElement("button", { className: "btn-secondary btn-sm", onClick: () => onHistory(r) }, "History")))) }),

    rgTab === "autoscan" && React.createElement("div", null,
      React.createElement("div", { style: { marginBottom: 14, display: "flex", alignItems: "center", gap: 12 } },
        React.createElement("button", { className: "btn-danger", onClick: onAutoScan, disabled: scanning, style: { padding: "9px 22px", fontSize: 13 } },
          scanning
            ? React.createElement("span", { style: { display: "flex", alignItems: "center", gap: 8 } }, React.createElement("span", { className: "spinner" }), "Scanning\u2026")
            : "\uD83D\uDE80 Run Auto Recovery"),
        scanning && React.createElement("span", { className: "small" }, "AI is analyzing all delinquent residents\u2026")),
      scanning && React.createElement("div", { className: "loading-bar", style: { marginBottom: 14 } }),
      scanResult && !scanResult.error && React.createElement("div", null,
        React.createElement("div", { className: "kpi-row" },
          [["Scanned", scanResult.total_residents], ["Delinquent", scanResult.delinquent_count], ["Actions", scanResult.actions_taken], ["Calls", scanResult.calls_made]]
            .map(([l, v], i) => React.createElement("div", { key: i, className: "kpi-card" }, React.createElement("div", { className: "kpi-label" }, l), React.createElement("div", { className: "kpi-value" }, v)))),
        React.createElement(SimpleTable, { title: "Scan Results", count: null,
          headers: ["Name", "Phone", "Balance", "Days Late", "Risk", "Strategy", "Outcome", "Turns"],
          rows: scanResult.results.map((r, i) => React.createElement("tr", { key: i },
            React.createElement("td", { style: { fontWeight: 600 } }, r.name), React.createElement("td", null, r.phone), React.createElement("td", null, "$", r.balance_due),
            React.createElement("td", null, r.days_late), React.createElement("td", null, React.createElement("span", { className: `risk ${r.risk_level}` }, r.risk_level)),
            React.createElement("td", null, r.chosen_action.replace(/_/g, " ")),
            React.createElement("td", null, React.createElement(Badge, { type: r.simulation_outcome === "paid" ? "green" : r.simulation_outcome === "ignored" ? "yellow" : "blue" }, r.simulation_outcome)),
            React.createElement("td", null, r.turns))) })),
      scanResult && scanResult.error && React.createElement("div", { className: "voice-error", style: { margin: 0 } }, "Error: ", scanResult.error),
      singleTrace && !singleTrace.error && React.createElement(SimpleTable, { title: "Agent Trace: " + singleTrace.resident_name, count: null,
        headers: ["Turn", "Risk", "Action", "Channel", "Contact", "Status", "Response"],
        rows: singleTrace.run_trace.map((t, i) => React.createElement("tr", { key: i },
          React.createElement("td", null, t.turn), React.createElement("td", null, React.createElement("span", { className: `risk ${t.decision.risk_level}` }, t.decision.risk_level)),
          React.createElement("td", null, t.decision.chosen_action.replace(/_/g, " ")), React.createElement("td", null, t.call.channel.toUpperCase()),
          React.createElement("td", null, t.call.contact), React.createElement("td", null, t.call.status),
          React.createElement("td", null, React.createElement(Badge, { type: t.simulation_feedback.response === "paid" ? "green" : t.simulation_feedback.response === "ignored" ? "yellow" : "red" }, t.simulation_feedback.response.replace(/_/g, " "))))) })),

    rgTab === "calllog" && (callLog.length === 0
      ? React.createElement("div", { style: { padding: 40, textAlign: "center", color: "#94a3b8" } }, "No calls yet. Run auto recovery or click a resident.")
      : React.createElement(SimpleTable, { title: "Live Activity Feed", count: callLog.length + " entries",
        headers: ["Resident", "Call ID", "Channel", "Contact", "Status", "Action", "Preview"],
        rows: callLog.map((c, i) => React.createElement("tr", { key: i },
          React.createElement("td", { style: { fontWeight: 600 } }, React.createElement(StatusDot, { status: c.status }), c.resident_name),
          React.createElement("td", { className: "small" }, c.call_id), React.createElement("td", null, c.channel.toUpperCase()), React.createElement("td", null, c.contact),
          React.createElement("td", null, React.createElement(Badge, { type: c.status === "connected" ? "green" : c.status === "voicemail" ? "yellow" : "blue" }, c.status)),
          React.createElement("td", null, c.action.replace(/_/g, " ")),
          React.createElement("td", { className: "small", style: { maxWidth: 180, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, c.message_preview))) })),

    rgTab === "conversations" && React.createElement("div", { className: "data-table-wrapper" },
      React.createElement("div", { className: "data-table-title" }, "Conversation Lookup"),
      React.createElement("div", { style: { padding: 16 } },
        React.createElement("div", { className: "small", style: { marginBottom: 10 } }, "Click a resident to view their AI conversations."),
        React.createElement("div", { style: { display: "flex", flexWrap: "wrap", gap: 6 } },
          delq.map((r) => React.createElement("button", { key: r.resident_id, className: "btn-secondary btn-sm", onClick: () => onHistory(r) }, r.name))))),

    rgTab === "livefeed" && React.createElement("div", null,
      React.createElement("div", { style: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, marginBottom: 14 } },
        React.createElement("div", { className: "kpi-card" },
          React.createElement("div", { className: "kpi-label" }, "WebSocket Status"),
          React.createElement("div", { style: { display: "flex", alignItems: "center", gap: 8 } },
            React.createElement("div", { style: { width: 12, height: 12, borderRadius: "50%", background: wsColor } }),
            React.createElement("div", { className: "kpi-value", style: { fontSize: 18 } }, wsStatus)),
          React.createElement("div", { className: "kpi-sub" }, "Real-time event push via ws://", window.location.host, "/ws/events"),
        ),
        React.createElement("div", { className: "kpi-card" },
          React.createElement("div", { className: "kpi-label" }, "Live Events Received"),
          React.createElement("div", { className: "kpi-value" }, liveEvents.length),
          React.createElement("div", { className: "kpi-sub" }, "Events auto-pushed from backend socket"),
        ),
      ),
      React.createElement("div", { className: "data-table-wrapper" },
        React.createElement("div", { className: "data-table-title" }, "Real-Time Event Stream",
          React.createElement("span", { style: { display: "flex", alignItems: "center", gap: 6 } },
            React.createElement("span", { style: { width: 8, height: 8, borderRadius: "50%", background: wsColor, display: "inline-block", animation: wsStatus === "connected" ? "pulse 2s infinite" : "none" } }),
            React.createElement("span", { className: "small" }, wsStatus === "connected" ? "Listening" : "Disconnected"))),
        liveEvents.length === 0
          ? React.createElement("div", { style: { padding: 40, textAlign: "center", color: "#94a3b8" } },
            "No events yet. Run Auto Recovery, AI Call, or Run Agent to see real-time events pushed via WebSocket.")
          : React.createElement("table", { className: "data-table" },
            React.createElement("thead", null, React.createElement("tr", null,
              ["Event", "Detail", "Time"].map((h) => React.createElement("th", { key: h }, h)))),
            React.createElement("tbody", null,
              liveEvents.map((ev, i) => {
                let detail = "";
                let evName = ev.event || "unknown";
                if (ev.event === "call_placed" && ev.call) detail = ev.call.resident_name + " \u2014 " + ev.call.channel.toUpperCase() + " \u2014 " + ev.call.status;
                else if (ev.event === "voice_call_started") detail = ev.resident_name + " \u2014 " + ev.voice_mode + " mode";
                else if (ev.event === "voice_call_complete") detail = ev.resident_name + " \u2014 outcome: " + (ev.outcome || "").replace(/_/g, " ") + " \u2014 " + ev.total_turns + " turns";
                else if (ev.event === "scan_complete") detail = ev.delinquent_count + " delinquent, " + ev.calls_made + " calls made";
                else detail = JSON.stringify(ev).slice(0, 80);

                const evColor = ev.event === "voice_call_started" ? "blue" : ev.event === "voice_call_complete" ? "green" : ev.event === "call_placed" ? "yellow" : ev.event === "scan_complete" ? "purple" : "gray";
                const ago = ev._ts ? Math.round((Date.now() - ev._ts) / 1000) + "s ago" : "";
                return React.createElement("tr", { key: i },
                  React.createElement("td", null, React.createElement(Badge, { type: evColor }, evName.replace(/_/g, " "))),
                  React.createElement("td", null, detail),
                  React.createElement("td", { className: "small" }, ago));
              }))),
      ),
    ),

    rgTab === "settings" && React.createElement(AgentSettings, null),
  );
}

function AgentSettings() {
  const [config, setConfig] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    fetch(`${API_BASE}/api/config`).then(r => r.json()).then(setConfig).catch(e => setError(e.message));
  }, []);

  function handleSave() {
    setSaving(true); setSaved(false); setError(null);
    fetch(`${API_BASE}/api/config`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(config) })
      .then(r => r.json())
      .then(d => { setConfig(d.config); setSaved(true); setTimeout(() => setSaved(false), 3000); })
      .catch(e => setError(e.message))
      .finally(() => setSaving(false));
  }

  function upd(key, val) { setConfig(prev => ({ ...prev, [key]: val })); }

  if (!config) return React.createElement("div", { style: { padding: 40, textAlign: "center" } },
    React.createElement("span", { className: "spinner spinner-lg" }), " Loading configuration\u2026");

  const fieldStyle = { display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 0", borderBottom: "1px solid #f1f5f9" };
  const labelStyle = { fontWeight: 600, fontSize: 13, color: "#334155" };
  const descStyle = { fontSize: 11, color: "#94a3b8", marginTop: 2 };
  const inputStyle = { border: "1px solid #cbd5e1", borderRadius: 6, padding: "6px 10px", fontSize: 13, width: 180, background: "#fff" };
  const selectStyle = { ...inputStyle, width: 190 };
  const numStyle = { ...inputStyle, width: 80, textAlign: "center" };

  return React.createElement("div", { className: "data-table-wrapper" },
    React.createElement("div", { className: "data-table-title" }, "\u2699\uFE0F Agent Configuration",
      React.createElement("div", { style: { display: "flex", gap: 8, alignItems: "center" } },
        saved && React.createElement("span", { style: { color: "#22c55e", fontSize: 12, fontWeight: 600 } }, "\u2713 Saved"),
        error && React.createElement("span", { style: { color: "#ef4444", fontSize: 12 } }, error),
        React.createElement("button", { className: "btn-primary btn-sm", onClick: handleSave, disabled: saving },
          saving ? React.createElement("span", { style: { display: "flex", alignItems: "center", gap: 6 } }, React.createElement("span", { className: "spinner" }), "Saving\u2026") : "Save Changes"))),

    React.createElement("div", { style: { padding: "4px 20px 20px" } },

      React.createElement("div", { style: { fontSize: 14, fontWeight: 700, color: "#1e293b", margin: "16px 0 8px", padding: "6px 0", borderBottom: "2px solid #3b82f6" } }, "\uD83D\uDCCA Delinquency Detection"),

      React.createElement("div", { style: fieldStyle },
        React.createElement("div", null,
          React.createElement("div", { style: labelStyle }, "Minimum Days Late"),
          React.createElement("div", { style: descStyle }, "Only scan residents with this many or more days overdue")),
        React.createElement("input", { type: "number", style: numStyle, min: 0, max: 90, value: config.min_days_late,
          onChange: e => upd("min_days_late", parseInt(e.target.value) || 0) })),

      React.createElement("div", { style: fieldStyle },
        React.createElement("div", null,
          React.createElement("div", { style: labelStyle }, "Auto-Scan Iterations"),
          React.createElement("div", { style: descStyle }, "How many agent turns per resident during auto-recovery")),
        React.createElement("input", { type: "number", style: numStyle, min: 1, max: 10, value: config.auto_scan_iterations,
          onChange: e => upd("auto_scan_iterations", parseInt(e.target.value) || 1) })),

      React.createElement("div", { style: fieldStyle },
        React.createElement("div", null,
          React.createElement("div", { style: labelStyle }, "High Risk Threshold (days)"),
          React.createElement("div", { style: descStyle }, "Days late before a resident is flagged as high risk")),
        React.createElement("input", { type: "number", style: numStyle, min: 1, max: 90, value: (config.risk_thresholds || {}).high || 20,
          onChange: e => upd("risk_thresholds", { ...config.risk_thresholds, high: parseInt(e.target.value) || 20 }) })),

      React.createElement("div", { style: fieldStyle },
        React.createElement("div", null,
          React.createElement("div", { style: labelStyle }, "Medium Risk Threshold (days)"),
          React.createElement("div", { style: descStyle }, "Days late before a resident is flagged as medium risk")),
        React.createElement("input", { type: "number", style: numStyle, min: 1, max: 90, value: (config.risk_thresholds || {}).medium || 8,
          onChange: e => upd("risk_thresholds", { ...config.risk_thresholds, medium: parseInt(e.target.value) || 8 }) })),

      React.createElement("div", { style: { fontSize: 14, fontWeight: 700, color: "#1e293b", margin: "20px 0 8px", padding: "6px 0", borderBottom: "2px solid #8b5cf6" } }, "\uD83D\uDCDE Voice Call Settings"),

      React.createElement("div", { style: fieldStyle },
        React.createElement("div", null,
          React.createElement("div", { style: labelStyle }, "Voice Model"),
          React.createElement("div", { style: descStyle }, "OpenAI TTS model for AI voice generation")),
        React.createElement("select", { style: selectStyle, value: config.voice_model,
          onChange: e => upd("voice_model", e.target.value) },
          React.createElement("option", { value: "tts-1" }, "tts-1 (Fast)"),
          React.createElement("option", { value: "tts-1-hd" }, "tts-1-hd (High Quality)"))),

      React.createElement("div", { style: fieldStyle },
        React.createElement("div", null,
          React.createElement("div", { style: labelStyle }, "Voice"),
          React.createElement("div", { style: descStyle }, "AI voice character for phone calls")),
        React.createElement("select", { style: selectStyle, value: config.voice_name,
          onChange: e => upd("voice_name", e.target.value) },
          React.createElement("option", { value: "nova" }, "Nova (Female, warm)"),
          React.createElement("option", { value: "alloy" }, "Alloy (Neutral)"),
          React.createElement("option", { value: "echo" }, "Echo (Male)"),
          React.createElement("option", { value: "fable" }, "Fable (British)"),
          React.createElement("option", { value: "onyx" }, "Onyx (Male, deep)"),
          React.createElement("option", { value: "shimmer" }, "Shimmer (Female, bright)"))),

      React.createElement("div", { style: fieldStyle },
        React.createElement("div", null,
          React.createElement("div", { style: labelStyle }, "Voice Speed"),
          React.createElement("div", { style: descStyle }, "Playback speed (0.5 = slow, 1.0 = normal, 2.0 = fast)")),
        React.createElement("div", { style: { display: "flex", alignItems: "center", gap: 8 } },
          React.createElement("input", { type: "range", min: 0.5, max: 2.0, step: 0.05, value: config.voice_speed,
            onChange: e => upd("voice_speed", parseFloat(e.target.value)), style: { width: 120 } }),
          React.createElement("span", { style: { fontSize: 13, fontWeight: 600, color: "#334155", minWidth: 36 } }, config.voice_speed.toFixed(2)))),

      React.createElement("div", { style: fieldStyle },
        React.createElement("div", null,
          React.createElement("div", { style: labelStyle }, "Max Call Turns"),
          React.createElement("div", { style: descStyle }, "Maximum back-and-forth exchanges per voice call")),
        React.createElement("input", { type: "number", style: numStyle, min: 2, max: 20, value: config.max_call_turns,
          onChange: e => upd("max_call_turns", parseInt(e.target.value) || 10) })),

      React.createElement("div", { style: fieldStyle },
        React.createElement("div", null,
          React.createElement("div", { style: labelStyle }, "Call Mode"),
          React.createElement("div", { style: descStyle }, "Interactive = real mic input, Script = simulated responses")),
        React.createElement("select", { style: selectStyle, value: config.call_mode,
          onChange: e => upd("call_mode", e.target.value) },
          React.createElement("option", { value: "interactive" }, "Interactive (Live Mic)"),
          React.createElement("option", { value: "script" }, "Script (Simulated)"))),

      React.createElement("div", { style: fieldStyle },
        React.createElement("div", null,
          React.createElement("div", { style: labelStyle }, "Silence Disconnect Count"),
          React.createElement("div", { style: descStyle }, "Consecutive silences before auto-ending the call")),
        React.createElement("input", { type: "number", style: numStyle, min: 1, max: 10, value: config.silence_disconnect_count,
          onChange: e => upd("silence_disconnect_count", parseInt(e.target.value) || 3) })),

      React.createElement("div", { style: { fontSize: 14, fontWeight: 700, color: "#1e293b", margin: "20px 0 8px", padding: "6px 0", borderBottom: "2px solid #22c55e" } }, "\uD83E\uDD16 AI Agent"),

      React.createElement("div", { style: fieldStyle },
        React.createElement("div", null,
          React.createElement("div", { style: labelStyle }, "Agent Name"),
          React.createElement("div", { style: descStyle }, "Name the AI uses when speaking to residents")),
        React.createElement("input", { type: "text", style: inputStyle, value: config.agent_name,
          onChange: e => upd("agent_name", e.target.value) })),

      React.createElement("div", { style: fieldStyle },
        React.createElement("div", null,
          React.createElement("div", { style: labelStyle }, "Agent Persona"),
          React.createElement("div", { style: descStyle }, "Personality description for the AI agent's tone")),
        React.createElement("input", { type: "text", style: { ...inputStyle, width: 300 }, value: config.agent_persona,
          onChange: e => upd("agent_persona", e.target.value) })),

      React.createElement("div", { style: fieldStyle },
        React.createElement("div", null,
          React.createElement("div", { style: labelStyle }, "LLM Model"),
          React.createElement("div", { style: descStyle }, "Language model powering the agent's decisions and speech")),
        React.createElement("select", { style: selectStyle, value: config.llm_model,
          onChange: e => upd("llm_model", e.target.value) },
          React.createElement("option", { value: "gpt-5.4" }, "GPT-5.4"),
          React.createElement("option", { value: "gpt-4o" }, "GPT-4o"),
          React.createElement("option", { value: "gpt-4o-mini" }, "GPT-4o Mini"),
          React.createElement("option", { value: "gpt-3.5-turbo" }, "GPT-3.5 Turbo"))),
    ),
  );
}

function SetupGeneric({ sub }) {
  const icons = { "Property Settings": "\uD83C\uDFE0", "Fee Configuration": "\uD83D\uDCB2", "Templates": "\uD83D\uDCC3", "Notifications": "\uD83D\uDD14", "Integrations": "\uD83D\uDD17" };
  return React.createElement(PlaceholderPage, { icon: icons[sub] || "\u2699\uFE0F", title: sub, desc: "Configure " + sub.toLowerCase() + " for your property." });
}

// ═══════════════════════════════════════════════════════════════════════════
// MAIN APP
// ═══════════════════════════════════════════════════════════════════════════

function App() {
  const [activeTab, setActiveTab] = useState("dashboard");
  const [activeSub, setActiveSub] = useState({});
  const [residents, setResidents] = useState([]);
  const [metrics, setMetrics] = useState(null);
  const [callLog, setCallLog] = useState([]);
  const [scanning, setScanning] = useState(false);
  const [scanResult, setScanResult] = useState(null);
  const [singleLoading, setSingleLoading] = useState(null);
  const [singleTrace, setSingleTrace] = useState(null);
  const [voiceCallResident, setVoiceCallResident] = useState(null);
  const [phoneSimResident, setPhoneSimResident] = useState(null);
  const [historyResident, setHistoryResident] = useState(null);
  const eventFeed = useEventFeed();

  const currentTabDef = ENTRATA_TABS.find((t) => t.id === activeTab);
  const currentSub = activeSub[activeTab] || (currentTabDef ? currentTabDef.subtabs[0] : "");

  function refresh() {
    return Promise.all([
      fetch(`${API_BASE}/residents`).then((r) => r.json()),
      fetch(`${API_BASE}/metrics`).then((r) => r.json()),
      fetch(`${API_BASE}/call-log`).then((r) => r.json()),
    ]).then(([r, m, c]) => { setResidents(r); setMetrics(m); setCallLog(c); });
  }

  useEffect(() => { refresh().catch(() => {}); }, []);

  async function runAutoScan() {
    setScanning(true); setScanResult(null); setSingleTrace(null);
    try {
      const res = await fetch(`${API_BASE}/auto-scan?min_days_late=1&iterations=2`, { method: "POST" });
      setScanResult(await res.json()); await refresh();
    } catch (e) { setScanResult({ error: e.message }); }
    finally { setScanning(false); }
  }

  async function runSingle(id) {
    setSingleLoading(id); setSingleTrace(null); setScanResult(null);
    try {
      const res = await fetch(`${API_BASE}/run-agent/${id}?iterations=2`, { method: "POST" });
      setSingleTrace(await res.json()); await refresh();
    } catch (e) { setSingleTrace({ error: e.message }); }
    finally { setSingleLoading(null); }
  }

  function handleTabClick(tabId) {
    setActiveTab(tabId);
  }

  function handleSubClick(subLabel) {
    setActiveSub((prev) => ({ ...prev, [activeTab]: subLabel }));
  }

  function renderContent() {
    if (activeTab === "dashboard") return React.createElement(DashboardTab, { residents, metrics });
    if (activeTab === "leads") return React.createElement(LeadsTab, { sub: currentSub });
    if (activeTab === "applicants") return React.createElement(ApplicantsTab, { sub: currentSub });
    if (activeTab === "residents") return React.createElement(ResidentsTab, { residents, sub: currentSub });
    if (activeTab === "accounting") return React.createElement(AccountingTab, { sub: currentSub });
    if (activeTab === "tools") return React.createElement(ToolsTab, { sub: currentSub });

    if (activeTab === "setup") {
      if (currentSub === "Resident Portal")
        return React.createElement(SetupResidentPortal, {
          residents, callLog, scanning, scanResult, singleLoading, singleTrace,
          onAutoScan: runAutoScan, onRunSingle: runSingle,
          onVoiceCall: setVoiceCallResident, onPhoneSim: setPhoneSimResident, onHistory: setHistoryResident,
          wsStatus: eventFeed.wsStatus, liveEvents: eventFeed.liveEvents, activeCalls: eventFeed.activeCalls });
      return React.createElement(SetupGeneric, { sub: currentSub });
    }

    const placeholders = {
      commercial:  ["\uD83C\uDFE2", "Commercial", "Manage commercial tenants, leases, and CAM charges."],
      corporate:   ["\uD83C\uDFF0", "Corporate", "Manage properties, companies, users, and roles."],
      reports:     ["\uD83D\uDCCA", "Data & Reports", "Run standard, custom, and scheduled reports."],
      apps:        ["\uD83D\uDCF1", "Apps", "Browse the marketplace and manage integrations."],
    };
    const ph = placeholders[activeTab];
    if (ph) return React.createElement(PlaceholderPage, { icon: ph[0], title: currentSub || ph[1], desc: ph[2] });

    return React.createElement(PlaceholderPage, { icon: "\uD83D\uDCC1", title: currentSub, desc: "This module is available in the full Entrata platform." });
  }

  return React.createElement("div", { style: { marginRight: phoneSimResident ? 390 : 0, transition: "margin-right .25s ease" } },
    phoneSimResident && React.createElement(PhoneSimulator, { resident: phoneSimResident, onClose: () => { setPhoneSimResident(null); refresh(); } }),
    voiceCallResident && React.createElement(VoiceCallModal, { resident: voiceCallResident, onClose: () => { setVoiceCallResident(null); refresh(); } }),
    historyResident && React.createElement(ConversationHistory, { resident: historyResident, onClose: () => setHistoryResident(null) }),

    // HEADER
    React.createElement("div", { className: "ent-header" },
      React.createElement("div", { className: "ent-header-left" },
        React.createElement("div", { className: "ent-logo" },
          React.createElement("div", { className: "ent-logo-mark" }, "e"),
          "entrata"),
        React.createElement("input", { className: "ent-header-search", placeholder: "Search residents, units, work orders\u2026" }),
      ),
      React.createElement("div", { className: "ent-header-right" },
        React.createElement("div", { className: "ent-property-badge", style: { display: "flex", alignItems: "center", gap: 6 } },
          React.createElement("div", { style: { width: 6, height: 6, borderRadius: "50%", background: eventFeed.wsStatus === "connected" ? "#22c55e" : "#f59e0b" } }),
          "Sunrise Valley Apartments"),
        React.createElement("div", { className: "ent-header-icon", title: "Notifications" }, "\uD83D\uDD14", React.createElement("div", { className: "ent-notif-dot" })),
        React.createElement("div", { className: "ent-header-icon", title: "Help" }, "\u2753"),
        React.createElement("div", { className: "ent-avatar", title: "Property Manager" }, "PM"),
      ),
    ),

    // MAIN NAV
    React.createElement("div", { className: "ent-nav" },
      ENTRATA_TABS.map((t) =>
        React.createElement("div", {
          key: t.id,
          className: `ent-nav-item ${activeTab === t.id ? "active" : ""}`,
          onClick: () => handleTabClick(t.id),
        }, React.createElement("span", { className: "nav-icon" }, t.icon), t.label)),
      React.createElement("div", { className: "ent-nav-spacer" }),
      React.createElement("div", { className: "ent-nav-right" },
        React.createElement("button", { className: "ent-nav-btn" }, "My Tasks"),
        React.createElement("button", { className: "ent-nav-btn" }, "ELI+")),
    ),

    // SUB-NAV
    currentTabDef && currentTabDef.subtabs.length > 0 && React.createElement("div", { className: "ent-subnav" },
      currentTabDef.subtabs.map((s) =>
        React.createElement("div", {
          key: s,
          className: `ent-subnav-item ${currentSub === s ? "active" : ""}`,
          onClick: () => handleSubClick(s),
        }, s)),
    ),

    // CONTENT
    React.createElement("div", { className: "ent-content" },
      React.createElement("div", { className: "ent-page-header" },
        React.createElement("div", null,
          React.createElement("div", { className: "ent-page-title" }, currentSub || currentTabDef?.label || ""),
          React.createElement("div", { className: "ent-breadcrumb" }, currentTabDef?.label, currentSub && currentSub !== currentTabDef?.label ? React.createElement("span", null, " / ", currentSub) : null)),
        activeTab === "setup" && currentSub === "Resident Portal" && React.createElement("button", { className: "btn-danger", onClick: runAutoScan, disabled: scanning, style: { padding: "8px 20px" } },
          scanning
            ? React.createElement("span", { style: { display: "flex", alignItems: "center", gap: 6 } }, React.createElement("span", { className: "spinner" }), "Scanning\u2026")
            : "\uD83D\uDE80 Run Auto Recovery"),
      ),
      renderContent(),
    ),
  );
}

ReactDOM.createRoot(document.getElementById("root")).render(React.createElement(App));
