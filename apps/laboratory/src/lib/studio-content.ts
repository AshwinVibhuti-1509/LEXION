import type { AdaptiveActivity, AttemptErrorCategory } from '@lexion/learning-analytics';

export type StudioActivityKind =
  'listening' | 'transcript' | 'vocabulary' | 'grammar' | 'reading' | 'mixed';

export type StudioDifficulty = 'foundation' | 'intermediate' | 'advanced';

export interface StudioActivity {
  id: string;
  kind: StudioActivityKind;
  title: string;
  topic: string;
  skill: string;
  difficulty: StudioDifficulty;
  instructions: string;
  /** Passage read aloud (and shown, except transcripts where it is the hidden reference). */
  passage: string;
  /** For transcript dictation: passage is the reference transcript and is not shown until reveal. */
  transcriptMode: boolean;
  question: string;
  choices: string[];
  correctIndex: number;
  /** Vocabulary headword for vocabulary-review history (vocabulary activities only). */
  vocabWord?: string;
  explanation: string;
  hints: string[];
  errorCategory: AttemptErrorCategory;
}

/**
 * Original LEXION Laboratory Practice Studio content (M06–M07).
 *
 * Every passage, question, hint and explanation below was written originally
 * for this repository. It is practise material, not a standardised test,
 * placement instrument or assessment service. Listening/transcript activities
 * use the learner's own browser speech synthesiser; transcript comparison is
 * word-sequence matching only and never measures pronunciation.
 */
