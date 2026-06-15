/**
 * Unit test for Hotel Search Agent
 */

const { HotelSearchAgent } = require('../../../src/agents/HotelSearchAgent');

describe('Hotel Search Agent Unit Tests', () => {
  let agent;

  beforeEach(() => {
    agent = new HotelSearchAgent({ serpApiKey: 'test_key' });
  });

  test('should rank hotels correctly based on score', () => {
    const mockHotels = [
      { name: 'Hotel Cheap', pricePerNight: 1000, rating: 3.5, amenities: ['Wifi'] },
      { name: 'Hotel Luxury', pricePerNight: 9000, rating: 4.8, amenities: ['Wifi', 'Pool', 'Gym', 'Spa'] },
      { name: 'Hotel Balanced', pricePerNight: 3000, rating: 4.5, amenities: ['Wifi', 'Pool', 'Gym'] }
    ];

    const ranked = agent.rankHotels(mockHotels);
    
    expect(ranked.length).toBe(3);
    // The balanced hotel is expected to score best overall due to price + rating + amenities weight combo
    expect(ranked[0].name).toBe('Hotel Balanced');
    expect(ranked[0].score).toBeDefined();
  });

  test('should generate detailed choose reasoning', () => {
    const hotel = {
      name: 'Test Inn',
      pricePerNight: 2500,
      currency: 'INR',
      rating: 4.6,
      amenities: ['Wifi', 'AC', 'Breakfast', 'Parking', 'Pool'],
      distanceFromCenter: '1.5 km'
    };

    const reason = agent.generateReason(hotel);
    expect(reason).toContain('Test Inn');
    expect(reason).toContain('exceptional rating of 4.6/5');
    expect(reason).toContain('INR 2500/night');
  });
});
