export type TravellerLevel = { label: string; level: 1 | 2 | 3 | 4 };

// Level by published journeys OR total stops, whichever reaches the higher tier.
const tiers: { journeys: number; stops: number; label: string; level: 2 | 3 | 4 }[] = [
  { journeys: 10, stops: 50, label: 'Globetrotter', level: 4 },
  { journeys: 5, stops: 20, label: 'Trailblazer', level: 3 },
  { journeys: 2, stops: 5, label: 'Explorer', level: 2 },
];

export function travellerLevel(journeys: { stops: unknown[] }[]): TravellerLevel {
  const stops = journeys.reduce((sum, journey) => sum + (Array.isArray(journey.stops) ? journey.stops.length : 0), 0);
  const tier = tiers.find(item => journeys.length >= item.journeys || stops >= item.stops);
  return tier ? { label: tier.label, level: tier.level } : { label: 'New Explorer', level: 1 };
}