export const STUDIO_ACTIVITIES: readonly StudioActivity[] = [
  {
    id: 'studio-listening-01',
    kind: 'listening',
    title: 'Library hours announcement',
    topic: 'listening',
    skill: 'listening for details',
    difficulty: 'foundation',
    instructions:
      'Press “Play passage” to listen, then choose the best answer. If speech playback is unavailable, open the transcript as a fallback.',
    passage:
      'The campus library opens at eight on weekdays and at ten on weekends. Students can borrow up to four books for two weeks.',
    transcriptMode: false,
    question: 'When does the library open on weekends?',
    choices: ['At eight.', 'At nine.', 'At ten.', 'At noon.'],
    correctIndex: 2,
    explanation: 'The announcement pairs “at eight” with weekdays and “at ten” with weekends.',
    hints: [
      'Listen for the two different opening times.',
      'One time belongs to weekdays; the other belongs to weekends.',
    ],
    errorCategory: 'listening',
  },
  {
    id: 'studio-listening-02',
    kind: 'listening',
    title: 'Seminar room change',
    topic: 'listening',
    skill: 'listening for a location',
    difficulty: 'foundation',
    instructions:
      'Press “Play passage” to listen to the short reminder and answer the question. You may replay it or open the transcript if audio is unavailable.',
    passage:
      'The research seminar has moved from Room 204 to the East Hall at three thirty. Bring your notes and a printed copy of the abstract.',
    transcriptMode: false,
    question: 'Where will the research seminar take place?',
    choices: ['Room 204', 'The East Hall', 'The library', 'Room 330'],
    correctIndex: 1,
    explanation:
      'Room 204 is the old location; the reminder says the seminar “has moved ... to the East Hall” at three thirty.',
    hints: ['Listen for the phrase “has moved”.', 'Three thirty is a time, not a room.'],
    errorCategory: 'listening',
  },
  {
    id: 'studio-transcript-01',
    kind: 'transcript',
    title: 'Garden closing time',
    topic: 'listening',
    skill: 'dictation and careful listening',
    difficulty: 'foundation',
    instructions:
      'Listen to the short sentence and type exactly what you hear. You can replay it, type manually, or optionally use experimental speech recognition. Comparing your transcript checks words only—not pronunciation.',
    passage: 'The quiet garden closes at sunset, so please return the tools before the bell rings.',
    transcriptMode: true,
    question: 'Type the sentence you hear.',
    choices: [],
    correctIndex: -1,
    explanation:
      'The sentence has three parts: the garden closes at sunset, the request is to return the tools, and the deadline is before the bell rings.',
    hints: [
      'There are two clauses joined by “so”.',
      'The deadline is “before the bell rings”, not after it.',
    ],
    errorCategory: 'listening',
  },
  {
    id: 'studio-transcript-02',
    kind: 'transcript',
    title: 'Friday submission reminder',
    topic: 'listening',
    skill: 'dictation and note accuracy',
    difficulty: 'intermediate',
    instructions:
      'Play the reminder and type the transcript you hear. Compare words afterwards; the score is word overlap, not a pronunciation judgement.',
    passage:
      'Please submit the revised paragraph by Friday morning, and include one clear example.',
    transcriptMode: true,
    question: 'Type the reminder you hear.',
    choices: [],
    correctIndex: -1,
    explanation:
      'The reminder names the item (the revised paragraph), the deadline (Friday morning) and one requirement (one clear example).',
    hints: [
      'The deadline is a day and a part of the day.',
      'The final request is to include one clear example.',
    ],
    errorCategory: 'listening',
  },
  {
    id: 'studio-vocab-01',
    kind: 'vocabulary',
    title: 'Meticulous notes',
    topic: 'vocabulary',
    skill: 'vocabulary in context',
    difficulty: 'foundation',
    instructions: 'Read the sentence and choose the closest meaning of the highlighted word.',
    passage:
      'Because she kept meticulous notes, the team could repeat every step of the experiment.',
    transcriptMode: false,
    question: 'What does “meticulous” most nearly mean here?',
    choices: [
      'Careful and thorough',
      'Quick and careless',
      'Loud and confident',
      'Brief and vague',
    ],
    correctIndex: 0,
    vocabWord: 'meticulous',
    explanation:
      'The result—being able to repeat every step—shows the notes were detailed and carefully kept.',
    hints: [
      'Think about why detailed notes would let the team repeat every step.',
      'The word describes careful attention to small details.',
    ],
    errorCategory: 'vocabulary',
  },
  {
    id: 'studio-vocab-02',
    kind: 'vocabulary',
    title: 'Concise summary',
    topic: 'vocabulary',
    skill: 'vocabulary in context',
    difficulty: 'foundation',
    instructions: 'Use the surrounding sentence to choose the best meaning.',
    passage: 'Her concise summary captured the argument in three sentences.',
    transcriptMode: false,
    question: 'What does “concise” most nearly mean here?',
    choices: [
      'Brief but clear',
      'Long and confusing',
      'Angry and forceful',
      'Unfinished and rough',
    ],
    correctIndex: 0,
    vocabWord: 'concise',
    explanation:
      'Capturing the argument “in three sentences” signals that the summary is short while still clear.',
    hints: ['Look at the phrase “in three sentences”.', 'The word contrasts with a long summary.'],
    errorCategory: 'vocabulary',
  },
  {
    id: 'studio-vocab-03',
    kind: 'vocabulary',
    title: 'Reluctant signature',
    topic: 'vocabulary',
    skill: 'vocabulary in context',
    difficulty: 'foundation',
    instructions: 'Read the sentence and select the best meaning for the word in quotes.',
    passage: 'He was reluctant to sign the form until he had read every clause.',
    transcriptMode: false,
    question: 'What does “reluctant” most nearly mean here?',
    choices: ['Unwilling', 'Eager', 'Unable', 'Curious'],
    correctIndex: 0,
    vocabWord: 'reluctant',
    explanation:
      'Waiting to read every clause before signing shows hesitation or unwillingness to sign yet.',
    hints: [
      'Why would someone read every clause before signing?',
      'The word describes hesitation, not inability.',
    ],
    errorCategory: 'vocabulary',
  },
  {
    id: 'studio-vocab-04',
    kind: 'vocabulary',
    title: 'Resilient team',
    topic: 'vocabulary',
    skill: 'vocabulary in context',
    difficulty: 'intermediate',
    instructions: 'Choose the meaning that fits the contrast with the setback.',
    passage: 'After the setback, the small team remained resilient and revised its plan.',
    transcriptMode: false,
    question: 'What does “resilient” most nearly mean here?',
    choices: [
      'Able to recover',
      'Easy to discourage',
      'Unwilling to change',
      'Careless with details',
    ],
    correctIndex: 0,
    vocabWord: 'resilient',
    explanation: 'Revising the plan after a setback shows the team recovered and kept going.',
    hints: [
      'The sentence says they stayed resilient after a setback.',
      'Revising the plan is a sign of recovery.',
    ],
    errorCategory: 'vocabulary',
  },
  {
    id: 'studio-grammar-01',
    kind: 'grammar',
    title: 'Each of the students',
    topic: 'agreement',
    skill: 'subject–verb agreement',
    difficulty: 'foundation',
    instructions:
      'Read the sentence and choose the revision that fixes the subject–verb agreement. Reveal a hint only if you need it.',
    passage: 'Each of the students have a printed schedule.',
    transcriptMode: false,
    question: 'Which revision is grammatically standard?',
    choices: [
      'Each of the students has a printed schedule.',
      'Each of the students having a printed schedule.',
      'Each of the students are having a printed schedule.',
      'Each of the student have a printed schedule.',
    ],
    correctIndex: 0,
    explanation:
      'The subject is “Each”, which is singular. “Of the students” is a prepositional phrase, so the verb must be “has”.',
    hints: [
      'Find the subject before looking at the verb.',
      '“Of the students” is a prepositional phrase; “Each” controls the verb.',
    ],
    errorCategory: 'agreement',
  },
  {
    id: 'studio-grammar-02',
    kind: 'grammar',
    title: 'The report that analysts prepared',
    topic: 'agreement',
    skill: 'subject–verb agreement with clauses',
    difficulty: 'intermediate',
    instructions:
      'Choose the standard revision. Notice which noun is the main subject of the sentence.',
    passage: 'The report that the analysts prepared were reviewed by the editor.',
    transcriptMode: false,
    question: 'Which revision fixes the agreement error?',
    choices: [
      'The report that the analysts prepared was reviewed by the editor.',
      'The report that the analysts prepared were being reviewed by the editor.',
      'The report that the analysts prepares were reviewed by the editor.',
      'The report that the analysts prepared have been reviewed by the editor.',
    ],
    correctIndex: 0,
    explanation:
      'The main subject is the singular “report”. The clause “that the analysts prepared” describes it, so the main verb is “was reviewed”.',
    hints: [
      'Cross out the relative clause “that the analysts prepared” and read the remaining sentence.',
      '“Report” is singular, so the main verb must be “was”.',
    ],
    errorCategory: 'agreement',
  },
  {
    id: 'studio-reading-01',
    kind: 'reading',
    title: 'Street trees and early care',
    topic: 'reading',
    skill: 'main idea',
    difficulty: 'intermediate',
    instructions: 'Read the paragraph and select the best summary of its main idea.',
    passage:
      'Many cities are planting trees along busy streets. The shade lowers summer temperatures, and the leaves help absorb rainwater. However, young trees need regular watering for several years before they provide these benefits.',
    transcriptMode: false,
    question: 'What is the main idea of the passage?',
    choices: [
      'Street trees offer benefits but need early care.',
      'Cities should remove trees from busy streets.',
      'Rainwater is the only benefit of street trees.',
      'Young trees never need watering.',
    ],
    correctIndex: 0,
    explanation:
      'The passage lists benefits (cooling, rainwater) and then a condition: young trees need watering before those benefits arrive. The first option captures both parts.',
    hints: [
      'Notice the word “However” in the last sentence.',
      'A main idea covers both the benefits and the condition in the final sentence.',
    ],
    errorCategory: 'comprehension',
  },
  {
    id: 'studio-reading-02',
    kind: 'reading',
    title: 'The overlooked painting',
    topic: 'reading',
    skill: 'inference',
    difficulty: 'intermediate',
    instructions: 'Read carefully and choose the best answer based only on the passage.',
    passage:
      'A museum curator noticed that visitors often missed a small painting hanging beside a famous portrait. She moved the painting to a quieter wall with a short label explaining its history. Visitor comments about the painting increased.',
    transcriptMode: false,
    question: 'Why did the curator move the painting?',
    choices: [
      'To give it more attention',
      'To sell it to another museum',
      'To hide it from visitors',
      'To make the famous portrait smaller',
    ],
    correctIndex: 0,
    explanation:
      'Visitors missed the painting beside the famous portrait, and comments about it increased after it was moved with a label—so the move helped it get noticed.',
    hints: [
      'Compare what happened before the move with what happened afterwards.',
      'The last sentence says visitor comments increased.',
    ],
    errorCategory: 'inference',
  },
  {
    id: 'studio-mixed-01',
    kind: 'mixed',
    title: 'Neither proposal was ready',
    topic: 'review',
    skill: 'mixed grammar review',
    difficulty: 'advanced',
    instructions:
      'This mixed-review item checks agreement with “neither”. Choose the standard revision.',
    passage: 'Neither of the proposals were ready, so the committee postponed its decision.',
    transcriptMode: false,
    question: 'Which revision fixes the subject–verb agreement?',
    choices: [
      'Neither of the proposals was ready, so the committee postponed its decision.',
      'Neither of the proposals were being ready, so the committee postponed its decision.',
      'Neither of the proposal were ready, so the committee postponed its decision.',
      'Neither of the proposals was ready, so the committee postpone its decision.',
    ],
    correctIndex: 0,
    explanation:
      '“Neither” is singular, so the verb is “was”. The second clause already agrees: “the committee postponed”.',
    hints: [
      'The subject is “Neither”, not “proposals”.',
      'Check both the verb after “Neither” and the verb in the second clause.',
    ],
    errorCategory: 'agreement',
  },
];

