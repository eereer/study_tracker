import { describe, expect, it } from 'vitest';
import {
  dedupeItems,
  normalizeContentToc,
  normalizeDropboxFolders,
  normalizeQuizzes,
} from '../extension/src/normalize.js';

describe('Brightspace Extension Normalization', () => {
  const origin = 'https://elearning.wmich.edu';

  it('normalizes dropbox folders with due dates and filters out undated folders', () => {
    const items = normalizeDropboxFolders({
      orgUnitId: 4001,
      courseName: 'CHEM 3750',
      origin,
      folders: [
        { Id: 11, Name: 'Lab 1 Report', DueDate: '2026-10-20T23:59:00Z' },
        { Id: 12, Name: 'Optional Bonus', DueDate: null, EndDate: null },
        { Id: 13, Name: 'Lab 2 Report', EndDate: '2026-10-27T23:59:00Z' },
      ],
    });

    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({
      uid: 'bs:dropbox:4001:11',
      title: 'Lab 1 Report',
      course_name: 'CHEM 3750',
      item_type: 'assignment',
      official_due_date: '2026-10-20T23:59:00.000Z',
    });
    expect(items[0].url).toContain('elearning.wmich.edu/d2l/lms/dropbox');
  });

  it('normalizes active quizzes from Objects wrapper or array', () => {
    const items = normalizeQuizzes({
      orgUnitId: 4002,
      courseName: 'BIOS 3500',
      origin,
      quizzesPayload: {
        Objects: [
          { QuizId: 91, Name: 'Quiz 1', DueDate: '2026-10-22T23:59:00Z', IsActive: true },
          { QuizId: 92, Name: 'Hidden Quiz', DueDate: '2026-10-23T23:59:00Z', IsActive: false },
        ],
      },
    });

    expect(items).toHaveLength(1);
    expect(items[0].uid).toBe('bs:quiz:4002:91');
    expect(items[0].item_type).toBe('quiz');
  });

  it('recursively extracts dated content topics from TOC and dedupes by uid', () => {
    const tocItems = normalizeContentToc({
      orgUnitId: 4003,
      courseName: 'PHYS 1130',
      origin,
      toc: {
        Modules: [
          {
            Topics: [
              { TopicId: 501, Title: 'Pre-lab Reading', DueDateTime: '2026-10-19T12:00:00Z' },
            ],
            Modules: [
              {
                Topics: [
                  { TopicId: 502, Title: 'Nested Worksheet', EndDateTime: '2026-10-21T12:00:00Z' },
                ],
              },
            ],
          },
        ],
      },
    });

    expect(tocItems).toHaveLength(2);
    const deduped = dedupeItems([...tocItems, tocItems[0]]);
    expect(deduped).toHaveLength(2);
  });
});
