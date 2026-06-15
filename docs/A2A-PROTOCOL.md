# Agent-to-Agent (A2A) Protocol Specification

This document describes the Agent-to-Agent (A2A) communication protocol used by the Multi-Agent Travel Planner. The protocol is built on Google's A2A specification and implemented over HTTP/JSON.

---

## Overview

The A2A protocol enables structured, reliable inter-agent communication within the distributed travel planner system. Every message is self-describing, correlation-tracked, and logged to the SQLite database for full auditability.

```
┌─────────────────────────────────────────────────────────────────┐
│                       A2A Protocol Stack                        │
├─────────────────────────────────────────────────────────────────┤
│  Application Layer   │  Agents: FlightSearch, HotelSearch, Host │
│  Protocol Layer      │  A2A Client / A2A Server                 │
│  Transport Layer     │  HTTP/1.1 + JSON                         │
│  Persistence Layer   │  SQLite (a2a_messages table)             │
└─────────────────────────────────────────────────────────────────┘
```

---

## Message Schema

Every A2A message conforms to the following JSON schema (validated with Zod):

```json
{
  "messageId":     "uuid-v4",
  "correlationId": "uuid-v4",
  "sourceAgent":   "string",
  "targetAgent":   "string",
  "action":        "string",
  "timestamp":     "ISO-8601 datetime",
  "payload":       { },
  "status":        "pending | processing | completed | failed | timeout",
  "metadata": {
    "version":     "1.0",
    "priority":    "normal | high | critical",
    "ttl":         60000
  }
}
```

### Field Descriptions