export function getStudioActivity(id: string): StudioActivity | undefined {
  return STUDIO_ACTIVITIES.find((activity) => activity.id === id);
}

/** Catalogue metadata consumed by the deterministic adaptive scheduler. */
export const STUDIO_ADAPTIVE_CATALOG: readonly AdaptiveActivity[] = STUDIO_ACTIVITIES.map(
  (activity) => ({
    id: activity.id,
    title: activity.title,
    topic: activity.topic,
    skill: activity.skill,
    kind: activity.kind,
    difficulty: activity.difficulty,
  }),
);

export function validateStudioContent(
  activities: readonly StudioActivity[] = STUDIO_ACTIVITIES,
): string[] {
  const issues: string[] = [];
  const ids = new Set<string>();
  const kinds = new Set<string>();
  for (const activity of activities) {
    if (!activity.id.trim()) issues.push('An activity has an empty id.');
    if (ids.has(activity.id)) issues.push(`Duplicate studio activity id: ${activity.id}`);
    ids.add(activity.id);
    kinds.add(activity.kind);
    if (!activity.title.trim()) issues.push(`${activity.id}: missing title.`);
    if (!activity.passage.trim()) issues.push(`${activity.id}: missing passage.`);
    if (!activity.question.trim()) issues.push(`${activity.id}: missing question.`);
    if (!activity.explanation.trim()) issues.push(`${activity.id}: missing explanation.`);
    if (activity.hints.length === 0) issues.push(`${activity.id}: missing hints.`);
    if (activity.kind !== 'transcript') {
      if (activity.choices.length < 2) issues.push(`${activity.id}: needs at least two choices.`);
      if (
        !Number.isInteger(activity.correctIndex) ||
        activity.correctIndex < 0 ||
        activity.correctIndex >= activity.choices.length
      ) {
        issues.push(`${activity.id}: correctIndex is out of range.`);
      }
      if (new Set(activity.choices).size !== activity.choices.length) {
        issues.push(`${activity.id}: duplicate choices.`);
      }
    } else if (activity.transcriptMode !== true) {
      issues.push(`${activity.id}: transcript activity must set transcriptMode.`);
    }
  }
  for (const required of ['listening', 'transcript', 'vocabulary', 'grammar', 'reading', 'mixed']) {
    if (!kinds.has(required)) issues.push(`Missing activity kind: ${required}`);
  }
  return issues;
}
