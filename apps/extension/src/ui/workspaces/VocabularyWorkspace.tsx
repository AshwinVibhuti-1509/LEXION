import { useCallback, useEffect, useState } from 'react';
import { BookOpen, BookmarkPlus, Search, Trash2 } from 'lucide-react';
import type { VocabularyItem, VocabularyLookup } from '@lexion/contracts';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  IconButton,
  SectionHeading,
  StatusPill,
  controlClass,
  helperClass,
  labelClass,
} from '@lexion/design-system';
import { sendLexionRequest } from '../../shared/client';

const POS_LABELS: Record<string, string> = {
  'likely-noun': 'Likely a noun here',
  'likely-verb': 'Likely a verb here',
  'likely-adjective': 'Likely an adjective here',
  'likely-adverb': 'Likely an adverb here',
  ambiguous: 'Part of speech is ambiguous here',
};

export function VocabularyWorkspace() {
  const [query, setQuery] = useState('');
  const [lookup, setLookup] = useState<VocabularyLookup | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [lookupBusy, setLookupBusy] = useState(false);
  const [items, setItems] = useState<VocabularyItem[]>([]);
  const [listError, setListError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [manualWord, setManualWord] = useState('');
  const [saving, setSaving] = useState(false);

  const loadList = useCallback(async () => {
    const response = await sendLexionRequest<{ items: VocabularyItem[] }>({
      type: 'lexion.vocabulary.list',
      payload: {},
    });
    if (response.ok) {
      setItems(response.data.items);
      setListError(null);
    } else {
      setListError(response.error.message);
    }
  }, []);

  useEffect(() => {
    // Deferred to a macrotask so the initial fetch runs after paint and never
    // updates state synchronously while the effect is committing.
    const timer = window.setTimeout(() => void loadList(), 0);
    return () => window.clearTimeout(timer);
  }, [loadList]);

  const runLookup = async () => {
    const word = query.trim();
    if (!word) {
      setLookupError('Enter a word to look up.');
      return;
    }
    setLookupBusy(true);
    setLookupError(null);
    setNotice(null);
    const response = await sendLexionRequest<{ lookup: VocabularyLookup }>({
      type: 'lexion.vocabulary.lookup',
      payload: { word: word.slice(0, 80) },
    });
    setLookupBusy(false);
    if (response.ok) {
      setLookup(response.data.lookup);
    } else {
      setLookup(null);
      setLookupError(response.error.message);
    }
  };

  const saveWord = async (word: string, note: string | null) => {
    setSaving(true);
    setNotice(null);
    const response = await sendLexionRequest<{ item: VocabularyItem; added: boolean }>({
      type: 'lexion.vocabulary.add',
      payload: { word, note },
    });
    setSaving(false);
    if (response.ok) {
      setNotice(
        response.data.added
          ? `Saved “${response.data.item.word}” to your vocabulary.`
          : `“${response.data.item.word}” was already in your vocabulary.`,
      );
      setManualWord('');
      await loadList();
    } else {
      setNotice(null);
      setListError(response.error.message);
    }
  };

  const removeWord = async (id: string) => {
    const response = await sendLexionRequest<{ removed: boolean }>({
      type: 'lexion.vocabulary.remove',
      payload: { id },
    });
    if (response.ok) {
      setNotice(
        response.data.removed ? 'Removed from your vocabulary.' : 'That entry was already removed.',
      );
      await loadList();
    } else {
      setListError(response.error.message);
    }
  };

  const primaryEntry = lookup?.entries[0] ?? null;

  return (
    <div className="space-y-5">
      <SectionHeading
        as="h2"
        eyebrow="05 · Lexicon"
        title="Vocabulary"
        description="An original, curated mini-lexicon with transparent templates. Words outside the lexicon are reported as unknown — never invented."
      />

      <Card className="space-y-3">
        <div className="space-y-1.5">
          <label htmlFor="lx-vocab-lookup" className={labelClass}>
            Look up a word
          </label>
          <div className="flex gap-2">
            <input
              id="lx-vocab-lookup"
              className={controlClass}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') void runLookup();
              }}
              placeholder="e.g. resilient, mitigate, candid"
              maxLength={80}
              autoComplete="off"
              spellCheck={false}
            />
            <Button icon={Search} loading={lookupBusy} onClick={() => void runLookup()}>
              Look up
            </Button>
          </div>
        </div>
        {lookupError ? (
          <Alert tone="danger" title="Lookup failed">
            {lookupError}
          </Alert>
        ) : null}

        {lookup ? (
          <div className="space-y-3 rounded-lg border border-line bg-bg-tint/60 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-display text-lg font-bold text-ink">{lookup.word}</p>
                <p className="text-xs text-muted">Normalised form: {lookup.normalized}</p>
              </div>
              <StatusPill status={lookup.status === 'found' ? 'ok' : 'warning'}>
                {lookup.status === 'found' ? 'Found in LEXION lexicon' : 'Unknown word'}
              </StatusPill>
            </div>

            {lookup.partOfSpeechHint ? (
              <Badge tone="peach">
                {POS_LABELS[lookup.partOfSpeechHint] ?? lookup.partOfSpeechHint}
              </Badge>
            ) : null}

            {lookup.entries.map((entry) => (
              <div key={entry.word} className="rounded-lg border border-line bg-elevated px-3 py-2">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-display text-sm font-bold text-ink">{entry.word}</p>
                  <Badge tone="accent">{entry.partOfSpeech}</Badge>
                </div>
                <p className="mt-1 text-sm leading-relaxed text-ink">{entry.definition}</p>
                <p className="mt-1 text-xs italic leading-relaxed text-muted">“{entry.example}”</p>
              </div>
            ))}

            {lookup.templateExamples.length > 0 ? (
              <div className="space-y-1">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                  Sentence templates using this word
                </p>
                <ul className="list-disc space-y-1 pl-4 text-sm text-ink-soft">
                  {lookup.templateExamples.map((template) => (
                    <li key={template}>{template}</li>
                  ))}
                </ul>
              </div>
            ) : null}

            {lookup.contextNote ? (
              <p className="text-xs leading-relaxed text-muted">{lookup.contextNote}</p>
            ) : null}

            {lookup.limitations.length > 0 ? (
              <ul className="list-disc space-y-1 pl-4 text-xs text-muted">
                {lookup.limitations.map((limitation) => (
                  <li key={limitation}>{limitation}</li>
                ))}
              </ul>
            ) : null}

            <Button
              variant="secondary"
              size="sm"
              icon={BookmarkPlus}
              loading={saving}
              onClick={() =>
                void saveWord(lookup.normalized, primaryEntry ? primaryEntry.definition : null)
              }
            >
              Save “{lookup.normalized}” to vocabulary
            </Button>
          </div>
        ) : null}
      </Card>

      <Card className="space-y-3">
        <SectionHeading
          as="h3"
          eyebrow="Collection"
          title={`Saved vocabulary (${items.length})`}
          description="Stored locally in this browser profile only. Up to 500 entries."
        />
        <div className="space-y-1.5">
          <label htmlFor="lx-vocab-add" className={labelClass}>
            Add a word or short phrase
          </label>
          <div className="flex gap-2">
            <input
              id="lx-vocab-add"
              className={controlClass}
              value={manualWord}
              onChange={(event) => setManualWord(event.target.value)}
              placeholder="e.g. lucid, in hindsight"
              maxLength={64}
              autoComplete="off"
            />
            <Button
              variant="secondary"
              icon={BookmarkPlus}
              loading={saving}
              disabled={manualWord.trim().length === 0}
              onClick={() => void saveWord(manualWord.trim(), null)}
            >
              Add
            </Button>
          </div>
          <p className={helperClass}>Letters, spaces, apostrophes and hyphens only.</p>
        </div>

        {notice ? <Alert tone="info">{notice}</Alert> : null}
        {listError ? <Alert tone="danger">{listError}</Alert> : null}

        {items.length === 0 ? (
          <EmptyState
            icon={BookOpen}
            title="No saved words yet"
            description="Look up a word above and save it, or add your own term. Your vocabulary stays on this device."
          />
        ) : (
          <ul className="space-y-2">
            {items.map((item) => (
              <li
                key={item.id}
                className="flex items-start justify-between gap-3 rounded-lg border border-line bg-elevated px-3 py-2"
              >
                <div className="min-w-0">
                  <p className="font-display text-sm font-bold text-ink">{item.word}</p>
                  {item.note ? (
                    <p className="text-xs leading-relaxed text-ink-soft">{item.note}</p>
                  ) : null}
                  <p className="text-[11px] text-muted">Added {item.addedAt.slice(0, 10)}</p>
                </div>
                <IconButton
                  label={`Remove ${item.word}`}
                  icon={Trash2}
                  variant="ghost"
                  size="sm"
                  onClick={() => void removeWord(item.id)}
                />
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
