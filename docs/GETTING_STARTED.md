# Getting Started - Flight Search Agent

## 🚀 Quick Start (5 minutes)

### Step 1: Install Dependencies
```bash
cd /Users/siyaram/workspace/trip-planner
npm install
```

### Step 2: Get SerpAPI Key
1. Visit: https://serpapi.com/
2. Sign up for free account
3. Copy your API key from dashboard

### Step 3: Configure Environment
```bash
# Copy example file
cp .env.example .env

# Edit .env and add your key
SERPAPI_KEY=your_api_key_here
```

### Step 4: Run Your First Search
```bash
# Run main example (requires valid API key)
npm start

# Or run validation tests (no API key needed)
npm test
```

---

## 📚 Understanding the Project

### What This Agent Does
- 🔍 Searches flights using Google Flights data
- 💰 Supports multiple currencies (150+)
- ✈️ Handles round-trip and one-way flights
- 👥 Supports multiple passengers
- 🎯 Filters and sorts results based on preferences
- ✅ Validates all input comprehensively
- 📊 Returns structured JSON responses

### Core Files

| File | Purpose |
|------|---------|
| `src/agents/FlightSearchAgent.js` | Main agent implementation |
| `src/config/config.js` | Configuration & constants |
| `src/index.js` | Main entry point |
| `src/examples.js` | Usage examples |
| `tests/test-utils.js` | Testing utilities |

### Documentation Files

| File | Content |
|------|---------|
| `docs/README.md` | Complete documentation |
| `docs/QUICK_REFERENCE.md` | API quick reference |
| `docs/PROJECT_STRUCTURE.md` | Architecture details |
| `docs/GETTING_STARTED.md` | This file |

---

## 💻 Your First Search

### Minimal Request

```javascript
const FlightSearchAgent = require('./src/agents/FlightSearchAgent');

const agent = new FlightSearchAgent(process.env.SERPAPI_KEY);

const result = await agent.search({
  origin: 'DEL',        // Delhi
  destination: 'BOM',   // Mumbai
  departureDate: '2026-08-15'
});

console.log(result);
```

### With Preferences

```javascript
const result = await agent.search({
  origin: 'DEL',
  destination: 'BOM',
  departureDate: '2026-08-15',
  returnDate: '2026-08-20',
  adults: 1,
  currency: 'INR',
  maxResults: 5,
  preferences: {
    directFlightsOnly: true,    // Only non-stop flights
    preferredAirlines: ['IndiGo', 'Air India'],
    sortBy: 'price'              // Cheapest first
  }
});
```

---

## 📋 Common Use Cases

### Use Case 1: Budget Flight Search
```javascript
await agent.search({
  origin: 'DEL',
  destination: 'BOM',
  departureDate: '2026-08-15',
  returnDate: '2026-08-20',
  preferences: {
    sortBy: 'price'  // Cheapest flights first
  }
});
```

### Use Case 2: Quick Business Trip
```javascript
await agent.search({
  origin: 'DEL',
  destination: 'BOM',
  departureDate: '2026-08-15',
  tripType: 'one_way',
  cabinClass: 'business',
  preferences: {
    directFlightsOnly: true  // Only direct flights
  }
});
```

### Use Case 3: Family Vacation
```javascript
await agent.search({
  origin: 'BLR',
  destination: 'GOA',
  departureDate: '2026-12-20',
  returnDate: '2026-12-27',
  adults: 2,
  children: 2,
  cabinClass: 'economy',
  currency: 'INR',
  preferences: {
    sortBy: 'price'
  }
});
```

### Use Case 4: International Premium
```javascript
await agent.search({
  origin: 'DEL',
  destination: 'LDN',  // London
  departureDate: '2026-09-15',
  returnDate: '2026-09-25',
  cabinClass: 'business',
  currency: 'USD',
  preferences: {
    preferredAirlines: ['Air India', 'British Airways'],
    maxStops: 1
  }
});
```

---

## 🎯 Parameter Guide

### Required Parameters
- **origin** - Departure airport (IATA code: e.g., "DEL")
- **destination** - Arrival airport (IATA code: e.g., "BOM")
- **departureDate** - Date in format YYYY-MM-DD

### Optional Parameters (with defaults)
```javascript
{
  returnDate: null,              // For round-trip
  tripType: 'round_trip',        // or 'one_way'
  adults: 1,
  children: 0,
  infants: 0,
  cabinClass: 'economy',         // economy, premium_economy, business, first
  currency: 'USD',               // Any ISO currency code
  maxResults: 10,                // Number of results to return
  preferences: {
    directFlightsOnly: false,    // Only non-stop flights
    preferredAirlines: [],       // List airline names
    maxStops: 999,               // Maximum stops allowed
    sortBy: 'price'              // 'price', 'duration', or 'stops'
  }
}
```

