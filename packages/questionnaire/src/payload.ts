import { isEmptyAnswer } from './answers';
import { computeVisibility } from './conditions';
import {
  type Answers,
  type JsonValue,
  type OptionCatalogs,
  type PhotoAnswer,
  type Question,
  type QuestionnaireDefinition,
  resolveOptions,
  type ResponseAnswers,
  type Section,
} from './definition';
import { QuestionnaireError } from './errors';

export interface PayloadOptions {
  readonly catalogs?: OptionCatalogs;
  /** Reads a photo file as base64. Required when a photo question has an answer. */
  readonly readPhoto?: (uri: string) => Promise<string>;
}

/** Answers that are given but have no `dbKey`, so they are not part of the payload. */
export interface UnmappedAnswer {
  readonly questionId: string;
  readonly instanceId: string | null;
}

export interface SubmissionPayload {
  /** Fields from shared questions. */
  readonly shared: Readonly<Record<string, JsonValue>>;
  /** Fields for each repeat instance, in order. */
  readonly instances: readonly {
    readonly instanceId: string;
    readonly fields: Readonly<Record<string, JsonValue>>;
  }[];
  /** Answered questions that are not submitted. Reported so nothing is lost silently. */
  readonly unmapped: readonly UnmappedAnswer[];
}

/**
 * Converts the applicable answers into payload fields keyed by each question's `dbKey`:
 * - choices submit their (English) option value, plus `codeKey` with the option's code;
 * - multi-choice answers submit arrays; yes/no submit booleans; dates stay `YYYY-MM-DD`;
 * - photos submit base64 under `dbKey` and the MIME type under `mimeTypeKey`;
 * - questions that do not apply submit their `inapplicableValue`, or nothing;
 * - applicable but unanswered optional questions submit `null`.
 * Answers to questions that no longer apply are never submitted.
 */
export async function buildPayload(
  definition: QuestionnaireDefinition,
  response: ResponseAnswers,
  { catalogs, readPhoto }: PayloadOptions = {},
): Promise<SubmissionPayload> {
  const visibility = computeVisibility(definition, response);
  const unmapped: UnmappedAnswer[] = [];

  const fieldsFor = async (
    sections: readonly Section[],
    answers: Answers,
    applies: (id: string) => boolean,
    scope: Answers,
    instanceId: string | null,
  ) => {
    const fields: Record<string, JsonValue> = {};
    for (const question of sections.flatMap((section) => section.questions)) {
      const value = answers[question.id];
      if (!applies(question.id)) {
        if (question.dbKey !== undefined && question.inapplicableValue !== undefined)
          fields[question.dbKey] = question.inapplicableValue;
        continue;
      }
      if (question.dbKey === undefined) {
        if (!isEmptyAnswer(value)) unmapped.push({ questionId: question.id, instanceId });
        continue;
      }
      await writeField(fields, question, value, scope, catalogs, readPhoto);
    }
    return fields;
  };

  const shared = definition.sections.filter((section) => section.repeatable !== true);
  const repeated = definition.sections.filter((section) => section.repeatable === true);
  const sharedScope = Object.fromEntries(
    Object.entries(response.shared).filter(([id]) => visibility.shared.has(id)),
  );
  const sharedFields = await fieldsFor(
    shared,
    response.shared,
    (id) => visibility.shared.has(id),
    sharedScope,
    null,
  );

  const instances = [];
  for (const instance of response.instances) {
    const applicable = visibility.instances.get(instance.id) ?? new Set<string>();
    const scope = {
      ...sharedScope,
      ...Object.fromEntries(Object.entries(instance.answers).filter(([id]) => applicable.has(id))),
    };
    instances.push({
      instanceId: instance.id,
      fields: await fieldsFor(
        repeated,
        instance.answers,
        (id) => applicable.has(id),
        scope,
        instance.id,
      ),
    });
  }
  return { shared: sharedFields, instances, unmapped };
}

async function writeField(
  fields: Record<string, JsonValue>,
  question: Question,
  value: Answers[string] | undefined,
  scope: Answers,
  catalogs: OptionCatalogs | undefined,
  readPhoto: PayloadOptions['readPhoto'],
) {
  const key = question.dbKey as string;
  if (value === undefined || isEmptyAnswer(value)) {
    fields[key] = question.type === 'multi_choice' ? [] : null;
    if (question.type === 'single_choice' && question.codeKey !== undefined)
      fields[question.codeKey] = null;
    if (question.type === 'photo' && question.mimeTypeKey !== undefined)
      fields[question.mimeTypeKey] = null;
    return;
  }
  if (question.type === 'photo') {
    const photo = value as PhotoAnswer;
    if (readPhoto === undefined) {
      throw new QuestionnaireError(
        'invalid_answers',
        `Question ${question.id} has a photo, but no photo reader was provided.`,
      );
    }
    fields[key] = await readPhoto(photo.uri);
    if (question.mimeTypeKey !== undefined) fields[question.mimeTypeKey] = photo.mimeType;
    return;
  }
  fields[key] = Array.isArray(value) ? [...(value as string[])] : (value as JsonValue);
  if (question.type === 'single_choice' && question.codeKey !== undefined) {
    const option = resolveOptions(question, scope, catalogs).find(
      (candidate) => candidate.value === value,
    );
    fields[question.codeKey] = option?.code ?? null;
  }
}

/**
 * One flat record per repeat instance: `extra` fields (e.g. `asha_id`), the shared
 * fields, the instance code under `repeat.codeKey`, and the instance's fields. Shared
 * answers are copied into each record for submission only; they are still stored once.
 * With no instances, a single record of `extra` and shared fields is returned.
 */
export function toRecords(
  definition: QuestionnaireDefinition,
  payload: SubmissionPayload,
  extra: Readonly<Record<string, JsonValue>> = {},
): Record<string, JsonValue>[] {
  const codeKey = definition.repeat?.codeKey;
  if (payload.instances.length === 0) return [{ ...extra, ...payload.shared }];
  return payload.instances.map(({ instanceId, fields }) => ({
    ...extra,
    ...payload.shared,
    ...(codeKey === undefined ? {} : { [codeKey]: instanceId }),
    ...fields,
  }));
}
