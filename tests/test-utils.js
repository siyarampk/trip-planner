/**
 * Flight Search Agent - Test Utilities
 * 
 * Helper functions for testing the Flight Search Agent
 */

const FlightSearchAgent = require('../src/agents/FlightSearchAgent');

class TestUtils {
  /**
   * Create test agent with mock API key
   */
  static createTestAgent() {
    return new FlightSearchAgent(process.env.SERPAPI_KEY || 'test_key');
  }

  /**
   * Valid test request
   */
  static getValidRequest() {
    return {
      origin: 'DEL',
      destination: 'BOM',
      departureDate: '2026-08-15',
      returnDate: '2026-08-20',
      tripType: 'round_trip',
      adults: 1,
      currency: 'INR',
      maxResults: 5
    };
  }

  /**
   * Test validation with various invalid scenarios
   */
  static runValidationTests(agent) {
    const tests = [
      {
        name: 'Missing origin',
        request: { destination: 'BOM', departureDate: '2026-08-15' },
        expectError: true
      },
      {
        name: 'Missing destination',
        request: { origin: 'DEL', departureDate: '2026-08-15' },
        expectError: true
      },
      {
        name: 'Missing departure date',
        request: { origin: 'DEL', destination: 'BOM' },
        expectError: true
      },
      {
        name: 'Same origin and destination',
        request: { origin: 'DEL', destination: 'DEL', departureDate: '2026-08-15' },
        expectError: true
      },
      {
        name: 'Past departure date',
        request: { origin: 'DEL', destination: 'BOM', departureDate: '2020-08-15' },
        expectError: true
      },
      {
        name: 'Invalid trip type',
        request: {
          origin: 'DEL',
          destination: 'BOM',
          departureDate: '2026-08-15',
          tripType: 'invalid'
        },
        expectError: true
      },
      {
        name: 'Invalid cabin class',
        request: {
          origin: 'DEL',
          destination: 'BOM',
          departureDate: '2026-08-15',
          cabinClass: 'invalid'
        },
        expectError: true
      },
      {
        name: 'Zero passengers',
        request: {
          origin: 'DEL',
          destination: 'BOM',
          departureDate: '2026-08-15',
          adults: 0
        },
        expectError: true
      },
      {
        name: 'Valid request',
        request: this.getValidRequest(),
        expectError: false
      }
    ];

    console.log('\n🧪 Running Validation Tests...\n');

    let passed = 0;
    let failed = 0;

    tests.forEach((test, index) => {
      const validation = agent.validateRequest(test.request);
      const isValid = validation.valid;
      const hasError = !isValid;

      const testPassed = hasError === test.expectError;

      if (testPassed) {
        console.log(`✅ Test ${index + 1}: ${test.name}`);
        passed++;
      } else {
        console.log(`❌ Test ${index + 1}: ${test.name}`);
        if (test.expectError) {
          console.log(`   Expected error but got valid result`);
        } else {
          console.log(`   Expected valid result but got error: ${validation.errors?.join(', ')}`);
        }
        failed++;
      }
    });

    console.log(`\n📊 Results: ${passed} passed, ${failed} failed out of ${tests.length} tests`);
    return { passed, failed, total: tests.length };
  }

  /**
   * Test SerpAPI query building
   */
  static testQueryBuilder(agent) {
    console.log('\n🔨 Testing SerpAPI Query Builder...\n');

    const testCases = [
      {
        name: 'Round-trip INR',
        request: {
          origin: 'DEL',
          destination: 'BOM',
          departureDate: '2026-08-15',
          returnDate: '2026-08-20',
          tripType: 'round_trip',
          adults: 1,
          currency: 'INR',
          cabinClass: 'economy'
        }
      },
      {
        name: 'One-way USD',
        request: {
          origin: 'NYC',
          destination: 'LAX',
          departureDate: '2026-09-10',
          tripType: 'one_way',
          adults: 2,
          children: 1,
          currency: 'USD',
          cabinClass: 'business'
        }
      }
    ];

    testCases.forEach((test, index) => {
      console.log(`Test ${index + 1}: ${test.name}`);
      const query = agent.buildSerpApiQuery(test.request);
      console.log(JSON.stringify(query, null, 2));
      console.log('');
    });
  }

  /**
   * Test duration parsing
   */
  static testDurationParsing(agent) {
    console.log('\n⏱️  Testing Duration Parsing...\n');

    const testDurations = [
      '2h 10m',
      '1h 30m',
      '12h 45m',
      '24h 0m',
      '30m',
      '1h 0m'
    ];

    testDurations.forEach(duration => {
      const minutes = agent.parseDuration(duration);
      console.log(`${duration} = ${minutes} minutes`);
    });
  }

  /**
   * Test response format validation
   */
  static validateResponseFormat(response) {
    console.log('\n📋 Validating Response Format...\n');

    const checks = [
      { name: 'Has success field', check: 'success' in response },
      { name: 'Success is boolean', check: typeof response.success === 'boolean' },
      {
        name: 'Has error or flights',
        check: 'error' in response || 'flights' in response
      }
    ];

    if (response.success) {
      checks.push(
        { name: 'Has searchSummary', check: 'searchSummary' in response },
        { name: 'Has flights array', check: Array.isArray(response.flights) },
        {
          name: 'Each flight has required fields',
          check:
            response.flights.length === 0 ||
            response.flights.every(
              f =>
                f.airline &&
                f.departureAirport &&
                f.arrivalAirport &&
                typeof f.price === 'number'
            )
        }
      );
    }

    let passed = 0;
    checks.forEach((check, index) => {
      if (check.check) {
        console.log(`✅ ${check.name}`);
        passed++;
      } else {
        console.log(`❌ ${check.name}`);
      }
    });

    console.log(`\n✨ Format validation: ${passed}/${checks.length} checks passed`);
  }

  /**
   * Benchmark response time
   */
  static async benchmarkSearch(agent, request) {
    console.log('\n⚡ Benchmarking Search Performance...\n');

    const startTime = Date.now();
    const result = await agent.search(request);
    const endTime = Date.now();
    const duration = endTime - startTime;

    console.log(`Search completed in ${duration}ms`);
    console.log(`Results: ${result.totalResults || 0} flights found`);

    return { duration, result };
  }

  /**
   * Run comprehensive test suite
   */
  static async runFullTestSuite(agent) {
    console.log('🚀 Flight Search Agent - Full Test Suite\n');
    console.log('='.repeat(50));

    // Validation tests
    this.runValidationTests(agent);

    // Query builder tests
    this.testQueryBuilder(agent);

    // Duration parsing tests
    this.testDurationParsing(agent);

    console.log('\n' + '='.repeat(50));
    console.log('✅ Test Suite Completed!');
  }
}

module.exports = TestUtils;

// Run if executed directly
if (require.main === module) {
  require('dotenv').config();

  const agent = TestUtils.createTestAgent();
  TestUtils.runFullTestSuite(agent);
}