---

## ✔️ Understanding Responses

### Success Response (Flights Found)
```json
{
  "success": true,
  "searchSummary": {
    "origin": "DEL",
    "destination": "BOM",
    "departureDate": "2026-08-15",
    "returnDate": "2026-08-20"
  },
  "totalResults": 5,
  "flights": [
    {
      "airline": "IndiGo",
      "flightNumber": "6E 534",
      "departureTime": "09:30",
      "arrivalTime": "11:40",
      "duration": "2h 10m",
      "stops": 0,
      "price": 5200,
      "currency": "INR"
    }
  ]
}
```

### Success Response (No Flights Found)
```json
{
  "success": true,
  "message": "No flights found for the requested criteria",
  "flights": []
}
```

### Error Response
```json
{
  "success": false,
  "error": "Origin and destination cannot be identical"
}
```

---

## 📝 Examples

### Run All Examples
```bash
npm test
```

### Specific Examples in examples.js
```javascript
await exampleBasicRoundTrip();      // Basic search
await exampleOneWay();               // One-way flight
await exampleFamilyTrip();           // Multiple passengers
await exampleDirectFlightsOnly();    // Direct flights
await exampleBusinessClass();        // Premium cabin
await exampleValidationError();      // Error handling
```

---

## 🧪 Testing

### Test Validation Rules
```bash
node tests/test-utils.js
```

### Manual Testing
Edit `src/index.js` to test your own parameters:

```javascript
const searchRequest = {
  origin: 'DEL',
  destination: 'BOM',
  departureDate: '2026-08-15',
  // ... your parameters
};

const result = await agent.search(searchRequest);
console.log(JSON.stringify(result, null, 2));
```

Then run: `npm start`

---

## 🐛 Troubleshooting

### "Invalid API key" Error
```
✗ Check SERPAPI_KEY in .env file
✓ Verify API key is correct
✓ Ensure SerpAPI account is active
✓ Test API key in SerpAPI dashboard
```

### "No flights found"
```
✓ Check dates are valid (format: YYYY-MM-DD)
✓ Verify airport codes (use IATA codes)
✓ Try relaxing filters (remove directFlightsOnly)
✓ Check if SerpAPI has data for that route
```

### Network Error
```
✓ Check internet connection
✓ Verify SerpAPI is accessible
✓ Try again after a moment
```

---

## 📚 Learning Path

### Level 1: Basics (Start Here!)
1. Read this file (GETTING_STARTED.md)
2. Run `npm test` to see examples
3. Try the "Use Cases" section above
4. Edit `src/index.js` and run `npm start`

### Level 2: Advanced Usage
1. Read docs/README.md (complete documentation)
2. Review docs/QUICK_REFERENCE.md
3. Explore all examples in src/examples.js
4. Study src/config/config.js for configuration options

### Level 3: Customization
1. Read docs/PROJECT_STRUCTURE.md
2. Extend FlightSearchAgent class
3. Add custom sorting/filtering logic
4. Integrate into your application

---

## 💡 Pro Tips

1. **Date Format** - Always use YYYY-MM-DD (e.g., 2026-08-15)
2. **Airport Codes** - Use IATA codes (3 letters)
3. **Batch Searches** - Search multiple routes with Promise.all()
4. **Caching** - Store results to avoid repeated API calls
5. **Error Handling** - Always check `success` field
6. **Rate Limiting** - Be mindful of API quota (free tier: 100/month)

---

## 🔗 Resources

- **SerpAPI Docs:** https://serpapi.com/docs
- **IATA Airport Codes:** https://en.wikipedia.org/wiki/List_of_airports_by_IATA_code
- **ISO Currency Codes:** https://en.wikipedia.org/wiki/ISO_4217

---

## 📖 Full Documentation

For complete documentation, see:
- **docs/README.md** - Complete guide with examples
- **docs/QUICK_REFERENCE.md** - API reference
- **docs/PROJECT_STRUCTURE.md** - Architecture details

---

## ✨ Next Steps

1. ✅ Install dependencies: `npm install`
2. ✅ Add API key to `.env`
3. ✅ Run examples: `npm test`
4. ✅ Try your first search: `npm start`
5. ✅ Read docs/README.md for advanced usage
6. ✅ Integrate into your project

---

**Happy Searching! 🎉**

For help, check the documentation files or review src/examples.js
