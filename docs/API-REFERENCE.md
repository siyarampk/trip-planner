# REST API Reference

Base URL: `http://localhost:3000`

Interactive API documentation (Swagger UI): `http://localhost:3000/api-docs`

---

## Authentication

The API currently uses no authentication (demo mode). In production, add an `Authorization: Bearer <token>` header.

---

## Endpoints

### Trips

#### `POST /api/trips`

Submit a natural-language travel request. The system parses the request, dispatches specialized agents (flight + hotel search), and generates a full itinerary asynchronously.

**Request Body:**
```json
{
  "prompt": "Create an itinerary for my trip from Delhi to Jaipur from 10 August 2026 to 12 August 2026 for 2 adults"
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `prompt` | string | ✅ | Natural language travel request |

**Response `202 Accepted`:**
```json
{
  "success": true,
  "tripId": "a1b2c3d4-...",
  "message": "Trip planning initiated. Use GET /api/trips/:id to poll status.",
  "status": "pending",
  "pollUrl": "/api/trips/a1b2c3d4-..."
}
```

**Error Responses:**

| Status | Condition |
|--------|-----------|
| `400` | `prompt` is missing or empty |
| `429` | Rate limit exceeded |
| `500` | Internal server error |

---

#### `GET /api/trips/:id`

Get the current status and details of a trip planning request.

**Path Parameters:**

| Parameter | Type | Description |
|-----------|------|-------------|
| `id` | UUID | Trip ID returned from `POST /api/trips` |

**Response `200 OK` (pending):**
```json
{
  "success": true,
  "trip": {
    "id": "a1b2c3d4-...",
    "status": "processing",
    "prompt": "...",
    "origin": "DEL",
    "destination": "JAI",
    "departureDate": "2026-08-10",
    "returnDate": "2026-08-12",
    "passengers": 2,
    "createdAt": "2026-08-01T10:00:00Z"
  }
}
```

**Response `200 OK` (completed):**
```json
{
  "success": true,
  "trip": {
    "id": "a1b2c3d4-...",
    "status": "completed",
    "prompt": "...",
    "origin": "DEL",
    "destination": "JAI",
    "departureDate": "2026-08-10",
    "returnDate": "2026-08-12",
    "passengers": 2,
    "itinerary": {
      "tripSummary": "...",
      "recommendedFlight": { },
      "recommendedHotel": { },
      "estimatedTotalCost": { },
      "dayWisePlan": [ ],
      "localAttractions": [ ],
      "foodRecommendations": [ ],
      "transportationSuggestions": [ ],
      "travelTips": [ ],
      "weatherInfo": { },
      "emergencyInfo": { },
      "bookingRecommendations": [ ]
    },
    "itineraryMarkdown": "# Trip Itinerary\n...",
    "createdAt": "2026-08-01T10:00:00Z",
    "completedAt": "2026-08-01T10:00:45Z"
  }
}
```

**Error Responses:**

| Status | Condition |
|--------|-----------|
| `404` | Trip ID not found |

---

#### `GET /api/itinerary/:id`

Get the full generated itinerary for a completed trip (includes both JSON and Markdown).

**Path Parameters:**

| Parameter | Type | Description |
|-----------|------|-------------|
| `id` | UUID | Trip ID |

**Response `200 OK`:**
```json
{
  "success": true,
  "tripId": "a1b2c3d4-...",
  "itinerary": {
    "tripSummary": "A 3-day trip from Delhi to Jaipur for 2 adults...",
    "recommendedFlight": {
      "airline": "IndiGo",
      "flightNumber": "6E 234",
      "price": 4500,
      "currency": "INR",
      "departure": "2026-08-10T06:00:00",
      "arrival": "2026-08-10T07:15:00",
      "reason": "Best value direct flight with preferred departure time"
    },
    "recommendedHotel": {
      "name": "Hotel Samode Haveli",
      "rating": 4.7,
      "pricePerNight": 6500,
      "currency": "INR",
      "address": "Gangapole, Jaipur",
      "amenities": ["WiFi", "Pool", "Restaurant", "Spa"],
      "reason": "Highly rated heritage property in central Jaipur"
    },
    "estimatedTotalCost": {
      "flights": 9000,
      "hotel": 13000,
      "food": 4000,
      "transport": 2000,
      "activities": 3000,
      "total": 31000,
      "currency": "INR"
    },
    "dayWisePlan": [
      {
        "day": 1,
        "date": "2026-08-10",
        "morning": "Arrive Jaipur, check in to hotel",
        "afternoon": "Visit Amber Fort",
        "evening": "Explore Hawa Mahal and local markets",
        "night": "Dinner at Laxmi Misthan Bhandar"
      }
    ]
  },
  "itineraryMarkdown": "# 🏰 Jaipur Trip Itinerary\n\n..."
}
```

**Error Responses:**

| Status | Condition |
|--------|-----------|
| `404` | Trip not found or itinerary not yet generated |
| `409` | Trip is still processing (poll `GET /api/trips/:id` instead) |

---

### Agents

#### `GET /api/agents`

List all registered agents and their current status.

**Response `200 OK`:**
```json
{
  "success": true,
  "agents": [
    {
      "agentId": "travel-planner",
      "name": "Travel Planner Agent",
      "status": "active",
      "capabilities": ["planTrip", "parseIntent", "generateItinerary"],
      "endpoint": "http://localhost:3000/a2a/receive",
      "lastHeartbeat": "2026-08-01T10:05:00Z"
    },
    {
      "agentId": "flight-search-agent",
      "name": "Flight Search Agent",
      "status": "active",
      "capabilities": ["searchFlights"],
      "endpoint": "http://localhost:3001/a2a/receive",
      "lastHeartbeat": "2026-08-01T10:05:00Z"
    },
    {
      "agentId": "hotel-search-agent",
      "name": "Hotel Search Agent",
      "status": "active",
      "capabilities": ["searchHotels"],
      "endpoint": "http://localhost:3002/a2a/receive",
      "lastHeartbeat": "2026-08-01T10:05:00Z"
    }
  ],
  "total": 3
}
```

---

#### `GET /api/agents/:id`

Get detailed information about a specific agent.

**Path Parameters:**

| Parameter | Type | Description |
|-----------|------|-------------|
| `id` | string | Agent ID (e.g. `"flight-search-agent"`) |

**Response `200 OK`:**
```json
{
  "success": true,
  "agent": {
    "agentId": "flight-search-agent",
    "name": "Flight Search Agent",
    "version": "2.0.0",
    "status": "active",
    "capabilities": ["searchFlights"],
    "endpoint": "http://localhost:3001/a2a/receive",
    "healthCheckUrl": "http://localhost:3001/a2a/health",
    "registeredAt": "2026-08-01T09:00:00Z",
    "lastHeartbeat": "2026-08-01T10:05:00Z",
    "mcpServer": "http://localhost:4001"
  }
}
```

**Error Responses:**

| Status | Condition |
|--------|-----------|
| `404` | Agent ID not found |

---

### Tasks

#### `GET /api/tasks`

List recent task executions with status and timing.

**Query Parameters:**

| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| `limit` | number | 20 | Maximum records to return |
| `status` | string | all | Filter by: `pending`, `processing`, `completed`, `failed` |

**Response `200 OK`:**
```json
{
  "success": true,
  "tasks": [
    {
      "taskId": "task-uuid",
      "correlationId": "corr-uuid",
      "status": "completed",
      "startedAt": "2026-08-01T10:00:00Z",
      "completedAt": "2026-08-01T10:00:42Z",
      "durationMs": 42000,
      "error": null
    }
  ],
  "total": 1
}
```

---

#### `GET /api/tasks/:id`

Get full details and logs for a specific task.

**Path Parameters:**

| Parameter | Type | Description |
|-----------|------|-------------|
| `id` | UUID | Task ID |

**Response `200 OK`:**
```json
{
  "success": true,
  "task": {
    "taskId": "task-uuid",
    "correlationId": "corr-uuid",
    "status": "completed",
    "startedAt": "2026-08-01T10:00:00Z",
    "completedAt": "2026-08-01T10:00:42Z",
    "durationMs": 42000,
    "agentLogs": [
      {
        "agentId": "travel-planner",
        "action": "parseIntent",
        "status": "completed",
        "durationMs": 1200,
        "createdAt": "2026-08-01T10:00:01Z"
      },
      {
        "agentId": "flight-search-agent",
        "action": "searchFlights",
        "status": "completed",
        "durationMs": 18000,
        "createdAt": "2026-08-01T10:00:02Z"
      }
    ]
  }
}
```

---

### Health

#### `GET /api/health`

System health check covering all components.

**Response `200 OK` (healthy):**
```json
{
  "status": "healthy",
  "timestamp": "2026-08-01T10:00:00Z",
  "version": "2.0.0",
  "components": {
    "database": {
      "status": "healthy",
      "type": "sqlite",
      "path": "./src/db/travel_planner.db"
    },
    "cache": {
      "status": "healthy",
      "type": "redis",
      "url": "redis://localhost:6379"
    },
    "agents": {
      "status": "healthy",
      "registeredCount": 3,
      "activeCount": 3
    }
  }
}
```

**Response `503 Service Unavailable` (degraded):**
```json
{
  "status": "degraded",
  "timestamp": "...",
  "components": {
    "database": { "status": "healthy" },
    "cache": { "status": "unhealthy", "error": "Connection refused" },
    "agents": { "status": "healthy" }
  }
}
```

---

## Sample cURL Commands

### Submit a trip request
```bash
curl -X POST http://localhost:3000/api/trips \
  -H "Content-Type: application/json" \
  -d '{
    "prompt": "Create an itinerary for my trip from Delhi to Jaipur from 10 August 2026 to 12 August 2026 for 2 adults"
  }'
