import type {
  DropdownExercise,
  FillBlankExercise,
  MultipleChoiceExercise,
  SentenceCorrectionExercise,
  Choice,
} from './lab';

const q = (id: string): string => `${id}-q1`;

const opt = (id: string, label: string): Choice => ({ id, label });

export const GRAMMAR_VOCAB_EXERCISES: Array<
  MultipleChoiceExercise | FillBlankExercise | SentenceCorrectionExercise | DropdownExercise
> = [
  /* ----------------------------- Multiple choice ---------------------------- */
  {
    id: 'mcg-01',
    type: 'multiple-choice-grammar',
    questionId: q('mcg-01'),
    difficulty: 'foundation',
    skill: 'Subject–verb agreement with “each”',
    title: 'Notebooks for everyone',
    instructions: 'Choose the verb form that completes the sentence in standard written English.',
    prompt: 'Each of the students ___ a notebook for the workshop.',
    choices: [opt('a', 'have'), opt('b', 'has'), opt('c', 'having'), opt('d', 'are having')],
    correctChoiceId: 'b',
    groundTruth: 'b — has',
    reasoning:
      '“Each” is an indefinite pronoun and is grammatically singular, even when it is followed by “of the students”. The singular present-tense form is “has”.',
    hints: ['Find the subject: is it “each” or “students”?', '“Each of …” takes a singular verb.'],
  },
  {
    id: 'mcg-02',
    type: 'multiple-choice-grammar',
    questionId: q('mcg-02'),
    difficulty: 'intermediate',
    skill: 'Past perfect for an earlier past action',
    title: 'Before the workshop',
    instructions: 'Choose the verb phrase that best completes the sentence.',
    prompt: 'By the time we arrived, the workshop ___.',
    choices: [
      opt('a', 'already began'),
      opt('b', 'had already begun'),
      opt('c', 'has already begun'),
      opt('d', 'was already begin'),
    ],
    correctChoiceId: 'b',
    groundTruth: 'b — had already begun',
    reasoning:
      'The workshop started before another past event (“we arrived”). The past perfect (“had already begun”) marks the earlier of two past actions; “begun” is the past participle of “begin”.',
    hints: [
      'Which action happened first?',
      'Use had + past participle for the earlier past action.',
    ],
  },
  {
    id: 'mcg-03',
    type: 'multiple-choice-grammar',
    questionId: q('mcg-03'),
    difficulty: 'advanced',
    skill: 'Mandative subjunctive after “insisted that”',
    title: 'The editor’s request',
    instructions: 'Choose the verb phrase that completes the formal sentence.',
    prompt: 'The editor insisted that the report ___ before Friday.',
    choices: [
      opt('a', 'is submitted'),
      opt('b', 'be submitted'),
      opt('c', 'will be submitted'),
      opt('d', 'submits'),
    ],
    correctChoiceId: 'b',
    groundTruth: 'b — be submitted',
    reasoning:
      'After verbs of demanding or requesting such as “insist, demand, require, recommend” followed by “that”, formal standard English uses the mandative subjunctive: the base form “be”. The passive form is “be submitted”.',
    hints: [
      'Look at the verb “insisted” and the clause after “that”.',
      'Formal English often uses the base form of the verb in this pattern.',
    ],
  },

  /* --------------------------- Vocabulary selection ------------------------- */
  {
    id: 'vs-01',
    type: 'vocabulary-selection',
    questionId: q('vs-01'),
    difficulty: 'foundation',
    skill: 'Academic vocabulary in context',
    title: 'Choosing the precise verb',
    instructions: 'Choose the word that fits the meaning of the sentence.',
    prompt: 'The teacher asked us to ___ the main idea of the article in one sentence.',
    choices: [
      opt('a', 'summarize'),
      opt('b', 'lengthen'),
      opt('c', 'ignore'),
      opt('d', 'decorate'),
    ],
    correctChoiceId: 'a',
    groundTruth: 'a — summarize',
    reasoning:
      '“Summarize” means to state the main points briefly. One sentence is brief by design, so the other verbs contradict the meaning of the sentence.',
    hints: [
      'What do you do when you state the main points briefly?',
      'The sentence mentions “in one sentence”.',
    ],
  },
  {
    id: 'vs-02',
    type: 'vocabulary-selection',
    questionId: q('vs-02'),
    difficulty: 'intermediate',
    skill: 'Academic vocabulary in context',
    title: 'Supporting a claim',
    instructions: 'Choose the word that fits the meaning of the sentence.',
    prompt:
      'The writer uses a direct quotation from the survey to ___ her claim that the policy reduced traffic.',
    choices: [opt('a', 'support'), opt('b', 'replace'), opt('c', 'avoid'), opt('d', 'disguise')],
    correctChoiceId: 'a',
    groundTruth: 'a — support',
    reasoning:
      'A quotation from the survey is evidence. Evidence is used to “support” a claim; the other options describe removing, avoiding or hiding the claim rather than backing it up.',
    hints: [
      'What is a quotation from a survey doing for a claim?',
      'Look for a verb that means “give evidence for”.',
    ],
  },
  {
    id: 'vs-03',
    type: 'vocabulary-selection',
    questionId: q('vs-03'),
    difficulty: 'intermediate',
    skill: 'Distinguishing similar adjectives',
    title: 'Checking a summary',
    instructions: 'Choose the word that fits the meaning of the sentence.',
    prompt: 'A ___ summary keeps the key points and removes unnecessary repetition.',
    choices: [opt('a', 'brief'), opt('b', 'hostile'), opt('c', 'gradual'), opt('d', 'curious')],
    correctChoiceId: 'a',
    groundTruth: 'a — brief',
    reasoning:
      '“Brief” means short in length. Keeping key points while removing repetition is exactly what makes a summary brief. “Hostile”, “gradual” and “curious” do not describe length or conciseness.',
    hints: [
      'The sentence contrasts “key points” with “unnecessary repetition”.',
      'Which adjective means “short”?',
    ],
  },

  /* ----------------------------- Fill in the blank -------------------------- */
  {
    id: 'fib-01',
    type: 'fill-in-the-blank',
    questionId: q('fib-01'),
    difficulty: 'foundation',
    skill: 'Third-person singular present tense',
    title: 'Saturday routine',
    instructions: 'Type the correct form of the verb in each blank.',
    prompt: 'She ___ (to go) to the library every Saturday.',
    wordBank: ['go', 'goes', 'going', 'gone'],
    fields: [
      { fieldId: 'b1', label: 'Verb form for “She”', accepted: ['goes'], modelAnswer: 'goes' },
    ],
    groundTruth: 'goes',
    reasoning:
      'The subject “she” is third-person singular and the sentence describes a regular habit, so the present simple needs “goes” (add -es to verbs ending in -o).',
    hints: ['Who is the subject?', 'Habits use the present simple.'],
  },
  {
    id: 'fib-02',
    type: 'fill-in-the-blank',
    questionId: q('fib-02'),
    difficulty: 'intermediate',
    skill: 'First conditional',
    title: 'Planning a review',
    instructions: 'Type one word in each blank to complete the conditional sentence.',
    prompt: 'If the team ___ (to finish) the draft early, it ___ (can) schedule a review session.',
    wordBank: ['finish', 'finishes', 'finished', 'can', 'cans'],
    fields: [
      {
        fieldId: 'b1',
        label: 'Verb in the “if” clause',
        accepted: ['finishes'],
        modelAnswer: 'finishes',
      },
      {
        fieldId: 'b2',
        label: 'Modal verb in the main clause',
        accepted: ['can'],
        modelAnswer: 'can',
      },
    ],
    groundTruth: 'finishes · can',
    reasoning:
      'In a first conditional that refers to a real future possibility, the “if” clause uses the present simple (“finishes”), not the future. A modal verb such as “can” is followed by a base verb and never takes -s.',
    hints: ['Do not use “will” or a past form after “if” here.', 'Modals never take -s.'],
  },
  {
    id: 'fib-03',
    type: 'fill-in-the-blank',
    questionId: q('fib-03'),
    difficulty: 'advanced',
    skill: 'Agreement with “neither … nor”',
    title: 'Moving the deadline',
    instructions: 'Type the verb form that completes the sentence.',
    prompt:
      'Neither the manager nor the employees ___ (to be) aware that the deadline had been moved.',
    wordBank: ['was', 'were', 'is', 'has been'],
    fields: [
      { fieldId: 'b1', label: 'Past form of “be”', accepted: ['were'], modelAnswer: 'were' },
    ],
    groundTruth: 'were',
    reasoning:
      'With “neither … nor”, the verb agrees with the closer subject. The closer subject is the plural noun “employees”, and the past context (“had been moved”) calls for “were”.',
    hints: [
      'Which noun is closer to the verb?',
      'The deadline “had been moved” places the sentence in the past.',
    ],
  },

  /* ---------------------------- Sentence correction ------------------------- */
  {
    id: 'sc-01',
    type: 'sentence-correction',
    questionId: q('sc-01'),
    difficulty: 'foundation',
    skill: 'Third-person singular -s',
    title: 'The morning routine',
    instructions:
      'Rewrite the sentence so that the verb agrees with its subject. Keep the meaning and punctuation.',
    sentence: 'She go to the library every morning.',
    fieldId: 'correction',
    errorFocus: 'The verb “go” does not agree with “She”.',
    acceptedAnswers: [
      'She goes to the library every morning.',
      'She goes to the library every morning',
    ],
    modelAnswer: 'She goes to the library every morning.',
    groundTruth: 'She goes to the library every morning.',
    reasoning:
      'In the present simple, “she” takes the third-person singular form “goes”. Everything else in the sentence is already correct.',
    hints: ['Change only the verb.', 'Verbs ending in -o add -es for he, she and it.'],
  },
  {
    id: 'sc-02',
    type: 'sentence-correction',
    questionId: q('sc-02'),
    difficulty: 'intermediate',
    skill: 'Present perfect versus simple past',
    title: 'Yesterday at the museum',
    instructions: 'Rewrite the sentence to correct the tense and verb form. Keep the meaning.',
    sentence: 'The students have went to the museum yesterday.',
    fieldId: 'correction',
    errorFocus:
      'A finished past time (“yesterday”) needs the simple past, and “went” is not a past participle.',
    acceptedAnswers: [
      'The students went to the museum yesterday.',
      'The students went to the museum yesterday',
    ],
    modelAnswer: 'The students went to the museum yesterday.',
    groundTruth: 'The students went to the museum yesterday.',
    reasoning:
      '“Yesterday” names a finished time, so standard English uses the simple past. The simple past of “go” is “went”, giving “The students went to the museum yesterday.”',
    hints: ['Find the time expression.', 'Does “have went” use a past participle?'],
  },
  {
    id: 'sc-03',
    type: 'sentence-correction',
    questionId: q('sc-03'),
    difficulty: 'advanced',
    skill: 'Removing a duplicated subject',
    title: 'The May report',
    instructions:
      'Rewrite the sentence so that the main clause has only one subject. Keep the relative clause.',
    sentence: 'The report, which was published in May, it shows that reading habits have changed.',
    fieldId: 'correction',
    errorFocus: 'The main clause has two subjects: “The report” and “it”.',
    acceptedAnswers: [
      'The report, which was published in May, shows that reading habits have changed.',
      'The report, which was published in May, shows that reading habits have changed',
    ],
    modelAnswer: 'The report, which was published in May, shows that reading habits have changed.',
    groundTruth: 'The report, which was published in May, shows that reading habits have changed.',
    reasoning:
      'The subject of the main clause is “The report”. The phrase “which was published in May” is a relative clause inside commas, so the pronoun “it” repeats the subject and must be removed. The verb “shows” then agrees with the singular subject.',
    hints: [
      'Read the sentence without the clause between the commas.',
      'Which word repeats the subject?',
    ],
  },

  /* ---------------------------- Dropdown selection -------------------------- */
  {
    id: 'dd-01',
    type: 'dropdown-selection',
    questionId: q('dd-01'),
    difficulty: 'foundation',
    skill: 'Agreement in a compound sentence',
    title: 'Books and lamp',
    instructions: 'Choose the correct verb from each dropdown.',
    intro: 'Complete the sentence with the verbs that agree with their subjects.',
    segments: [
      { kind: 'text', text: 'The books ' },
      {
        kind: 'dropdown',
        fieldId: 'd1',
        label: 'Verb after “The books”',
        options: [opt('is', 'is'), opt('are', 'are'), opt('was', 'was')],
        correctOptionId: 'are',
      },
      { kind: 'text', text: ' on the table, and the lamp ' },
      {
        kind: 'dropdown',
        fieldId: 'd2',
        label: 'Verb after “the lamp”',
        options: [opt('is', 'is'), opt('are', 'are'), opt('were', 'were')],
        correctOptionId: 'is',
      },
      { kind: 'text', text: ' next to them.' },
    ],
    groundTruth: 'are · is',
    reasoning:
      '“The books” is plural, so it takes “are”. “The lamp” is singular, so it takes “is”. The present tense fits the description of the scene.',
    hints: ['Find each subject separately.', 'One subject is plural and one is singular.'],
  },
  {
    id: 'dd-02',
    type: 'dropdown-selection',
    questionId: q('dd-02'),
    difficulty: 'intermediate',
    skill: 'Future perfect and future simple',
    title: 'Next June',
    instructions: 'Choose the verb phrase that completes each part of the sentence.',
    intro: 'Complete the sentence about Maya’s plans.',
    segments: [
      { kind: 'text', text: 'By next June, Maya ' },
      {
        kind: 'dropdown',
        fieldId: 'd1',
        label: 'Verb phrase after “By next June, Maya”',
        options: [
          opt('will have completed', 'will have completed'),
          opt('will complete', 'will complete'),
          opt('completes', 'completes'),
        ],
        correctOptionId: 'will have completed',
      },
      { kind: 'text', text: ' her degree and ' },
      {
        kind: 'dropdown',
        fieldId: 'd2',
        label: 'Verb phrase after “and”',
        options: [
          opt('will apply', 'will apply'),
          opt('applies', 'applies'),
          opt('applied', 'applied'),
        ],
        correctOptionId: 'will apply',
      },
      { kind: 'text', text: ' for a graduate role.' },
    ],
    groundTruth: 'will have completed · will apply',
    reasoning:
      '“By next June” marks a deadline by which an action will already be finished, so the first verb uses the future perfect (“will have completed”). The second action is a future plan or intention, so it uses the future simple (“will apply”).',
    hints: [
      '“By” plus a future time often signals the future perfect.',
      'The second action happens after that deadline.',
    ],
  },
];
