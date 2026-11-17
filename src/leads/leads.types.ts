import type { Channel } from '@prisma/client';

export type LeadScoreValue = 'cold' | 'warm' | 'hot';
export type LeadPipelineStatusValue = 'new' | 'contacted' | 'viewing_booked' | 'won' | 'lost' | 'spam';
export type BuyerTypeValue = 'end_user' | 'investor';

export interface LeadRecord {
  id: string;
  tenantId: string;
  conversationId?: string;
  intent?: 'buy' | 'rent';
  budgetMin?: number;
  budgetMax?: number;
  currency?: string;
  area?: string;
  bedrooms?: number;
  propertyType?: string;
  timeline?: string;
  buyerType?: BuyerTypeValue;
  isInvestor?: boolean;
  name?: string;
  phone?: string;
  language?: string;
  sourceChannel?: Channel;
  listingOfInterest?: string;
  score: LeadScoreValue;
  scoreReasons: string[];
  previousScore?: LeadScoreValue;
  status: LeadPipelineStatusValue;
  firstContactAt?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface LeadMergeFields {
  conversationId?: string | null;
  intent?: 'buy' | 'rent' | null;
  budgetMin?: number | null;
  budgetMax?: number | null;
  currency?: string | null;
  area?: string | null;
  bedrooms?: number | null;
  propertyType?: string | null;
  timeline?: string | null;
  buyerType?: BuyerTypeValue | null;
  isInvestor?: boolean | null;
  name?: string | null;
  phone?: string | null;
  language?: string | null;
  sourceChannel?: Channel | null;
  listingOfInterest?: string | null;
}

export interface LeadScoringSignalsInput {
  viewingRequest?: boolean;
  askedForHuman?: boolean;
  inboundTurns?: number;
  explicitViewingIntent?: boolean;
  handoffReason?: string;
}

export interface LeadUpsertInput extends LeadMergeFields {
  /** Customer contact ref (phone). Required to resolve the (tenant, phone) lead. */
  channelContactRef: string;
  signals?: LeadScoringSignalsInput;
  scoringConfig?: unknown;
}

export interface LeadUpsertResult {
  lead: LeadRecord;
  previousScore?: LeadScoreValue;
  becameHot: boolean;
  meaningfulUpgrade: boolean;
  scoreChanged: boolean;
}

export interface LeadListFilters {
  status?: LeadPipelineStatusValue;
  score?: LeadScoreValue;
  language?: string;
  from?: Date;
  to?: Date;
  limit?: number;
  offset?: number;
}
