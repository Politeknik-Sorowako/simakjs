import { describe, expect, it } from 'bun:test';
import {
  cbtAttempts,
  cbtExams,
  cbtParticipants,
  cbtQuestionBanks,
  cbtQuestionOptions,
  cbtQuestions,
  cbtQuestionTopics,
  cbtSchedules,
} from '../models/cbt-schema';
import { cbtDb, cbtPool } from '../utils/cbt-db';

describe('CBT Database Foundation & Schema', () => {
  it('cbtDb dan cbtPool harus terdefinisi dengan baik', () => {
    expect(cbtPool).toBeDefined();
    expect(cbtDb).toBeDefined();
  });

  it('tabel-tabel inti CBT harus terdaftar dalam skema', () => {
    expect(cbtQuestionBanks).toBeDefined();
    expect(cbtQuestionTopics).toBeDefined();
    expect(cbtQuestions).toBeDefined();
    expect(cbtQuestionOptions).toBeDefined();
    expect(cbtExams).toBeDefined();
    expect(cbtSchedules).toBeDefined();
    expect(cbtParticipants).toBeDefined();
    expect(cbtAttempts).toBeDefined();
  });
});
