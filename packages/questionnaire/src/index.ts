// Definitions
export {
  type AnswerCondition,
  type Answers,
  type AnswerValue,
  type BilingualLabel,
  type ChoiceOption,
  type ChoiceQuestion,
  type Condition,
  type ConditionOperator,
  type CustomRule,
  type DateQuestion,
  DEFAULT_YES_NO_LABELS,
  DEFINITION_SCHEMA_VERSION,
  displayLabel,
  indexQuestions,
  isChoiceQuestion,
  type JsonValue,
  type Metadata,
  type MultiChoiceQuestion,
  type NumberQuestion,
  type OptionCatalogs,
  type PhotoAnswer,
  type PhotoQuestion,
  type Question,
  QUESTION_TYPES,
  type QuestionLocation,
  type QuestionnaireDefinition,
  type QuestionType,
  repeatableSections,
  type RepeatInstance,
  type RepeatSettings,
  resolveOptions,
  type ResponseAnswers,
  type ScalarValue,
  type Section,
  sharedSections,
  type SingleChoiceQuestion,
  type TextQuestion,
  type ValidationCode,
  type YesNoQuestion,
} from './definition';
export { defineQuestionnaire, type DefinitionValidationOptions, parseDefinition } from './schema';
export { canonicalJson, createDefinitionRegistry, type DefinitionRegistry } from './registry';

// Engine
export {
  addInstance,
  type AnswerTarget,
  checkAnswers,
  EMPTY_RESPONSE,
  expectedInstanceCount,
  getAnswer,
  getScopeAnswers,
  initialAnswers,
  instanceTitle,
  isEmptyAnswer,
  isPhotoAnswer,
  matchesAnswerType,
  removeInstance,
  setAnswer,
  syncInstances,
} from './answers';
export {
  computeVisibility,
  countInactiveAnswers,
  evaluateCondition,
  isApplicable,
  partitionAnswers,
  type Visibility,
} from './conditions';
export {
  type AnswerError,
  type CustomValidator,
  type CustomValidatorContext,
  findError,
  hasNoOptions,
  isValidDate,
  type PageRef,
  validateAnswer,
  type ValidationOptions,
  type ValidationResult,
  validateQuestionnaire,
  type ValidatorRegistry,
} from './validation';
export {
  findFirstIncomplete,
  getProgress,
  listPages,
  type PageProgress,
  type Progress,
  type SectionStatus,
} from './progress';
export {
  type AnswerUnderstanding,
  applyInterpretation,
  type AskedQuestion,
  changeAnswer,
  confirm,
  type ConversationCommand,
  type ConversationContext,
  type ConversationEvent,
  type ConversationState,
  type ConversationStep,
  currentQuestion,
  type Cursor,
  describeAnswer,
  goBack,
  goTo,
  type Interpretation,
  interpretAnswer,
  listSteps,
  parseCommand,
  type PendingAnswer,
  propose,
  respond,
  ruleBasedUnderstanding,
  runCommand,
  skip,
  startConversation,
  type UnderstandingRequest,
  understandingRequest,
} from './conversation';
export { eventReply, questionPrompt, shouldAsk } from './prompts';
export type { SpeechRecognizer, SpeechSynthesizer, SurveyLanguage } from './speech';
export {
  KANNADA_LETTER_NAMES,
  matchOptions,
  normalizeSpeech,
  type OptionMatch,
  parseKannadaNumber,
  parseSpokenNumber,
  parseYesNo,
  stripPrefixes,
  toCode,
  toEnglishDigits,
} from './language';
export {
  buildPayload,
  type PayloadOptions,
  type SubmissionPayload,
  toRecords,
  type UnmappedAnswer,
} from './payload';
export {
  errorWithIssues,
  type Issue,
  isQuestionnaireError,
  QuestionnaireError,
  type QuestionnaireErrorKind,
} from './errors';

// Persistence
export {
  createDraftAutosave,
  createResponseStore,
  type DraftAutosaveOptions,
  type DraftSnapshot,
  getResponseStage,
  questionnaireMigration,
  type ResponseFilter,
  type ResponseRecord,
  type ResponsesExport,
  RESPONSES_EXPORT_FORMAT,
  RESPONSES_EXPORT_FORMAT_VERSION,
  type ResponseStage,
  type ResponseStatus,
  type ResponseStore,
  type ResponseStoreOptions,
  type ResponseWithDefinition,
} from './storage';

// Rendering
export { formatAnswer, NOT_ANSWERED } from './components/formatAnswer';
export {
  extractCandidateLines,
  type PhotoServices,
  QuestionField,
  type QuestionFieldProps,
  QuestionnaireServicesProvider,
  UnsupportedQuestion,
} from './components/QuestionField';
export { QuestionnaireForm, type QuestionnaireFormProps } from './components/QuestionnaireForm';
export {
  QuestionnaireReview,
  type QuestionnaireReviewProps,
} from './components/QuestionnaireReview';
export {
  ConversationalSurvey,
  type ConversationalSurveyProps,
} from './components/ConversationalSurvey';
export { SurveyReview, type SurveyReviewProps } from './components/SurveyReview';
export {
  type QuestionnaireController,
  type QuestionnaireMode,
  type QuestionnairePage,
  useQuestionnaire,
  type UseQuestionnaireOptions,
} from './components/useQuestionnaire';
