// One pending "start this trip" request from a journey page, in memory only. It is not a route
// parameter, so an outside link can open Travel Mode but never start a trip or turn on GPS.
let pending: string | null = null;
export const requestTripStart = (journeyId: string) => { pending = journeyId; };
export const tripStartRequested = (journeyId: string) => pending === journeyId;
export const clearTripStart = (journeyId: string) => { if (pending === journeyId) pending = null; };
