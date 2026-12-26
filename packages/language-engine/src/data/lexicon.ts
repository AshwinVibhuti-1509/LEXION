import type { LexiconEntry, PartOfSpeech } from '@lexion/contracts';

export const LEXICON_SOURCE = 'lexion-original-lexicon' as const;

function e(
  word: string,
  partOfSpeech: PartOfSpeech,
  definition: string,
  example: string,
): LexiconEntry {
  return { word, partOfSpeech, definition, example };
}

/**
 * Original, project-authored learner lexicon. Definitions and examples were written
 * for LEXION and are covered by the repository's MIT licence. It is intentionally
 * small: unknown words are reported as unknown rather than guessed.
 */
export const LEXICON: Readonly<Record<string, LexiconEntry[]>> = {
  ability: [
    e(
      'ability',
      'noun',
      'The power or skill needed to do something.',
      'Her ability to explain difficult ideas made the lesson clear.',
    ),
  ],
  accurate: [
    e(
      'accurate',
      'adjective',
      'Correct and free from avoidable mistakes.',
      'The summary is accurate because every claim matches the passage.',
    ),
  ],
  achieve: [
    e(
      'achieve',
      'verb',
      'To succeed in reaching a goal through effort.',
      'Small daily reviews helped him achieve steady progress.',
    ),
  ],
  adapt: [
    e(
      'adapt',
      'verb',
      'To change something so that it works in a new situation.',
      'The team had to adapt its plan when the schedule changed.',
    ),
  ],
  analyze: [
    e(
      'analyze',
      'verb',
      'To examine something carefully by separating its parts.',
      'We analyze each sentence before choosing the best revision.',
    ),
  ],
  answer: [
    e(
      'answer',
      'noun',
      'A response to a question or problem.',
      'Write a short answer that uses evidence from the text.',
    ),
    e(
      'answer',
      'verb',
      'To respond to a question or request.',
      'Please answer the final question in one complete sentence.',
    ),
  ],
  approach: [
    e(
      'approach',
      'noun',
      'A particular way of dealing with a task or problem.',
      'Her approach to reading combines prediction with close attention.',
    ),
    e(
      'approach',
      'verb',
      'To move nearer to something.',
      'The train began to approach the station.',
    ),
  ],
  assess: [
    e(
      'assess',
      'verb',
      'To judge the quality, value or level of something.',
      'The teacher will assess the draft using a clear rubric.',
    ),
  ],
  assume: [
    e(
      'assume',
      'verb',
      'To accept something as true without proof.',
      'Do not assume that a long sentence is always confusing.',
    ),
  ],
  benefit: [
    e(
      'benefit',
      'noun',
      'A helpful or positive effect.',
      'One benefit of summarising is that it reveals gaps in understanding.',
    ),
    e(
      'benefit',
      'verb',
      'To gain an advantage from something.',
      'Readers benefit from stopping to check unfamiliar words.',
    ),
  ],
  brave: [
    e(
      'brave',
      'adjective',
      'Willing to face difficulty or fear.',
      'It was brave of him to read his paragraph aloud.',
    ),
  ],
  brief: [
    e(
      'brief',
      'adjective',
      'Short in duration or length.',
      'The teacher gave a brief explanation before the exercise.',
    ),
  ],
  bright: [
    e(
      'bright',
      'adjective',
      'Giving out or reflecting a lot of light; also quick to learn.',
      'The bright lamp made the small desk easy to read at.',
    ),
  ],
  calm: [
    e(
      'calm',
      'adjective',
      'Quiet and free from worry or excitement.',
      'A calm reading pace can help you notice punctuation.',
    ),
  ],
  careful: [
    e(
      'careful',
      'adjective',
      'Giving close attention to avoid mistakes.',
      'A careful reader checks whether the pronoun agrees with its subject.',
    ),
  ],
  challenge: [
    e(
      'challenge',
      'noun',
      'A task that tests skill or effort.',
      'Long paragraphs can be a challenge for new readers.',
    ),
    e(
      'challenge',
      'verb',
      'To question or test the truth of something.',
      'Good evidence can challenge a claim you first accepted.',
    ),
  ],
  choice: [
    e(
      'choice',
      'noun',
      'An act of selecting between possibilities.',
      'The word choice makes the sentence sound more formal.',
    ),
  ],
  clarify: [
    e(
      'clarify',
      'verb',
      'To make an idea easier to understand.',
      'A short example can clarify an abstract rule.',
    ),
  ],
  clear: [
    e(
      'clear',
      'adjective',
      'Easy to understand, see or hear.',
      'Her conclusion was clear because she stated it early.',
    ),
  ],
  compare: [
    e(
      'compare',
      'verb',
      'To examine two or more things to note similarities and differences.',
      'Compare the two paragraphs before deciding which is more focused.',
    ),
  ],
  complex: [
    e(
      'complex',
      'adjective',
      'Having many connected parts that are not simple to understand.',
      'The passage describes a complex process in three stages.',
    ),
  ],
  concept: [
    e(
      'concept',
      'noun',
      'A general idea or principle.',
      'The concept of evidence is central to reading comprehension.',
    ),
  ],
  conclude: [
    e(
      'conclude',
      'verb',
      'To form a judgment or bring something to an end.',
      'From the data, we can conclude that the practice helped.',
    ),
  ],
  confident: [
    e(
      'confident',
      'adjective',
      'Sure about your own ability or about a belief.',
      'He felt confident after checking each answer against the text.',
    ),
  ],
  consider: [
    e(
      'consider',
      'verb',
      'To think carefully about something.',
      'Consider how the final sentence supports the main idea.',
    ),
  ],
  consistent: [
    e(
      'consistent',
      'adjective',
      'Following the same pattern or standard without contradiction.',
      'Her tense use is consistent throughout the report.',
    ),
  ],
  context: [
    e(
      'context',
      'noun',
      'The words or situation surrounding something that help explain it.',
      'The meaning of a word often depends on its context.',
    ),
  ],
  contrast: [
    e(
      'contrast',
      'noun',
      'A clear difference between two things.',
      'The essay draws a contrast between the two proposals.',
    ),
    e(
      'contrast',
      'verb',
      'To set two things against each other to show differences.',
      'The final paragraph contrasts the short-term and long-term effects.',
    ),
  ],
  contribute: [
    e(
      'contribute',
      'verb',
      'To give or add something that helps a result.',
      'Each paragraph should contribute to the central argument.',
    ),
  ],
  convincing: [
    e(
      'convincing',
      'adjective',
      'Able to make someone believe or accept something.',
      'The writer gives convincing evidence for her recommendation.',
    ),
  ],
  crucial: [
    e(
      'crucial',
      'adjective',
      'Extremely important to a result or decision.',
      'Checking the source is a crucial step in research.',
    ),
  ],
  curious: [
    e(
      'curious',
      'adjective',
      'Eager to learn or know more.',
      'A curious reader asks why the author chose that example.',
    ),
  ],
  decide: [
    e(
      'decide',
      'verb',
      'To make a choice after thinking.',
      'We need to decide which sentence best states the main idea.',
    ),
  ],
  define: [
    e(
      'define',
      'verb',
      'To state the exact meaning of a word or idea.',
      'The introduction defines the key term before using it.',
    ),
  ],
  describe: [
    e(
      'describe',
      'verb',
      'To say what someone or something is like.',
      'The second paragraph describes how the experiment was carried out.',
    ),
  ],
  determine: [
    e(
      'determine',
      'verb',
      'To find out or decide something after examination.',
      'The final score will determine whether the project passes.',
    ),
  ],
  develop: [
    e(
      'develop',
      'verb',
      'To grow or improve gradually.',
      'Students develop stronger arguments by revising their drafts.',
    ),
  ],
  discover: [
    e(
      'discover',
      'verb',
      'To find something for the first time or learn a fact.',
      'Readers discover the main claim by looking for repeated ideas.',
    ),
  ],
  distinct: [
    e(
      'distinct',
      'adjective',
      'Clearly separate or different.',
      'The article makes a distinct point in each section.',
    ),
  ],
  effort: [
    e(
      'effort',
      'noun',
      'The energy or work used to achieve something.',
      'Regular effort matters more than a single long study session.',
    ),
  ],
  efficient: [
    e(
      'efficient',
      'adjective',
      'Working well without wasting time or resources.',
      'An efficient summary keeps the key points and removes repetition.',
    ),
  ],
  emphasize: [
    e(
      'emphasize',
      'verb',
      'To give special importance or attention to something.',
      'The conclusion emphasizes the need for clearer instructions.',
    ),
  ],
  encourage: [
    e(
      'encourage',
      'verb',
      'To give support or confidence to someone.',
      'Teachers encourage students to explain their reasoning.',
    ),
  ],
  essential: [
    e(
      'essential',
      'adjective',
      'Completely necessary.',
      'Clear evidence is essential for a strong argument.',
    ),
  ],
  evaluate: [
    e(
      'evaluate',
      'verb',
      'To judge the quality or importance of something using criteria.',
      'The next step is to evaluate the reliability of each source.',
    ),
  ],
  evidence: [
    e(
      'evidence',
      'noun',
      'Facts, examples or quotations that support a claim.',
      'The writer supports her point with evidence from the survey.',
    ),
  ],
  expand: [
    e(
      'expand',
      'verb',
      'To make something larger or more detailed.',
      'The final section expands on the idea introduced in the first paragraph.',
    ),
  ],
  explain: [
    e(
      'explain',
      'verb',
      'To make an idea clear by describing how or why it works.',
      'The tutor explained why the verb needed an -s ending.',
    ),
  ],
  explore: [
    e(
      'explore',
      'verb',
      'To examine or investigate an idea or place.',
      'The passage explores how cities can reduce traffic.',
    ),
  ],
  express: [
    e(
      'express',
      'verb',
      'To communicate an idea or feeling in words or actions.',
      'A topic sentence should express one central point.',
    ),
  ],
  flexible: [
    e(
      'flexible',
      'adjective',
      'Able to change or adapt to new conditions.',
      'A flexible reading strategy helps with unfamiliar texts.',
    ),
  ],
  focus: [
    e(
      'focus',
      'noun',
      'The central point of attention.',
      'The focus of the paragraph is the effect of the new policy.',
    ),
    e(
      'focus',
      'verb',
      'To give attention to one particular thing.',
      'Try to focus on the main idea before memorising details.',
    ),
  ],
  frequent: [
    e('frequent', 'adjective', 'Happening often.', 'Frequent short quizzes can strengthen memory.'),
  ],
  function: [
    e(
      'function',
      'noun',
      'The purpose or role of something.',
      'The function of a topic sentence is to introduce the paragraph.',
    ),
    e(
      'function',
      'verb',
      'To work or operate in a particular way.',
      'The two parts function as a single system.',
    ),
  ],
  generate: [
    e(
      'generate',
      'verb',
      'To produce or create something.',
      'The survey helped generate several possible explanations.',
    ),
  ],
  gradual: [
    e(
      'gradual',
      'adjective',
      'Happening slowly in small stages.',
      'The chart shows a gradual rise in completion rates.',
    ),
  ],
  honest: [
    e(
      'honest',
      'adjective',
      'Truthful and not intending to deceive.',
      'An honest review mentions both strengths and weaknesses.',
    ),
  ],
  idea: [
    e(
      'idea',
      'noun',
      'A thought, suggestion or plan.',
      'The central idea appears in the first and last paragraphs.',
    ),
  ],
  identify: [
    e(
      'identify',
      'verb',
      'To recognise or name something correctly.',
      'Underline the words that help you identify the main topic.',
    ),
  ],
  illustrate: [
    e(
      'illustrate',
      'verb',
      'To make an idea clearer by giving an example or picture.',
      'The case study illustrates how the rule works in practice.',
    ),
  ],
  imply: [
    e(
      'imply',
      'verb',
      'To suggest something without stating it directly.',
      'The final sentence implies that more research is needed.',
    ),
  ],
  important: [
    e(
      'important',
      'adjective',
      'Having great value or influence.',
      'It is important to separate facts from opinions.',
    ),
  ],
  improve: [
    e(
      'improve',
      'verb',
      'To make or become better.',
      'Reading your draft aloud can help you improve its rhythm.',
    ),
  ],
  indicate: [
    e(
      'indicate',
      'verb',
      'To show or point out something.',
      'The results indicate that the new method was effective.',
    ),
  ],
  influence: [
    e(
      'influence',
      'noun',
      'The power to affect how something develops.',
      'The media can have a strong influence on public opinion.',
    ),
    e(
      'influence',
      'verb',
      'To affect the development or behaviour of something.',
      'Early feedback can influence how students revise their work.',
    ),
  ],
  insight: [
    e(
      'insight',
      'noun',
      'A clear and deep understanding of something.',
      'The interview gives useful insight into the learner’s difficulties.',
    ),
  ],
  interpret: [
    e(
      'interpret',
      'verb',
      'To explain the meaning of information or text.',
      'Readers interpret the graph differently when the axes are unclear.',
    ),
  ],
  involve: [
    e(
      'involve',
      'verb',
      'To include something as a necessary part.',
      'Active reading should involve asking questions as you go.',
    ),
  ],
  journey: [
    e(
      'journey',
      'noun',
      'An act of travelling from one place to another.',
      'The novel describes a long journey across the country.',
    ),
  ],
  kind: [
    e(
      'kind',
      'adjective',
      'Caring and considerate towards others.',
      'It was kind of her to share her notes.',
    ),
    e(
      'kind',
      'noun',
      'A type or category of thing.',
      'This kind of exercise asks you to correct a sentence.',
    ),
  ],
  knowledge: [
    e(
      'knowledge',
      'noun',
      'Information and understanding gained through learning or experience.',
      'Background knowledge can make a difficult text easier to follow.',
    ),
  ],
  listen: [
    e(
      'listen',
      'verb',
      'To give attention to sounds or speech.',
      'Listen for the stressed words in each sentence.',
    ),
  ],
  logical: [
    e(
      'logical',
      'adjective',
      'Following clear and reasonable reasoning.',
      'A logical conclusion follows from the evidence provided.',
    ),
  ],
  maintain: [
    e(
      'maintain',
      'verb',
      'To keep something in the same condition or continue to argue a view.',
      'The writer maintains a neutral tone throughout the report.',
    ),
  ],
  memory: [
    e(
      'memory',
      'noun',
      'The ability to remember information or past events.',
      'Spacing practice sessions can support long-term memory.',
    ),
  ],
  method: [
    e(
      'method',
      'noun',
      'A planned way of doing something.',
      'The researchers describe their method in the second section.',
    ),
  ],
  modify: [
    e(
      'modify',
      'verb',
      'To change something slightly, usually to improve it.',
      'The noun is modified by an adjective in this phrase.',
    ),
  ],
  obvious: [
    e(
      'obvious',
      'adjective',
      'Easy to see or understand.',
      'The error is obvious once you read the sentence aloud.',
    ),
  ],
  occur: [
    e(
      'occur',
      'verb',
      'To happen or take place.',
      'Repeated words often occur when a writer edits quickly.',
    ),
  ],
  opinion: [
    e(
      'opinion',
      'noun',
      'A personal view or judgment.',
      'The final paragraph gives the author’s opinion about remote work.',
    ),
  ],
  outcome: [
    e(
      'outcome',
      'noun',
      'The final result of a process or event.',
      'The outcome of the experiment supported the original hypothesis.',
    ),
  ],
  patient: [
    e(
      'patient',
      'adjective',
      'Able to wait or deal with difficulty calmly.',
      'A patient editor checks one kind of error at a time.',
    ),
  ],
  perceive: [
    e(
      'perceive',
      'verb',
      'To notice or understand something in a particular way.',
      'Readers may perceive the tone as cautious rather than uncertain.',
    ),
  ],
  persistent: [
    e(
      'persistent',
      'adjective',
      'Continuing firmly despite difficulty.',
      'Persistent practice gradually improves writing accuracy.',
    ),
  ],
  perspective: [
    e(
      'perspective',
      'noun',
      'A particular way of looking at or thinking about something.',
      'The article presents the issue from a historical perspective.',
    ),
  ],
  persuade: [
    e(
      'persuade',
      'verb',
      'To cause someone to believe or do something through reasoning.',
      'The writer uses statistics to persuade readers to support the plan.',
    ),
  ],
  practice: [
    e(
      'practice',
      'noun',
      'Repeated activity that develops skill.',
      'Daily practice makes grammar patterns easier to recognise.',
    ),
    e(
      'practice',
      'verb',
      'To do something repeatedly in order to improve.',
      'Practice writing a summary of one paragraph each day.',
    ),
  ],
  precise: [
    e(
      'precise',
      'adjective',
      'Exact and clearly stated.',
      'A precise definition prevents confusion later in the essay.',
    ),
  ],
  predict: [
    e(
      'predict',
      'verb',
      'To say what you think will happen.',
      'Good readers predict the content before reading the conclusion.',
    ),
  ],
  principle: [
    e(
      'principle',
      'noun',
      'A basic rule or belief that guides reasoning or behaviour.',
      'The principle of least privilege limits what software can access.',
    ),
  ],
  prior: [
    e(
      'prior',
      'adjective',
      'Existing or happening before something else.',
      'Prior knowledge helps readers connect new facts to old ones.',
    ),
  ],
  priority: [
    e(
      'priority',
      'noun',
      'Something treated as more important than other things.',
      'Clarity is the first priority when revising a paragraph.',
    ),
  ],
  procedure: [
    e(
      'procedure',
      'noun',
      'A set of steps for doing something.',
      'Follow the procedure carefully when saving your work.',
    ),
  ],
  promote: [
    e(
      'promote',
      'verb',
      'To support or encourage the progress of something.',
      'The campaign aims to promote healthier sleep habits.',
    ),
  ],
  propose: [
    e(
      'propose',
      'verb',
      'To suggest a plan or idea for consideration.',
      'The report proposes a shorter route for the bus service.',
    ),
  ],
  question: [
    e(
      'question',
      'noun',
      'A sentence or problem that asks for information.',
      'Read the question carefully before choosing an answer.',
    ),
    e(
      'question',
      'verb',
      'To express doubt about something.',
      'A critical reader may question the reliability of the source.',
    ),
  ],
  reason: [
    e(
      'reason',
      'noun',
      'A cause or explanation for something.',
      'Give one reason for your answer in the final sentence.',
    ),
    e(
      'reason',
      'verb',
      'To think logically about something.',
      'Students learn to reason from evidence rather than guess.',
    ),
  ],
  reflect: [
    e(
      'reflect',
      'verb',
      'To think carefully about something; also to show or represent something.',
      'The conclusion reflects on what the study could not explain.',
    ),
  ],
  relevant: [
    e(
      'relevant',
      'adjective',
      'Closely connected to the matter being discussed.',
      'Include only details that are relevant to the main point.',
    ),
  ],
  reliable: [
    e(
      'reliable',
      'adjective',
      'Able to be trusted to be accurate or consistent.',
      'A reliable summary does not add claims missing from the source.',
    ),
  ],
  require: [
    e(
      'require',
      'verb',
      'To need something as a necessary condition.',
      'Most formal sentences require a clear subject and verb.',
    ),
  ],
  resolve: [
    e(
      'resolve',
      'verb',
      'To settle a problem or find a solution.',
      'The team met to resolve the disagreement about the deadline.',
    ),
  ],
  resource: [
    e(
      'resource',
      'noun',
      'Something useful that can be used to achieve a goal.',
      'The library website is a useful resource for revision.',
    ),
  ],
  respond: [
    e(
      'respond',
      'verb',
      'To answer or react to something.',
      'Write one paragraph to respond to the question.',
    ),
  ],
  reveal: [
    e(
      'reveal',
      'verb',
      'To make something previously hidden or unclear known.',
      'The final results reveal a gap between the two groups.',
    ),
  ],
  significant: [
    e(
      'significant',
      'adjective',
      'Large or important enough to deserve attention.',
      'There was a significant improvement in the second test.',
    ),
  ],
  similar: [
    e(
      'similar',
      'adjective',
      'Almost the same but not identical.',
      'The two conclusions are similar, but the evidence differs.',
    ),
  ],
  simple: [
    e(
      'simple',
      'adjective',
      'Easy to understand or not complicated.',
      'A simple example can make a grammar rule easier to remember.',
    ),
  ],
  skill: [
    e(
      'skill',
      'noun',
      'The ability to do something well after training or practice.',
      'Summarising is a skill that improves with feedback.',
    ),
  ],
  specific: [
    e(
      'specific',
      'adjective',
      'Clearly defined or relating to one particular thing.',
      'Replace the vague phrase with a specific example.',
    ),
  ],
  strategy: [
    e(
      'strategy',
      'noun',
      'A plan chosen to achieve a goal.',
      'Scanning is a useful strategy for finding a date in a text.',
    ),
  ],
  structure: [
    e(
      'structure',
      'noun',
      'The way the parts of something are arranged or connected.',
      'Notice the structure of the article before reading every detail.',
    ),
    e(
      'structure',
      'verb',
      'To arrange parts into an organised whole.',
      'Structure each paragraph around one clear idea.',
    ),
  ],
  sufficient: [
    e(
      'sufficient',
      'adjective',
      'Enough for a particular purpose.',
      'One example may not be sufficient to support such a broad claim.',
    ),
  ],
  suggest: [
    e(
      'suggest',
      'verb',
      'To offer an idea or indicate something indirectly.',
      'The evidence suggests that shorter sessions may be more effective.',
    ),
  ],
  summarize: [
    e(
      'summarize',
      'verb',
      'To state the main points briefly in your own words.',
      'Summarize the passage in no more than three sentences.',
    ),
  ],
  support: [
    e(
      'support',
      'verb',
      'To provide evidence or help for something.',
      'Use a quotation from the text to support your answer.',
    ),
    e(
      'support',
      'noun',
      'Help or evidence that strengthens something.',
      'The chart provides support for the writer’s main claim.',
    ),
  ],
  survey: [
    e(
      'survey',
      'noun',
      'A set of questions used to collect information from people.',
      'The survey asked two hundred students about their reading habits.',
    ),
  ],
  tend: [
    e(
      'tend',
      'verb',
      'To be likely to behave in a particular way.',
      'Long sentences tend to be harder to follow without punctuation.',
    ),
  ],
  theory: [
    e(
      'theory',
      'noun',
      'A set of ideas intended to explain something.',
      'The course connects learning theory with practical classroom tasks.',
    ),
  ],
  thorough: [
    e(
      'thorough',
      'adjective',
      'Complete and careful in every detail.',
      'A thorough review checks both the argument and the evidence.',
    ),
  ],
  thoughtful: [
    e(
      'thoughtful',
      'adjective',
      'Showing careful consideration for other people or ideas.',
      'She wrote a thoughtful reply to the conflicting evidence.',
    ),
  ],
  transition: [
    e(
      'transition',
      'noun',
      'A change from one state or topic to another; also a linking word or phrase.',
      'The phrase “in contrast” marks a transition between opposing ideas.',
    ),
  ],
  understand: [
    e(
      'understand',
      'verb',
      'To know the meaning of something or how it works.',
      'Explain the rule in your own words to check that you understand it.',
    ),
  ],
  valid: [
    e(
      'valid',
      'adjective',
      'Based on sound reasoning or acceptable according to a rule.',
      'The conclusion is valid only if the survey sample was representative.',
    ),
  ],
  value: [
    e(
      'value',
      'noun',
      'The importance, usefulness or worth of something.',
      'The article explains the value of feedback in learning.',
    ),
    e(
      'value',
      'verb',
      'To consider something important or useful.',
      'Many readers value clear headings when a text is long.',
    ),
  ],
  vary: [
    e(
      'vary',
      'verb',
      'To differ or change according to conditions.',
      'Sentence length should vary to keep the writing readable.',
    ),
  ],
  verify: [
    e(
      'verify',
      'verb',
      'To check that something is true or accurate.',
      'Verify each quotation against the original article.',
    ),
  ],
  wonder: [
    e(
      'wonder',
      'verb',
      'To feel curious or want to know something.',
      'I wonder why the author placed the example at the end.',
    ),
  ],
};

export const LEXICON_KEYS: ReadonlySet<string> = new Set(Object.keys(LEXICON));