```

### Poll for trip status
```bash
curl http://localhost:3000/api/trips/<trip-id>
```

### Get final itinerary
```bash
curl http://localhost:3000/api/itinerary/<trip-id>
```

### List all agents
```bash
curl http://localhost:3000/api/agents
```

### System health check
```bash
curl http://localhost:3000/api/health
```

---

## Error Response Format

All error responses follow a consistent format:

```json
{
  "success": false,
  "error": {
    "code": "TRIP_NOT_FOUND",
    "message": "No trip found with ID: a1b2c3d4-...",
    "statusCode": 404,
    "timestamp": "2026-08-01T10:00:00Z"
  }
}
```

| Error Code | HTTP Status | Description |
|------------|-------------|-------------|
| `VALIDATION_ERROR` | 400 | Request body fails validation |
| `TRIP_NOT_FOUND` | 404 | Trip ID does not exist |
| `AGENT_NOT_FOUND` | 404 | Agent ID does not exist |
| `TASK_NOT_FOUND` | 404 | Task ID does not exist |
| `ITINERARY_PENDING` | 409 | Itinerary generation still in progress |
| `RATE_LIMIT_EXCEEDED` | 429 | Too many requests |
| `INTERNAL_ERROR` | 500 | Unexpected server error |

---

## Rate Limits

| Endpoint | Limit | Window |
|----------|-------|--------|
| `POST /api/trips` | 10 requests | 15 minutes per IP |
| All other endpoints | 100 requests | 15 minutes per IP |

Rate limit headers are included in all responses:
```
X-RateLimit-Limit: 10
X-RateLimit-Remaining: 9
X-RateLimit-Reset: 1754044800
```
