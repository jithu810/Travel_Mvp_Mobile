import AsyncStorage from '@react-native-async-storage/async-storage';
import { isJourneyId } from '../discovery/model';
import { createOutboxStore } from './outbox';

// Unsent messages live on this phone only (per signed-in user) until the server confirms them.
export const chatOutbox = createOutboxStore(AsyncStorage);
export const clearChatOutbox = (userId: string) => isJourneyId(userId) ? chatOutbox.clearUser(userId) : Promise.resolve();
