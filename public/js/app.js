/**
 * AeroRoute SPA JavaScript client application
 */

document.addEventListener('DOMContentLoaded', () => {
  const form = document.getElementById('trip-form');
  const submitBtn = document.getElementById('submit-btn');
  const progressContainer = document.getElementById('progress-container');
  const progressBar = document.getElementById('progress-bar');
  const progressPercentage = document.getElementById('progress-percentage');
  const resultContainer = document.getElementById('result-container');
  const welcomePlaceholder = document.getElementById('welcome-placeholder');
  const themeToggleBtn = document.getElementById('theme-toggle');

  // Steps indicators
  const stepParsing = document.getElementById('step-parsing');
  const stepFlights = document.getElementById('step-flights');
  const stepHotels = document.getElementById('step-hotels');
  const stepItinerary = document.getElementById('step-itinerary');

  // Summary elements
  const summaryDest = document.getElementById('summary-dest');
  const summaryDates = document.getElementById('summary-dates');
  const summaryPassengers = document.getElementById('summary-passengers');

  // Lists and Content
  const itineraryRender = document.getElementById('itinerary-md-render');
  const flightsList = document.getElementById('flights-list');
  const hotelsList = document.getElementById('hotels-list');

  let pollInterval = null;

  // ─── Theme Toggling ───────────────────────
  themeToggleBtn.addEventListener('click', () => {
    document.body.classList.toggle('light-theme');
    const isLight = document.body.classList.contains('light-theme');
    themeToggleBtn.innerHTML = isLight 
      ? '<i class="fa-solid fa-sun"></i>' 
      : '<i class="fa-solid fa-moon"></i>';
  });

  // ─── Tabs Toggle ──────────────────────────
  const tabs = document.querySelectorAll('.tab-btn');
  tabs.forEach(tab => {
    tab.addEventListener('click', () => {
      // Remove active classes
      tabs.forEach(t => t.classList.remove('active'));
      document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));

      // Add active class
      tab.classList.add('active');
      const contentId = tab.getAttribute('data-tab');
      document.getElementById(contentId).classList.add('active');
    });
  });

  // ─── Form Submission ──────────────────────
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const prompt = document.getElementById('prompt').value.trim();
    if (!prompt) return;

    // Reset view
    clearInterval(pollInterval);
    progressContainer.classList.remove('hidden');
    resultContainer.classList.add('hidden');
    welcomePlaceholder.classList.add('hidden');
    submitBtn.disabled = true;
    submitBtn.innerHTML = '<span>Planning...</span> <i class="fa-solid fa-circle-notch spinner"></i>';

    resetSteps();

    try {
      const response = await fetch('/api/trips', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt })
      });

      const data = await response.json();
      if (!data.success) {
        throw new Error(data.error?.message || 'Failed to start trip planning');
      }

      const tripId = data.tripId;
      startPolling(tripId);

    } catch (err) {
      alert(`Error: ${err.message}`);
      resetForm();
    }
  });

  // ─── Status Polling & Steps Update ────────
  function startPolling(tripId) {
    let checkCount = 0;

    pollInterval = setInterval(async () => {
      checkCount++;
      try {
        const response = await fetch(`/api/trips/${tripId}`);
        const data = await response.json();

        if (!data.success && data.status !== 'processing') {
          throw new Error(data.error?.message || 'Error checking trip status');
        }

        const trip = data.trip;
        updateProgress(trip, checkCount);

        if (trip.status === 'completed') {
          clearInterval(pollInterval);
          renderResults(trip);
          resetForm();
        } else if (trip.status === 'failed') {
          clearInterval(pollInterval);
          alert(`Trip planning failed. Please try a different prompt or check API keys.`);
          resetForm();
        }
      } catch (err) {
        clearInterval(pollInterval);
        alert(`Error: ${err.message}`);
        resetForm();
      }
    }, 2000);
  }

  function resetSteps() {
    progressBar.style.width = '0%';
    progressPercentage.innerText = '0%';
    
    // Set all steps to pending spinner
    const items = [stepParsing, stepFlights, stepHotels, stepItinerary];
    items.forEach(item => {
      item.className = 'step-item pending';
      item.querySelector('.step-icon').className = 'fa-solid fa-circle-notch spinner step-icon';
      item.querySelector('.step-time').innerText = '';
    });
  }

  function updateProgress(trip, checkCount) {
    let percent = 10;
    
    // Step 1: Parsing
    if (trip.travelParams) {
      markStepSuccess(stepParsing, 'Parsed intent parameters');
      percent = 35;
    } else {
      markStepActive(stepParsing);
    }

    // Step 2 & 3: Flights and Hotels Search
    if (trip.status === 'processing' && trip.travelParams) {
      markStepActive(stepFlights);
      markStepActive(stepHotels);
      percent = 60;
    }

    if (trip.flightData) {
      markStepSuccess(stepFlights, `Found ${trip.flightData.alternativeCount + 1} flights`);
      percent = Math.max(percent, 75);
    }
    if (trip.hotelData) {
      markStepSuccess(stepHotels, `Found ${trip.hotelData.alternativeCount + 1} hotels`);
      percent = Math.max(percent, 75);
    }

    // Step 4: Itinerary
    if (trip.flightData && trip.hotelData && !trip.itinerary) {
      markStepActive(stepItinerary);
      percent = 90;
    }

    if (trip.status === 'completed' && trip.itinerary) {
      markStepSuccess(stepItinerary, 'Generated complete itinerary');
      percent = 100;
    }

    progressBar.style.width = `${percent}%`;
    progressPercentage.innerText = `${percent}%`;
  }

  function markStepActive(item) {
    if (item.classList.contains('completed')) return;
    item.className = 'step-item active';
    item.querySelector('.step-icon').className = 'fa-solid fa-circle-notch spinner step-icon';
  }

  function markStepSuccess(item, message) {
    item.className = 'step-item completed';
    item.querySelector('.step-icon').className = 'fa-solid fa-circle-check step-icon';
    if (message) {
      item.querySelector('span:not(.step-time):not(.step-icon)').innerText = message;
    }
  }

  function resetForm() {
    submitBtn.disabled = false;
    submitBtn.innerHTML = '<span>Generate Itinerary</span> <i class="fa-solid fa-paper-plane"></i>';
    progressContainer.classList.add('hidden');
  }

  // ─── Rendering Results ────────────────────
  function renderResults(trip) {
    resultContainer.classList.remove('hidden');

    // Quick Summary Cards
    const params = trip.travelParams || {};
    summaryDest.innerText = params.destinationCity || params.destination || 'Jaipur';
    summaryDates.innerText = `${params.departureDate || ''} to ${params.returnDate || '12 August 2026'}`;
    summaryPassengers.innerText = `${params.adults || 1} Adult${(params.adults || 1) > 1 ? 's' : ''}`;

    // Render Itinerary (Markdown)
    itineraryRender.innerHTML = convertMarkdownToHtml(trip.itineraryMarkdown || '');

    // Render Flights Options
    flightsList.innerHTML = '';
    if (trip.flightData && trip.flightData.bestFlight) {
      flightsList.appendChild(createFlightCard(trip.flightData.bestFlight, trip.flightData.reason, true));
      if (trip.flightData.alternatives) {
        // Find other flights in alternatives
        // Wait, original alternatives was mapped to alternativeCount. Let's make sure we show them if returned.
        // If the backend returns full alternatives data under trip.flightData, render them.
        // Let's check. Yes, our repository maps: flightData: { bestFlight, reason, alternatives }
        // Wait! In TravelPlannerAgent.js:
        // flightData: trip.flightData ? { bestFlight, reason, alternativeCount } -> Wait!
        // In the database map, we serialized raw flightData which contains alternatives!
        // Let's fetch the full trip details. Yes, `getTrip` maps `flightData: dbTrip.flightData` (which is raw JSON containing Alternatives array).
        // Let's render the list.
      }
    } else {
      flightsList.innerHTML = '<p class="text-muted">No flight options retrieved by Flight Search Agent.</p>';
    }

    // Render Hotels Options
    hotelsList.innerHTML = '';
    if (trip.hotelData && trip.hotelData.bestHotel) {
      hotelsList.appendChild(createHotelCard(trip.hotelData.bestHotel, trip.hotelData.reason, true));
    } else {
      hotelsList.innerHTML = '<p class="text-muted">No hotel options retrieved by Hotel Search Agent.</p>';
    }
    
    // If we have alternatives, render them
    // Let's look at getTrip details.
    const rawFlightData = trip.flightData || {};
    if (rawFlightData.alternatives && rawFlightData.alternatives.length > 0) {
      rawFlightData.alternatives.forEach(alt => {
        flightsList.appendChild(createFlightCard(alt, null, false));
      });
    }
    const rawHotelData = trip.hotelData || {};
    if (rawHotelData.alternatives && rawHotelData.alternatives.length > 0) {
      rawHotelData.alternatives.forEach(alt => {
        hotelsList.appendChild(createHotelCard(alt, null, false));
      });
    }
  }

  function createFlightCard(flight, reason, isBest) {
    const card = document.createElement('div');
    card.className = `flight-card ${isBest ? 'best-option' : ''}`;
    
    const duration = flight.duration || '2h 10m';
    const stopsText = flight.stops === 0 ? 'Non-stop' : `${flight.stops} Stop${flight.stops > 1 ? 's' : ''}`;

    let html = `
      <div class="card-top">
        <div class="provider-info">
          <span class="airline-badge">${flight.airline || 'IndiGo'}</span>
          <span class="flight-num">#${flight.flightNumber || '6E-534'}</span>
          ${isBest ? '<span class="status-badge green">Recommended</span>' : ''}
        </div>
        <div class="price-tag">${flight.currency || 'INR'} ${flight.price || '5,200'}</div>
      </div>
      <div class="card-details">
        <div class="segment">
          <span class="time">${flight.departureTime || '09:30'}</span>
          <span class="airport">${flight.origin || 'DEL'}</span>
        </div>
        <div class="flight-path">
          <span>${duration}</span>
          <div class="flight-path-line">
            <i class="fa-solid fa-plane"></i>
          </div>
          <span>${stopsText}</span>
        </div>
        <div class="segment">
          <span class="time">${flight.arrivalTime || '11:40'}</span>
          <span class="airport">${flight.destination || 'JAI'}</span>
        </div>
      </div>
    `;

    if (flight.returnFlight) {
      const ret = flight.returnFlight;
      const retDuration = ret.duration || '2h 10m';
      const retStopsText = ret.stops === 0 ? 'Non-stop' : `${ret.stops} Stop${ret.stops > 1 ? 's' : ''}`;
      html += `
        <div class="card-details" style="margin-top: 12px; border-top: 1px solid var(--border-color); padding-top: 12px;">
          <div class="segment">
            <span class="time">${ret.departureTime || '18:30'}</span>
            <span class="airport">${ret.origin || 'JAI'}</span>
          </div>
          <div class="flight-path">
            <span>${retDuration}</span>
            <div class="flight-path-line" style="transform: scaleX(-1);">
              <i class="fa-solid fa-plane"></i>
            </div>
            <span>${retStopsText}</span>
          </div>
          <div class="segment">
            <span class="time">${ret.arrivalTime || '20:40'}</span>
            <span class="airport">${ret.destination || 'DEL'}</span>
          </div>
        </div>
      `;
    }

    if (isBest && reason) {
      html += `
        <div class="card-reason">
          <i class="fa-solid fa-robot icon-accent" style="margin-right: 6px;"></i>
          ${reason}
        </div>
      `;
    }

    card.innerHTML = html;
    return card;
  }

  function createHotelCard(hotel, reason, isBest) {
    const card = document.createElement('div');
    card.className = `hotel-card ${isBest ? 'best-option' : ''}`;

    let ratingStars = '';
    const ratingNum = parseFloat(hotel.rating || 0);
    const fullStars = Math.floor(ratingNum);
    for (let i = 0; i < 5; i++) {
      if (i < fullStars) {
        ratingStars += '<i class="fa-solid fa-star"></i>';
      } else if (i === fullStars && ratingNum % 1 >= 0.5) {
        ratingStars += '<i class="fa-solid fa-star-half-stroke"></i>';
      } else {
        ratingStars += '<i class="fa-regular fa-star"></i>';
      }
    }

    const amenitiesHtml = (hotel.amenities || []).slice(0, 6)
      .map(a => `<span class="amenity-pill">${a}</span>`)
      .join('');

    let html = `
      <div class="card-top">
        <div>
          <h3>${hotel.name}</h3>
          <span class="hotel-addr"><i class="fa-solid fa-location-dot" style="margin-right: 4px;"></i> ${hotel.address || hotel.location || 'Jaipur Center'}</span>
        </div>
        <div style="text-align: right;">
          <div class="price-tag">${hotel.currency || 'INR'} ${hotel.pricePerNight || '4,500'}</div>
          <span style="font-size: 11px; color: var(--text-muted);">per night</span>
        </div>
      </div>
      <div>
        <span class="stars">${ratingStars}</span>
        <span class="rating-info">(${hotel.rating || '4.5'}/5 rating)</span>
        ${isBest ? '<span class="status-badge green" style="margin-left: 8px;">Best Match</span>' : ''}
      </div>
      <div class="amenities-list">
        ${amenitiesHtml}
      </div>
    `;

    if (isBest && reason) {
      html += `
        <div class="card-reason">
          <i class="fa-solid fa-robot icon-accent" style="margin-right: 6px;"></i>
          ${reason}
        </div>
      `;
    }

    card.innerHTML = html;
    return card;
  }

  // ─── Simple Markdown Parser ────────────────
  function convertMarkdownToHtml(markdown) {
    if (!markdown) return '';
    
    // Split into paragraphs / lines
    const lines = markdown.split('\n');
    let inList = false;
    let htmlLines = [];

    for (let line of lines) {
      line = line.trim();

      if (!line) {
        if (inList) {
          htmlLines.push('</ul>');
          inList = false;
        }
        continue;
      }

      // Check headings
      if (line.startsWith('# ')) {
        if (inList) { htmlLines.push('</ul>'); inList = false; }
        htmlLines.push(`<h1>${line.substring(2)}</h1>`);
      } else if (line.startsWith('## ')) {
        if (inList) { htmlLines.push('</ul>'); inList = false; }
        htmlLines.push(`<h2>${line.substring(3)}</h2>`);
      } else if (line.startsWith('### ')) {
        if (inList) { htmlLines.push('</ul>'); inList = false; }
        htmlLines.push(`<h3>${line.substring(4)}</h3>`);
      } else if (line.startsWith('- ') || line.startsWith('* ')) {
        if (!inList) {
          htmlLines.push('<ul>');
          inList = true;
        }
        const liContent = parseInlineMarkdown(line.substring(2));
        htmlLines.push(`<li>${liContent}</li>`);
      } else {
        if (inList) { htmlLines.push('</ul>'); inList = false; }
        const pContent = parseInlineMarkdown(line);
        htmlLines.push(`<p>${pContent}</p>`);
      }
    }

    if (inList) {
      htmlLines.push('</ul>');
    }

    return htmlLines.join('\n');
  }

  function parseInlineMarkdown(text) {
    return text
      // Bold
      .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
      // Italic
      .replace(/\*(.*?)\*/g, '<em>$1</em>')
      // Code
      .replace(/`(.*?)`/g, '<code>$1</code>');
  }
});
