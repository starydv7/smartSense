import { createDatabase, type Database } from '@smartsense/database';

import { openNodeSqlite } from '../../database/testing/nodeSqlite';
import type { Answers, QuestionnaireDefinition, ResponseAnswers } from '../src/definition';
import { questionnaireMigration } from '../src/storage';

/**
 * Generic test questionnaire: shared sections answered once, then repeatable sections
 * answered per member. Neutral content; it models no real questionnaire.
 */
export const testDefinition: QuestionnaireDefinition = {
  schemaVersion: 1,
  id: 'test-form',
  version: 1,
  title: 'Test form',
  repeat: { itemLabel: 'Member', titleQuestionId: 'm-name' },
  sections: [
    {
      id: 'site',
      title: 'Site',
      questions: [
        {
          id: 's-name',
          type: 'text',
          label: 'Site name',
          required: true,
          minLength: 2,
          maxLength: 40,
        },
        { id: 's-date', type: 'date', label: 'Visit date', required: true, minDate: '2020-01-01' },
        { id: 's-count', type: 'number', label: 'Member count', required: true, min: 0, max: 30 },
        { id: 's-flag', type: 'yes_no', label: 'Flag raised?', required: true },
        {
          id: 's-note',
          type: 'text',
          label: 'Flag note',
          required: true,
          visibleWhen: { question: 's-flag', op: 'equals', value: true },
        },
      ],
    },
    {
      id: 'site-extra',
      title: 'Site extra',
      questions: [
        {
          id: 's-kind',
          type: 'single_choice',
          label: 'Kind',
          options: [
            { value: 'a', label: 'Kind A' },
            { value: 'b', label: 'Kind B' },
            { value: 'c', label: 'Kind C' },
          ],
        },
        {
          id: 's-kind-c',
          type: 'text',
          label: 'Kind C detail',
          visibleWhen: { question: 's-kind', op: 'equals', value: 'c' },
        },
      ],
    },
    {
      id: 'member-basics',
      title: 'Member basics',
      repeatable: true,
      questions: [
        { id: 'm-name', type: 'text', label: 'Member name', required: true },
        { id: 'm-age', type: 'number', label: 'Member age', required: true, min: 0, max: 120 },
        {
          id: 'm-group',
          type: 'single_choice',
          label: 'Group',
          options: ['g1', 'g2', 'g3', 'g4', 'g5', 'g6'].map((value) => ({
            value,
            label: value.toUpperCase(),
          })),
        },
      ],
    },
    {
      id: 'member-details',
      title: 'Member details',
      repeatable: true,
      questions: [
        {
          id: 'm-items',
          type: 'multi_choice',
          label: 'Items',
          required: true,
          minSelected: 1,
          maxSelected: 3,
          options: [
            { value: 'x', label: 'Item X' },
            { value: 'y', label: 'Item Y' },
            { value: 'z', label: 'Item Z' },
            { value: 'other', label: 'Other item' },
          ],
        },
        {
          id: 'm-items-other',
          type: 'text',
          label: 'Other item detail',
          required: true,
          visibleWhen: { question: 'm-items', op: 'includes', value: 'other' },
        },
        { id: 'm-flag', type: 'yes_no', label: 'Member flag?' },
        {
          id: 'm-reason',
          type: 'text',
          label: 'Reason',
          required: true,
          // Nested AND/OR, and a reference from a member back to a shared answer.
          visibleWhen: {
            all: [
              { question: 'm-flag', op: 'equals', value: false },
              {
                any: [
                  { question: 'm-age', op: 'gte', value: 18 },
                  { question: 's-flag', op: 'equals', value: true },
                ],
              },
            ],
          },
        },
      ],
    },
  ],
};

/** Shared answers that are valid with no conditional questions shown. */
export const validShared: Answers = {
  's-name': 'North',
  's-date': '2024-05-01',
  's-count': 2,
  's-flag': false,
};

/** Member answers that are valid with no conditional questions shown. */
export const validMember: Answers = { 'm-name': 'Ann', 'm-age': 30, 'm-items': ['x'] };

/** A complete, valid response with two members. */
export const validResponse: ResponseAnswers = {
  shared: validShared,
  instances: [
    { id: 'instance-1', answers: validMember },
    { id: 'instance-2', answers: { ...validMember, 'm-name': 'Bo', 'm-age': 12 } },
  ],
};

/** Opens an in-memory database with the questionnaire tables, or a file when `location` is given. */
export async function openQuestionnaireDatabase(location?: string): Promise<Database> {
  const database = createDatabase({
    name: 'questionnaire.db',
    openConnection: openNodeSqlite(location),
    migrations: [questionnaireMigration(1)],
  });
  const opened = await database.open();
  if (!opened.ok) throw opened.error;
  return database;
}
