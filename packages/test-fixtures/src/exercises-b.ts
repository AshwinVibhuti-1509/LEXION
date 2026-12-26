import type {
  Choice,
  MatchingExercise,
  MultiSelectExercise,
  ReadingComprehensionExercise,
  TextEntryExercise,
  WordArrangementExercise,
} from './lab';

const q = (id: string): string => `${id}-q1`;
const opt = (id: string, label: string): Choice => ({ id, label });

export const READING_AND_REASONING_EXERCISES: Array<
  | ReadingComprehensionExercise
  | WordArrangementExercise
  | MatchingExercise
  | MultiSelectExercise
  | TextEntryExercise
> = [
  /* ---------------------------- Reading comprehension ----------------------- */
  {
    id: 'rc-01',
    type: 'reading-comprehension',
    questionId: q('rc-01'),
    difficulty: 'foundation',
    skill: 'Identifying a stated reason',
    title: 'Spaced review',
    instructions: 'Read the passage and choose the best answer to the question.',
    passageTitle: 'The Quiet Power of Spaced Review',
    passage:
      'Many students study for several hours the night before a test. Research on memory suggests that short, repeated review sessions across several days produce stronger long-term recall than one long session. Each short session gives the brain time to forget a little and then retrieve the information again, which strengthens the memory. Teachers therefore recommend spacing practice rather than concentrating it.',
    prompt: 'According to the passage, why does spaced review strengthen memory?',
    choices: [
      opt('a', 'It lets the brain retrieve information after partial forgetting.'),
      opt('b', 'It reduces the total number of hours students must study.'),
      opt('c', 'It removes the need to take tests.'),
      opt('d', 'It works only for students who are visual learners.'),
    ],
    correctChoiceId: 'a',
    groundTruth: 'a — It lets the brain retrieve information after partial forgetting.',
    reasoning:
      'The third sentence states that each short session allows a little forgetting followed by retrieval “which strengthens the memory”. Option b is not claimed, option c is not mentioned, and option d contradicts the general explanation by adding an unsupported restriction.',
    hints: [
      'Look for the sentence that explains how a short session affects memory.',
      'Beware of options that add claims the passage never makes.',
    ],
  },
  {
    id: 'rc-02',
    type: 'reading-comprehension',
    questionId: q('rc-02'),
    difficulty: 'intermediate',
    skill: 'Drawing a conclusion from an example',
    title: 'Why cities need shade',
    instructions: 'Read the passage and choose the best answer to the question.',
    passageTitle: 'Why Cities Need Shade',
    passage:
      'As cities grow denser, streets without trees can become several degrees hotter than nearby parks. Shade reduces surface temperatures, and trees also release water vapour that cools the air. City planners in Seville have connected shaded routes so that pedestrians can walk across the city centre in summer without crossing long stretches of direct sun. The project shows that cooling is not only a matter of installing air conditioners; it also depends on how streets are designed.',
    prompt: 'What does the Seville project demonstrate, according to the passage?',
    choices: [
      opt('a', 'Cooling depends partly on street design, not only on air conditioners.'),
      opt('b', 'Trees are more effective than air conditioners in every climate.'),
      opt('c', 'Pedestrians prefer shaded routes in every season.'),
      opt('d', 'Cities should replace parks with shaded streets.'),
    ],
    correctChoiceId: 'a',
    groundTruth: 'a — Cooling depends partly on street design, not only on air conditioners.',
    reasoning:
      'The final sentence directly states the lesson of the project: cooling “also depends on how streets are designed”, not only on installing air conditioners. The other options use absolute words such as “every” or recommend replacing parks, neither of which the passage says.',
    hints: [
      'Find the sentence that begins “The project shows …”.',
      'Eliminate options with absolute claims that go beyond the text.',
    ],
  },

  /* ------------------------------ Word arrangement -------------------------- */
  {
    id: 'wa-01',
    type: 'word-arrangement',
    questionId: q('wa-01'),
    difficulty: 'foundation',
    skill: 'Basic English word order',
    title: 'Evening reading',
    instructions: 'Select the words in the correct order to build a complete sentence.',
    prompt: 'Arrange the words to make a statement about Maya’s habit.',
    items: [
      opt('t1', 'evening.'),
      opt('t2', 'reads'),
      opt('t3', 'Maya'),
      opt('t4', 'a'),
      opt('t5', 'every'),
      opt('t6', 'book'),
    ],
    correctOrder: ['t3', 't2', 't4', 't6', 't5', 't1'],
    groundTruth: 'Maya reads a book every evening.',
    reasoning:
      'An English statement normally follows subject + verb + object + time expression. “Maya” is the subject, “reads” the verb, “a book” the object and “every evening” the time expression. The full stop belongs at the end.',
    hints: [
      'Start with the person’s name.',
      'Time expressions usually go at the end of the sentence.',
    ],
  },
  {
    id: 'wa-02',
    type: 'word-arrangement',
    questionId: q('wa-02'),
    difficulty: 'intermediate',
    skill: 'Chunk order with a subordinate clause',
    title: 'Checking the results',
    instructions: 'Select the chunks in the correct order to build one complete sentence.',
    prompt: 'Arrange the chunks into a single grammatical sentence.',
    items: [
      opt('c1', 'before she published her report.'),
      opt('c2', 'the results'),
      opt('c3', 'The scientist'),
      opt('c4', 'carefully checked'),
    ],
    correctOrder: ['c3', 'c4', 'c2', 'c1'],
    groundTruth: 'The scientist carefully checked the results before she published her report.',
    reasoning:
      '“The scientist” is the subject, “carefully checked” is the verb phrase with its adverb, and “the results” is the object. The “before” clause gives the time of the action and comes last because it begins with a lowercase conjunction and only the final chunk carries the full stop.',
    hints: [
      'Which chunk begins with a capital letter?',
      'A clause starting with “before” can follow the main clause.',
    ],
  },

  /* --------------------------------- Matching ------------------------------- */
  {
    id: 'ma-01',
    type: 'matching',
    questionId: q('ma-01'),
    difficulty: 'foundation',
    skill: 'Vocabulary meanings',
    title: 'Match word and meaning',
    instructions: 'Match each word on the left with its meaning on the right.',
    prompt: 'Choose the meaning that fits each academic word.',
    leftItems: [
      opt('l1', 'summarize'),
      opt('l2', 'reliable'),
      opt('l3', 'evidence'),
      opt('l4', 'clarify'),
    ],
    rightItems: [
      opt('r1', 'Facts or examples that support a claim'),
      opt('r2', 'To make an idea easier to understand'),
      opt('r3', 'To state the main points briefly'),
      opt('r4', 'Able to be trusted to be accurate'),
    ],
    correctPairs: [
      { leftId: 'l1', rightId: 'r3' },
      { leftId: 'l2', rightId: 'r4' },
      { leftId: 'l3', rightId: 'r1' },
      { leftId: 'l4', rightId: 'r2' },
    ],
    groundTruth: 'summarize → r3 · reliable → r4 · evidence → r1 · clarify → r2',
    reasoning:
      '“Summarize” means to state main points briefly (r3). “Reliable” describes something that can be trusted (r4). “Evidence” is information that supports a claim (r1). “Clarify” means to make something easier to understand (r2).',
    hints: ['Which word is closest to “make clear”?', 'Evidence is used to support a claim.'],
  },
  {
    id: 'ma-02',
    type: 'matching',
    questionId: q('ma-02'),
    difficulty: 'intermediate',
    skill: 'Grammar terms and examples',
    title: 'Identify the structure',
    instructions: 'Match each grammar term with the sentence that illustrates it.',
    prompt: 'Each example sentence demonstrates exactly one grammar term.',
    leftItems: [
      opt('l1', 'Present perfect'),
      opt('l2', 'Passive voice'),
      opt('l3', 'Relative clause'),
      opt('l4', 'Modal verb'),
    ],
    rightItems: [
      opt('r1', 'The bridge was built in 1998.'),
      opt('r2', 'She has finished her essay.'),
      opt('r3', 'The book that I borrowed is overdue.'),
      opt('r4', 'You should check your answer.'),
    ],
    correctPairs: [
      { leftId: 'l1', rightId: 'r2' },
      { leftId: 'l2', rightId: 'r1' },
      { leftId: 'l3', rightId: 'r3' },
      { leftId: 'l4', rightId: 'r4' },
    ],
    groundTruth:
      'Present perfect → r2 · Passive voice → r1 · Relative clause → r3 · Modal verb → r4',
    reasoning:
      '“has finished” is have/has + past participle (present perfect). “was built” focuses on the receiver of the action (passive voice). “that I borrowed” describes “the book” (relative clause). “should” expresses obligation (modal verb).',
    hints: [
      'Which sentence has has/have plus a past participle?',
      'Look for a clause beginning with “that”.',
    ],
  },

  /* -------------------------------- Multi-select ---------------------------- */
  {
    id: 'ms-01',
    type: 'multi-select',
    questionId: q('ms-01'),
    difficulty: 'foundation',
    skill: 'Recognising correct present simple sentences',
    title: 'Find the correct sentences',
    instructions:
      'Select every sentence that uses the present simple correctly in standard written English.',
    prompt: 'Which sentences are grammatically correct? Select all that apply.',
    choices: [
      opt('a', 'The library opens at nine.'),
      opt('b', 'He walk to school every day.'),
      opt('c', 'They study together on Fridays.'),
      opt('d', 'She are a talented writer.'),
      opt('e', 'Water boils at 100 degrees Celsius.'),
    ],
    correctChoiceIds: ['a', 'c', 'e'],
    groundTruth: 'a, c, e',
    reasoning:
      'a uses “opens” with the singular subject “The library”. c uses the base form “study” with the plural subject “They”. e uses “boils” with the singular uncountable subject “Water” for a general truth. b needs “walks”, and d needs “is”.',
    hints: [
      'Check each subject for singular or plural.',
      'Two sentences contain agreement errors.',
    ],
  },
  {
    id: 'ms-02',
    type: 'multi-select',
    questionId: q('ms-02'),
    difficulty: 'intermediate',
    skill: 'Evaluating statements about summarising',
    title: 'Extractive summaries',
    instructions: 'Select every statement that is true of an extractive summary.',
    prompt: 'Which statements about an extractive summary are true? Select all that apply.',
    choices: [
      opt('a', 'It selects sentences from the original text.'),
      opt('b', 'It can invent a conclusion that the text never states.'),
      opt('c', 'Its quality depends on how sentences are scored for importance.'),
      opt('d', 'It keeps the selected sentences in a readable order.'),
      opt('e', 'It guarantees that every important detail is included.'),
    ],
    correctChoiceIds: ['a', 'c', 'd'],
    groundTruth: 'a, c, d',
    reasoning:
      'An extractive summary chooses existing sentences (a) using a scoring method (c) and presents them in a coherent order, usually the original order (d). Because it only selects sentences, it does not invent new conclusions (b), and a heuristic selection cannot guarantee that every important detail is kept (e).',
    hints: [
      'The word “extractive” refers to extracting existing text.',
      'Watch out for guarantees and invented content.',
    ],
  },

  /* --------------------------------- Text entry ----------------------------- */
  {
    id: 'te-01',
    type: 'text-entry',
    questionId: q('te-01'),
    difficulty: 'foundation',
    skill: 'Present tense of “be”',
    title: 'The verb “to be”',
    instructions: 'Type one word to complete the sentence.',
    prompt: 'I ___ ready for the lesson.',
    fieldId: 'response',
    inputLabel: 'Answer for the blank',
    placeholder: 'Type one word',
    acceptedAnswers: ['am'],
    modelAnswer: 'am',
    groundTruth: 'am',
    reasoning:
      'In the present simple, “be” has three forms: “am” with I, “is” with he/she/it, and “are” with you/we/they. The subject here is “I”, so the answer is “am”.',
    hints: ['Think of the three present-tense forms of “be”.', 'Which one matches “I”?'],
  },
  {
    id: 'te-02',
    type: 'text-entry',
    questionId: q('te-02'),
    difficulty: 'foundation',
    skill: 'Word classes',
    title: 'Name the word class',
    instructions: 'Type the word class that matches the definition.',
    prompt:
      'What is the word class of a word that modifies a verb, an adjective or another adverb?',
    fieldId: 'response',
    inputLabel: 'Word class',
    placeholder: 'Type one word',
    acceptedAnswers: ['adverb', 'an adverb'],
    modelAnswer: 'adverb',
    groundTruth: 'adverb',
    reasoning:
      'An adverb modifies a verb (“runs quickly”), an adjective (“very clear”) or another adverb (“quite slowly”). Adjectives, by contrast, modify nouns.',
    hints: ['It often ends in -ly.', 'It describes how, when or how much.'],
  },
];
