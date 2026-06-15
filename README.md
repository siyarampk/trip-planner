<<<<<<< HEAD
# ✈️ AeroRoute — Multi-Agent Travel Itinerary Planner

> A distributed, multi-agent system that plans complete trips end-to-end. Give it a single natural-language request and it returns a day-by-day itinerary, the best flights, the best hotels, and recommended places to visit — all coordinated by three cooperating AI agents.

[![Node](https://img.shields.io/badge/node-%3E%3D18-43853d.svg)](https://nodejs.org)
[![License: ISC](https://img.shields.io/badge/license-ISC-blue.svg)](#-license)
[![A2A](https://img.shields.io/badge/protocol-A2A-orange.svg)](#-architecture)
[![MCP](https://img.shields.io/badge/protocol-MCP-purple.svg)](#-architecture)

---

## 📖 Overview

**AeroRoute** turns a plain-English travel request such as:

> _"Plan a 5-day trip from Delhi to Jaipur for 2 people in July, budget-friendly."_

into a complete, ready-to-use travel package:

- 🗺️ A structured **day-by-day itinerary** with places to visit
- ✈️ The **best flight** option (plus ranked alternatives)
- 🏨 The **best hotel** option (plus ranked alternatives)
- 📍 Curated **attractions and activities** for the destination

It does this through **three specialized agents** that talk to each other over the **A2A (Agent-to-Agent) protocol**, while each agent reaches its data sources through **MCP (Model Context Protocol)** servers. The whole workflow is orchestrated as a **LangGraph** state machine, with intent parsing and itinerary writing powered by **Azure OpenAI GPT-4o**.

---

## 🤖 The Three Agents

| Agent | Role | Port | Talks to |
|-------|------|------|----------|
| **Travel Planner Agent** (Host) | Central orchestrator. Parses the user's request, dispatches work to the specialists, aggregates results, and generates the final itinerary. Never calls external APIs directly. | `3000` | Flight & Hotel agents via A2A |
| **Flight Search Agent** | Searches, filters, ranks, and recommends flights. Supports one-way / round-trip, multi-passenger, cabin classes, and airline preferences. | `3001` | Flight MCP server |
| **Hotel Search Agent** | Searches, ranks, and recommends hotels based on price, rating, and reviews. | `3002` | Hotel MCP server |

Each specialist agent is a standalone microservice. The MCP servers (`flight-mcp`, `hotel-mcp`) wrap **SerpAPI** (Google Flights / Google Hotels) with automatic mock fallbacks so the system stays usable even without live API access.

---

## 🏗️ Architecture

```
                 ┌──────────────────────────┐
                 │        Web UI (SPA)        │
                 └────────────┬───────────────┘
                              │ JSON
                 ┌────────────▼───────────────┐
                 │  Express API Gateway (3000) │
                 └────────────┬───────────────┘
                              │
                 ┌────────────▼───────────────┐
                 │  Travel Planner Agent (Host)│
                 │   LangGraph workflow engine │
                 └──────┬───────────────┬──────┘
                        │  A2A          │  A2A
            ┌───────────▼──┐        ┌───▼───────────┐
            │ Flight Agent │        │  Hotel Agent  │
            │    (3001)    │        │    (3002)     │
            └──────┬───────┘        └───────┬───────┘
                   │ MCP                     │ MCP
            ┌──────▼───────┐        ┌────────▼──────┐
            │ Flight MCP   │        │  Hotel MCP    │
            │ (SerpAPI)    │        │  (SerpAPI)    │
            └──────────────┘        └───────────────┘

        Data & Cache:  SQLite (trips/itineraries)  •  Redis (search cache)
```

The host runs a **LangGraph** workflow with these stages:

1. **UserInput** — validate the incoming request
2. **IntentParsing** — Azure OpenAI GPT-4o extracts origin, destination, dates, passengers, budget, etc.
3. **ParallelSearch** — dispatch flight + hotel searches concurrently over A2A
4. **Aggregation** — collect and rank flight and hotel options
5. **ItineraryGeneration** — Azure OpenAI GPT-4o composes the day-by-day itinerary with places to visit

See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) and [`docs/A2A-PROTOCOL.md`](docs/A2A-PROTOCOL.md) for full details.

---

## 🛠️ Tech Stack

- **Runtime:** Node.js ≥ 18, Express.js
- **Orchestration:** [LangGraph](https://github.com/langchain-ai/langgraphjs) (`@langchain/langgraph`)
- **Inter-agent protocol:** A2A (`@a2a-js/sdk`)
- **Tool protocol:** MCP (`@modelcontextprotocol/sdk`)
- **LLM:** Azure OpenAI GPT-4o
- **Data source:** SerpAPI (Google Flights & Google Hotels)
- **Persistence:** SQLite (`sqlite3`)
- **Cache:** Redis
- **Validation:** Zod
- **API docs:** Swagger (`swagger-ui-express`)
- **Testing:** Jest + Supertest

---

## 🚀 Getting Started

### Prerequisites

- Node.js **≥ 18** and npm **≥ 8**
- A [SerpAPI](https://serpapi.com) key (free tier works; mock fallback available)
- An Azure OpenAI resource with a **GPT-4o** deployment
- Redis (optional locally — used for caching)

### Installation

```bash
# Clone the repo
git clone https://github.com/<your-username>/trip-planner.git
cd trip-planner

# Install dependencies
npm install

# Create your environment file
cp .env.example .env
# then edit .env with your SerpAPI + Azure OpenAI credentials

# Run database migrations
npm run migrate
```

### Configuration

Edit `.env` (see [`.env.example`](.env.example) for the full list):

```env
# SerpAPI
SERPAPI_KEY=your_serpapi_key_here

# Azure OpenAI GPT-4o
AZURE_OPENAI_ENDPOINT=https://your-resource.openai.azure.com/
AZURE_OPENAI_API_KEY=your_azure_openai_key_here
AZURE_OPENAI_DEPLOYMENT=gpt-4o
AZURE_OPENAI_API_VERSION=2024-04-01-preview

# SQLite & Redis
DB_FILE_PATH=./src/db/travel_planner.db
REDIS_URL=redis://localhost:6379

# Agent ports
HOST_AGENT_PORT=3000
FLIGHT_AGENT_PORT=3001
HOTEL_AGENT_PORT=3002
```

### Run

```bash
# Start all three agents + API gateway in one process (great for local dev)
npm start

# or with auto-reload
npm run dev
```

Then open:

- 🌐 **Web UI:** http://localhost:3000
- 📡 **API docs (Swagger):** http://localhost:3000/api-docs
- ❤️ **Health check:** http://localhost:3000/api/health

To run agents as separate services:

```bash
npm run start:flight-agent   # Flight Search Agent (3001)
npm run start:hotel-agent    # Hotel Search Agent  (3002)
npm run start:mcp-flight     # Flight MCP server
npm run start:mcp-hotel      # Hotel MCP server
```

### 🐳 Docker

```bash
docker compose up --build
```

---

## 📡 API Reference

| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/api/trips` | Create a new trip from a natural-language prompt |
| `GET`  | `/api/trips/:id` | Poll a trip's status and retrieve the generated itinerary |
| `GET`  | `/api/trips` | List recent trips |
| `GET`  | `/api/agents` | List registered specialist agents and their status |
| `GET`  | `/api/tasks` | Inspect inter-agent message logs / correlation IDs |
| `GET`  | `/api/health` | Health check (SQLite + Redis connectivity) |

### Example: plan a trip

```bash
curl -X POST http://localhost:3000/api/trips \
  -H "Content-Type: application/json" \
  -d '{"prompt": "Plan a 5-day trip from Delhi to Jaipur for 2 people in July, budget-friendly"}'
```

Then poll the returned `tripId`:

```bash
curl http://localhost:3000/api/trips/<tripId>
```

Full request/response schemas are in [`docs/API-REFERENCE.md`](docs/API-REFERENCE.md) and the live Swagger UI.

---

## 🧪 Testing

```bash
npm test               # full suite with coverage
npm run test:unit      # unit tests
npm run test:integration
npm run test:e2e       # end-to-end trip flow
npm run lint           # ESLint
```

---

## 📁 Project Structure

```
trip-planner/
├── src/
│   ├── index.js                 # Entry point — boots all three agents
│   ├── server.js                # Express API gateway + static SPA
│   ├── agents/                  # Travel Planner, Flight, Hotel agents
│   ├── a2a/                     # A2A client/server, registry, task tracker, schema
│   ├── mcp/                     # Flight & Hotel MCP servers + client
│   ├── orchestration/           # LangGraph workflow, state, itinerary generator
│   ├── api/                     # Routes, middleware, Swagger
│   ├── db/                      # SQLite connection, migrations, repositories
│   ├── cache/                   # Redis client
│   ├── config/                  # Config + env validation
│   └── utils/                   # Azure OpenAI client, caching helpers
├── public/                      # Web UI (HTML/CSS/JS SPA)
├── tests/                       # unit / integration / e2e
├── docs/                        # Architecture, A2A protocol, API reference
└── docker-compose.yml
```

---

## ✨ Features

- 🧠 **Natural-language trip planning** — one prompt → a complete package
- 🤝 **True multi-agent design** — agents cooperate over the A2A protocol
- 🔌 **MCP-powered tools** — clean separation between agents and data sources
- ⚡ **Parallel search** — flights and hotels searched concurrently
- 🗺️ **Day-by-day itineraries** with curated places to visit
- 💾 **Persistence & caching** — SQLite for trips, Redis for search results
- 🛟 **Resilient** — mock fallbacks when SerpAPI is unavailable
- 📊 **Observability** — correlation tracking and inter-agent message logs
- 🖥️ **Polished SPA** — dark, glassmorphic UI with live progress polling

---

## 🗺️ Roadmap

- [ ] Real-time booking links and price alerts
- [ ] Multi-city and multi-leg trip support
- [ ] Additional specialist agents (activities, car rental, dining)
- [ ] User accounts and saved trips
- [ ] PostgreSQL option for production deployments

---

## 🤝 Contributing

Contributions are welcome! Please open an issue to discuss significant changes before submitting a PR. Run `npm run lint` and `npm test` before pushing.

---

## 📄 License

ISC
=======
# trip-planner
AI-powered Travel Planner built with Node.js, React, A2A Protocol, and LangGraph. The system orchestrates multiple specialized agents (Itinerary Planner, Flight Search, and Hotel Search) to create complete travel packages including flights, hotels, day-wise itineraries, budgets, and recommended places to visit.
>>>>>>> 92e9c201ff4a66a90b650ed59dcd439a3889187a