| Field | Type | Description |
|-------|------|-------------|
| `messageId` | UUID v4 | Globally unique identifier for this message |
| `correlationId` | UUID v4 | Groups related messages across agents (request + response share the same correlationId) |
| `sourceAgent` | string | Identifier of the sending agent (e.g. `"travel-planner"`) |
| `targetAgent` | string | Identifier of the receiving agent |
| `action` | string | The operation to perform (see [Actions](#actions)) |
| `timestamp` | ISO-8601 | UTC timestamp when the message was created |
| `payload` | object | Action-specific data (see [Payloads](#action-payloads)) |
| `status` | enum | Current lifecycle state of the message |
| `metadata.ttl` | number | Time-to-live in milliseconds before the message expires |

---

## Message Lifecycle

```
created → pending → processing → completed
                              ↘ failed
                              ↘ timeout
```

| Status | Description |
|--------|-------------|
| `pending` | Message created but not yet received by target |
| `processing` | Target agent has received and is executing the action |
| `completed` | Action executed successfully; result available |
| `failed` | Action failed due to an error |
| `timeout` | Message TTL expired before completion |

---

## Actions

### `searchFlights`

Instructs the Flight Search Agent to find flights matching the provided criteria.

**Source:** `travel-planner`  
**Target:** `flight-search-agent`

**Request Payload:**
```json
{
  "origin": "DEL",
  "destination": "JAI",
  "departureDate": "2026-08-10",
  "returnDate": "2026-08-12",
  "tripType": "round_trip",
  "adults": 2,
  "currency": "INR"
}
```

**Response Payload:**
```json
{
  "success": true,
  "flights": [
    {
      "airline": "IndiGo",
      "flightNumber": "6E 234",
      "price": 4500,
      "currency": "INR",
      "departure": "2026-08-10T06:00:00",
      "arrival": "2026-08-10T07:15:00",
      "duration": 75,
      "stops": 0
    }
  ],
  "totalResults": 12,
  "searchParams": { }
}
```

---

### `searchHotels`

Instructs the Hotel Search Agent to find hotels for the given destination and dates.

**Source:** `travel-planner`  
**Target:** `hotel-search-agent`

**Request Payload:**
```json
{
  "destination": "Jaipur",
  "checkIn": "2026-08-10",
  "checkOut": "2026-08-12",
  "adults": 2,
  "currency": "INR",
  "minRating": 3
}
```

**Response Payload:**
```json
{
  "success": true,
  "hotels": [
    {
      "name": "Taj Hotel Jaipur",
      "rating": 4.8,
      "pricePerNight": 8000,
      "currency": "INR",
      "address": "Sawai Singh Hwy, Jaipur",
      "amenities": ["WiFi", "Pool", "Spa", "Restaurant"],
      "totalPrice": 16000
    }
  ],
  "totalResults": 8
}
```

---

## Transport

All A2A messages are transported via **HTTP POST** to the target agent's A2A endpoint.

### Endpoint

```
POST /a2a/receive
Content-Type: application/json
X-A2A-API-Key: <agent-api-key>
```

### Agent Metadata Discovery

Each agent exposes its capabilities at:

```
GET /a2a/metadata
```

Response:
```json
{
  "agentId": "flight-search-agent",
  "name": "Flight Search Agent",
  "version": "2.0.0",
  "capabilities": ["searchFlights", "getRankedFlights"],
  "status": "active",
  "endpoint": "http://localhost:3001/a2a/receive",
  "healthCheckUrl": "http://localhost:3001/a2a/health"
}
```

### Health Check

```
GET /a2a/health
```

Response:
```json
{
  "status": "healthy",
  "agentId": "flight-search-agent",
  "uptime": 3600,
  "timestamp": "2026-08-10T06:00:00Z"
}
```

---

## Agent Registry

The central **Agent Registry** (`src/a2a/agent-registry.js`) maintains an in-memory directory of all registered agents.

### Registration

Agents register themselves at startup:

```javascript
const registry = require('./a2a/agent-registry');

registry.register({
  agentId: 'flight-search-agent',
  name: 'Flight Search Agent',
  capabilities: ['searchFlights'],
  endpoint: 'http://localhost:3001/a2a/receive',
  healthCheckUrl: 'http://localhost:3001/a2a/health'
});
```

### Discovery

Agents are discovered by capability:

```javascript
const agent = registry.findByCapability('searchFlights');
// Returns: { agentId, endpoint, ... }
```

---

## Retry & Error Handling

The A2A Client (`src/a2a/a2a-client.js`) implements automatic retry with exponential backoff:

| Attempt | Delay |
|---------|-------|
| 1st | Immediate |
| 2nd | 1 second |
| 3rd | 2 seconds |

After 3 failures, the message status is set to `failed` and the caller receives a structured error response.

**Timeout:** Each message has a configurable TTL (default **30 seconds**). If the target agent does not respond within the TTL, the status transitions to `timeout`.

---

## Security

- **API Key Authentication**: All A2A endpoints require the `X-A2A-API-Key` header.
- **Message Validation**: Every incoming message is validated against the Zod schema before processing.
- **Correlation Tracking**: All messages are logged with their `correlationId` to detect duplicate processing.

---

## Database Logging

All A2A messages are persisted in the `a2a_messages` table in the SQLite database:

```sql
CREATE TABLE a2a_messages (
  id             TEXT PRIMARY KEY,
  message_id     TEXT NOT NULL,
  correlation_id TEXT NOT NULL,
  source_agent   TEXT NOT NULL,
  target_agent   TEXT NOT NULL,
  action         TEXT NOT NULL,
  payload        TEXT,          -- JSON serialized
  status         TEXT NOT NULL,
  created_at     DATETIME DEFAULT CURRENT_TIMESTAMP
);
```

Query example to trace a full conversation by correlation ID:
```sql
SELECT * FROM a2a_messages WHERE correlation_id = '<id>' ORDER BY created_at ASC;
```

---

## Implementation Files

| File | Purpose |
|------|---------|
| [`src/a2a/message-schema.js`](../src/a2a/message-schema.js) | Zod schema & message factory functions |
| [`src/a2a/agent-registry.js`](../src/a2a/agent-registry.js) | In-memory agent registry with heartbeat |
| [`src/a2a/a2a-client.js`](../src/a2a/a2a-client.js) | HTTP client for sending A2A messages |
| [`src/a2a/a2a-server.js`](../src/a2a/a2a-server.js) | Express middleware for receiving A2A messages |
| [`src/a2a/task-tracker.js`](../src/a2a/task-tracker.js) | Task lifecycle & SQLite persistence |
