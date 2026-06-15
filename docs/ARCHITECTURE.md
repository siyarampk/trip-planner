# System Architecture — AeroRoute Travel Itinerary Planner

This document provides a detailed overview of the system architecture for the AeroRoute Multi-Agent Travel Itinerary Planner.

## Architecture Overview

AeroRoute is built on a distributed multi-agent architecture where a central **Host Orchestration Agent** coordinates specialized specialist agents using the **Agent-to-Agent (A2A)** protocol, while each specialized agent communicates with external tools and APIs through **Model Context Protocol (MCP)** servers.

```mermaid
graph TB
    subgraph "User Interface Layer"
      UI["Web UI (SPA client - HTML/CSS/JS)"]
    end

    subgraph "API Gateway Layer"
      API["Express.js Server (API & Static files)"]
    end

    subgraph "Orchestration Layer"
      Host["Travel Planner Agent (Host)"]
      LG["LangGraph Workflow Engines"]
    end

    subgraph "A2A Protocol & Discovery"
      A2A["A2A Client & Server Routes"]
      REG["Agent Registry (Discovery)"]
      Tracker["Task Tracker (Correlations)"]
    end

    subgraph "Specialized Agents"
      FA["Flight Search Agent (A2A Specialist)"]
      HA["Hotel Search Agent (A2A Specialist)"]
    end

    subgraph "MCP Server Layer"
      MCP_F["MCP Flight Server"]
      MCP_H["MCP Hotel Server"]
    end

    subgraph "Data & Cache Layer"
      DB["PostgreSQL (Trips & Log database)"]
      Redis["Redis (Flights & Hotels Cache)"]
    end

    UI -->|JSON requests| API
    API -->|Delegates to| Host
    Host -->|Executes state graph| LG
    LG -->|A2A request/response| A2A
    A2A -->|A2A POST /receive| FA
    A2A -->|A2A POST /receive| HA
    FA -->|MCP Client callTool| MCP_F
    HA -->|MCP Client callTool| MCP_H
    Host -->|CRUD operations| DB
    FA -->|Caches searches| Redis
    HA -->|Caches searches| Redis
```

## Core Components

### 1. User Interface (SPA)
A premium dark-themed single page application using modern CSS variable-based theming, glassmorphic card overlays, status transitions, and dynamic tabs. It polls `/api/trips/:id` for real-time progress as the Host orchestrates.

### 2. API Gateway & Express Server
Serves static SPA assets, Swagger API docs, and maps endpoint routers:
- `/api/trips`: Creates and polls generated itinerary travel plans.
- `/api/agents`: Lists registered specialist agents and states.
- `/api/tasks`: Tracks correlation IDs and inter-agent message logs.
- `/api/health`: Monitors PostgreSQL and Redis connectivity states.

### 3. Travel Planner Agent (Host)
Main entry point for travel request orchestration. Instantiates a **LangGraph** workflow that manages state transitions:
1. **UserInput**: Check that input text is valid.
2. **IntentParsing**: Uses Azure OpenAI GPT-4o to parse intent parameter variables.
3. **ParallelSearch**: Dispatches asynchronous searches to the Flight and Hotel agents via the A2A HTTP client.
4. **Aggregation**: Aggregates flight options and hotel options.
5. **ItineraryGeneration**: Uses Azure OpenAI GPT-4o to format a comprehensive day-by-day itinerary.

### 4. A2A Communication Protocol
Defines inter-agent message exchange format schema, Zod validations, correlation tracking, retries, and status codes (`pending`, `processing`, `completed`, `failed`).

### 5. Specialized Agents (Flight & Hotel Specialists)
Standalone Microservice agents listening for A2A actions (`searchFlights`, `searchHotels`). They do not call external APIs directly; instead, they call their internal **MCP Servers** exposing flight and hotel tools.

### 6. Model Context Protocol (MCP) Servers
Exposes tools for flight searches, price comparison, airline details, and hotel searches, reviews, and rankings using SerpAPI engines with automated mock fallbacks.

### 7. Data & Caching Layers
- **PostgreSQL**: Stores persistent history of users, trips, flights, hotels, and itineraries, along with correlation tracking task logs.
- **Redis**: Provides caching for flight and hotel searches, reducing query load and SerpAPI API usage.
